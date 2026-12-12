/**
 * 独立的 MissAV 浏览器刮削脚本（命令行直接跑，不依赖后端服务）
 *
 * 用法：
 *   set SCRAPER_PROXY=http://127.0.0.1:7897
 *   npx tsx scripts/scrape-browser.ts DLDSS-487
 *   npx tsx scripts/scrape-browser.ts "https://missav.ai/cn/dldss-487"
 *
 * 输出：单行 JSON（code/title/originalTitle/overview/coverUrl/releaseDate/actors/genres）
 *
 * 说明：
 *   - 浏览器窗口会出现在屏幕左上角。MissAV 对部分出口 IP 会下发需要点击的
 *     人机验证，脚本会自动尝试点一次；没点中时请你手动点一下，最多等 180 秒。
 *   - profile 默认保存在 .cache/chrome-profile，验证通过后 cf_clearance 会复用。
 */
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'
import { parseMissavPage } from '../server/missav-parse.js'

const CHROME =
  process.env.CHROME_PATH ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const CACHE_DIR = path.resolve(process.cwd(), '.cache')
const PROFILE_DIR = process.env.SCRAPER_USER_DATA_DIR || path.join(CACHE_DIR, 'chrome-profile')

function buildUrl(query: string) {
  const q = query.trim()
  if (/^https?:\/\//i.test(q)) return q
  return `https://missav.ai/cn/${q.toLowerCase()}`
}

async function main() {
  const query = process.argv.slice(2).join(' ').trim()
  if (!query) {
    console.error('用法: npx tsx scripts/scrape-browser.ts <番号或URL>')
    process.exit(1)
  }

  const url = buildUrl(query)
  const proxy = (process.env.SCRAPER_PROXY || '')
    .replace(/^https?:\/\//i, '')
    .replace(/\/$/, '')

  const args = [
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    '--window-position=100,100',
    '--window-size=1200,800',
    `--user-data-dir=${PROFILE_DIR}`,
  ]
  if (proxy) args.push(`--proxy-server=${proxy}`, `--proxy-bypass-list=<-loopback>`)

  fs.mkdirSync(CACHE_DIR, { recursive: true })

  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: false,
    args,
    ignoreDefaultArgs: ['--enable-automation'],
    defaultViewport: null,
  })

  const started = Date.now()
  try {
    const page = await browser.newPage()
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    )
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined })
    })
    await page.bringToFront()

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 })

    let html = ''
    let stuck = false
    const deadline = Date.now() + 180_000
    while (Date.now() < deadline) {
      html = await page.content()
      const t = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim()
      if (t && !/请稍候|請稍候|just a moment/i.test(t)) {
        stuck = false
        break
      }
      stuck = true

      if (!autoClicked) {
        autoClicked = true
        try {
          const frame = page.frames().find((f) => f.url().includes('challenges.cloudflare.com'))
          if (frame) {
            const el = await frame.frameElement()
            const box = await el.boundingBox()
            if (box) {
              await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 })
              await new Promise((r) => setTimeout(r, 300))
              await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
              console.error('[hint] 已尝试自动点击验证框')
            }
          }
        } catch {
          /* 点不到就算了 */
        }
      }

      if (!hinted) {
        hinted = true
        console.error('[hint] 若窗口里显示人机验证，请手动点一下；脚本最多等待 180 秒')
      }
      await new Promise((r) => setTimeout(r, 2000))
    }

    const htmlPath = path.join(CACHE_DIR, 'last-missav.html')

    // 详情面板是客户端渲染的，标题先出现，字段区块稍后才挂载
    await page.waitForSelector('div.text-secondary', { timeout: 15_000 }).catch(() => null)
    await new Promise((r) => setTimeout(r, 1500))
    html = await page.content()
    fs.writeFileSync(htmlPath, html, 'utf-8')

    const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim()
    if (stuck || /请稍候|請稍候|just a moment/i.test(title) || !/og:title/i.test(html)) {
      console.log(
        JSON.stringify({ ok: false, url, error: '仍处于人机验证', title, elapsedMs: Date.now() - started }),
      )
      process.exit(2)
    }

    const codeMatch = query.match(/[A-Za-z]{2,10}-\d{2,6}/)
    console.log(
      JSON.stringify({
        ok: true,
        url,
        code: codeMatch ? codeMatch[0].toUpperCase() : query.toUpperCase(),
        ...parseMissavPage(html),
        elapsedMs: Date.now() - started,
        htmlSavedTo: htmlPath,
      }),
    )
  } finally {
    await browser.close()
  }
}

let autoClicked = false
let hinted = false

void main()
