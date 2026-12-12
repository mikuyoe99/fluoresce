/**
 * 用浏览器刮削 missav 并把结果写进 Jellyfin 媒体库（NFO + 封面）
 *
 * 用法：
 *   npx tsx scripts/scrape-to-library.ts MIKR-089 DLDSS-598
 *
 * 环境变量：
 *   SCRAPER_PROXY             代理，如 http://127.0.0.1:7897
 *   LIBRARY_ROOTS             分号分隔的库根目录
 *   SCRAPER_USER_DATA_DIR     浏览器 profile（默认 .cache/chrome-profile）
 */
import fs from 'node:fs'
import path from 'node:path'
import puppeteer from 'puppeteer-core'
import { ProxyAgent } from 'undici'
import { parseMissavPage } from '../server/missav-parse.js'

const CHROME =
  process.env.CHROME_PATH ||
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'

const DEFAULT_ROOTS = 'E:\\Games;E:\\Games\\gta;E:\\迅雷下载;D:\\新建文件夹 (2)'
const VIDEO_EXT = new Set([
  '.mp4', '.mkv', '.avi', '.wmv', '.mov', '.ts', '.m2ts', '.rmvb', '.flv', '.m4v',
])

const CACHE_DIR = path.resolve(process.cwd(), '.cache')
const PROFILE_DIR = process.env.SCRAPER_USER_DATA_DIR || path.join(CACHE_DIR, 'chrome-profile')
const proxy = (process.env.SCRAPER_PROXY || '').replace(/^https?:\/\//i, '').replace(/\/$/, '')

type Browser = Awaited<ReturnType<typeof puppeteer.launch>>

function xml(s: string) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function findItem(code: string): { dir: string | null; video: string } | null {
  const roots = (process.env.LIBRARY_ROOTS || DEFAULT_ROOTS).split(';').filter(Boolean)
  for (const root of roots) {
    if (!fs.existsSync(root)) continue
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory() && entry.name.toUpperCase().includes(code)) {
        const dir = path.join(root, entry.name)
        const video = fs
          .readdirSync(dir)
          .find((f) => VIDEO_EXT.has(path.extname(f).toLowerCase()))
        if (video) return { dir, video: path.join(dir, video) }
      }
      if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase()
        if (VIDEO_EXT.has(ext) && entry.name.toUpperCase().includes(code)) {
          return { dir: null, video: path.join(root, entry.name) }
        }
      }
    }
  }
  return null
}

function buildNfo(code: string, m: ReturnType<typeof parseMissavPage>) {
  const year = (m.releaseDate || '').slice(0, 4)
  const lines = ['<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', '<movie>']
  if (m.title) lines.push(`  <title>${xml(m.title)}</title>`)
  if (m.originalTitle) lines.push(`  <originaltitle>${xml(m.originalTitle)}</originaltitle>`)
  lines.push(`  <sorttitle>${xml(code)}</sorttitle>`)
  if (year) lines.push(`  <year>${year}</year>`)
  if (m.releaseDate) {
    lines.push(`  <premiered>${xml(m.releaseDate.slice(0, 10))}</premiered>`)
    lines.push(`  <releasedate>${xml(m.releaseDate.slice(0, 10))}</releasedate>`)
  }
  if (m.maker) lines.push(`  <studio>${xml(m.maker)}</studio>`)
  if (m.series) lines.push(`  <tag>${xml(m.series)}</tag>`)
  for (const g of m.genres) lines.push(`  <genre>${xml(g)}</genre>`)
  for (const a of m.actors) {
    lines.push('  <actor>')
    lines.push(`    <name>${xml(a)}</name>`)
    lines.push('    <type>Actor</type>')
    lines.push('  </actor>')
  }
  if (m.director) lines.push(`  <director>${xml(m.director)}</director>`)
  if (m.overview) lines.push(`  <plot>${xml(m.overview)}</plot>`)
  lines.push(`  <uniqueid type="missav" default="true">${xml(code)}</uniqueid>`)
  lines.push('</movie>')
  return lines.join('\n') + '\n'
}

async function downloadCover(url: string, target: string) {
  const dispatcher = proxy ? new ProxyAgent(`http://${proxy}`) : undefined
  const res = await fetch(url, {
    headers: { Referer: 'https://missav.ai/', 'User-Agent': 'Mozilla/5.0' },
    dispatcher,
  } as RequestInit)
  if (!res.ok) throw new Error(`封面下载失败 ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  fs.writeFileSync(target, buf)
  return buf.length
}

const JF_URL = (process.env.JF_URL || 'http://127.0.0.1:8096').replace(/\/$/, '')
const JF_TOKEN = process.env.JF_TOKEN || '8fce81ce2fc741359e4bcd632ea45a27'

function jfHeaders() {
  return {
    Authorization: `MediaBrowser Token="${JF_TOKEN}", Client="fluoresce-scraper", Device="pc", DeviceId="fluoresce-scraper", Version="1.0"`,
    'Content-Type': 'application/json',
  }
}

/** 通过 Jellyfin API 直接写入元数据（绕过会被 Jellyfin 回写的 NFO） */
async function applyToJellyfin(code: string, m: ReturnType<typeof parseMissavPage>) {
  // 不能用 searchTerm：条目名可能已是纯中文，搜不到番号。
  // 直接拉影片列表按 Path 匹配。
  const listUrl = `${JF_URL}/Items?Recursive=true&IncludeItemTypes=Movie&Fields=Path&Limit=2000`
  const res = await fetch(listUrl, { headers: jfHeaders() })
  if (!res.ok) throw new Error(`Jellyfin 列表查询失败 ${res.status}`)
  const data = (await res.json()) as { Items?: Array<{ Id: string; Path?: string; Name?: string }> }
  const upper = code.toUpperCase()
  const item =
    data.Items?.find((i) => (i.Path || '').toUpperCase().includes(upper)) ||
    data.Items?.find((i) => (i.Name || '').toUpperCase().includes(upper))
  if (!item) return null

  const body = {
    Name: m.title || code,
    OriginalTitle: m.originalTitle || code,
    Overview: m.overview || '',
    Genres: m.genres,
    Tags: m.series ? [m.series] : [],
    Studios: m.maker ? [{ Name: m.maker }] : [],
    PremiereDate: m.releaseDate || undefined,
    ProductionYear: m.releaseDate ? Number(m.releaseDate.slice(0, 4)) : undefined,
    People: m.actors.map((name, idx) => ({ Name: name, Type: 'Actor', Role: '', SortOrder: idx })),
  }
  const upd = await fetch(`${JF_URL}/Items/${item.Id}`, {
    method: 'POST',
    headers: jfHeaders(),
    body: JSON.stringify(body),
  })
  if (!upd.ok) throw new Error(`Jellyfin 写入失败 ${upd.status}`)
  return { itemId: item.Id, name: body.Name }
}

/**
 * 上传封面到 Jellyfin。
 * 注意：该接口要的是「base64 正文 + image/* Content-Type」，
 * 直接发二进制会 500（内部 FromBase64Transform 异常）。
 */
async function uploadPrimaryImage(itemId: string, imagePath: string) {
  const b64 = fs.readFileSync(imagePath).toString('base64')
  const res = await fetch(`${JF_URL}/Items/${itemId}/Images/Primary`, {
    method: 'POST',
    headers: {
      Authorization: jfHeaders().Authorization,
      'Content-Type': 'image/jpeg',
    },
    body: b64,
  })
  if (!res.ok) throw new Error(`封面上传失败 ${res.status}`)
}

async function launchBrowser(): Promise<Browser> {
  const args = [
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    '--window-position=100,100',
    '--window-size=1200,800',
    `--user-data-dir=${PROFILE_DIR}`,
  ]
  if (proxy) args.push(`--proxy-server=${proxy}`, '--proxy-bypass-list=<-loopback>')
  return puppeteer.launch({
    executablePath: CHROME,
    headless: false,
    args,
    ignoreDefaultArgs: ['--enable-automation'],
    defaultViewport: null,
  })
}

async function scrapeOne(browser: Browser, code: string) {
  const item = findItem(code)
  if (!item) return { code, ok: false as const, error: '库中未找到该番号的文件' }

  const page = await browser.newPage()
  try {
    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    )
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined })
    })
    await page.bringToFront()

    await page
      .goto(`https://missav.ai/cn/${code.toLowerCase()}`, {
        waitUntil: 'domcontentloaded',
        timeout: 60_000,
      })
      .catch(() => null)

    let html = ''
    const deadline = Date.now() + 180_000
    let hinted = false
    while (Date.now() < deadline) {
      html = await page.content()
      const t = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || '').trim()
      if (t && !/请稍候|請稍候|just a moment/i.test(t)) break
      if (!hinted) {
        hinted = true
        console.error(`[hint] ${code}: 若窗口显示人机验证请点击，最多等待 180 秒`)
      }
      await new Promise((r) => setTimeout(r, 2000))
    }
    await page.waitForSelector('div.text-secondary', { timeout: 15_000 }).catch(() => null)
    await new Promise((r) => setTimeout(r, 1200))
    html = await page.content()

    if (!/og:title/i.test(html) || /just a moment/i.test(html.slice(0, 3000))) {
      return { code, ok: false as const, error: '仍被人机验证拦截' }
    }

    const m = parseMissavPage(html)
    const base = path.basename(item.video, path.extname(item.video))
    const nfoPath = item.dir ? path.join(item.dir, 'movie.nfo') : path.join(path.dirname(item.video), `${base}.nfo`)
    fs.writeFileSync(nfoPath, buildNfo(code, m), 'utf-8')

    let coverBytes = 0
    let coverPath: string | null = null
    if (m.coverUrl) {
      coverPath = item.dir
        ? path.join(item.dir, 'poster.jpg')
        : path.join(path.dirname(item.video), `${base}-poster.jpg`)
      try {
        coverBytes = await downloadCover(m.coverUrl, coverPath)
      } catch (e) {
        coverPath = null
        console.error(`[warn] ${code} 封面失败: ${(e as Error).message}`)
      }
    }

    let applied: { itemId: string; name: string } | null = null
    try {
      applied = await applyToJellyfin(code, m)
      if (applied && coverPath) {
        await uploadPrimaryImage(applied.itemId, coverPath)
      }
    } catch (e) {
      console.error(`[warn] ${code} 写入 Jellyfin 失败: ${(e as Error).message}`)
    }

    return {
      code,
      ok: true as const,
      title: m.title,
      actors: m.actors,
      genres: m.genres,
      maker: m.maker,
      nfo: nfoPath,
      coverKB: Math.round(coverBytes / 1024),
      jellyfinApplied: Boolean(applied),
    }
  } finally {
    await page.close().catch(() => null)
  }
}

async function main() {
  const codes = process.argv.slice(2).map((c) => c.trim().toUpperCase()).filter(Boolean)
  if (!codes.length) {
    console.error('用法: npx tsx scripts/scrape-to-library.ts <番号...>')
    process.exit(1)
  }

  fs.mkdirSync(CACHE_DIR, { recursive: true })
  let browser = await launchBrowser()

  try {
    for (const code of codes) {
      let done = false
      for (let attempt = 1; attempt <= 2 && !done; attempt++) {
        try {
          if (!browser.connected) browser = await launchBrowser()
          const result = await scrapeOne(browser, code)
          console.log(JSON.stringify(result))
          done = true
        } catch (e) {
          const msg = (e as Error).message
          console.error(`[retry] ${code} 第 ${attempt} 次失败: ${msg}`)
          if (attempt === 2) {
            console.log(JSON.stringify({ code, ok: false, error: msg }))
          } else if (!browser.connected) {
            try {
              browser = await launchBrowser()
            } catch {
              /* ignore */
            }
          }
        }
      }
    }
  } finally {
    await browser.close().catch(() => null)
  }
}

void main()
