import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import puppeteer, { type Browser } from 'puppeteer-core'

/**
 * 无头浏览器抓取层
 *
 * 复用系统已安装的 Chrome（puppeteer-core 不打包 Chromium），
 * 用于绕过 MissAV / TorrentKitty 这类带 JS 人机验证的站点。
 *
 * 环境变量：
 *   SCRAPER_BROWSER=0        关闭浏览器抓取，退回普通 HTTP
 *   CHROME_PATH=<exe>        指定 Chrome/Edge 可执行文件
 *   SCRAPER_PROXY=<url>      代理，例如 http://127.0.0.1:7897
 *   SCRAPER_HEADLESS=0       显示浏览器窗口（调试用）
 */

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(os.homedir(), 'AppData\\Local\\Google\\Chrome\\Application\\chrome.exe'),
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
].filter(Boolean) as string[]

export function detectChromePath(): string | null {
  for (const candidate of CHROME_CANDIDATES) {
    try {
      if (fs.existsSync(candidate)) return candidate
    } catch {
      /* ignore */
    }
  }
  return null
}

export function isBrowserScrapingEnabled(): boolean {
  return process.env.SCRAPER_BROWSER !== '0'
}

/** 手动过验证模式：窗口显示在前台，等用户点完人机验证 */
export function isManualChallengeMode(): boolean {
  return process.env.SCRAPER_CF_MANUAL === '1'
}

function detectProxy(): string | null {
  const raw =
    process.env.SCRAPER_PROXY ||
    process.env.HTTPS_PROXY ||
    process.env.HTTP_PROXY ||
    null
  if (!raw) return null
  return raw.replace(/^https?:\/\//i, '').replace(/\/$/, '')
}

let browserPromise: Promise<Browser> | null = null
let idleTimer: ReturnType<typeof setTimeout> | null = null
let activePages = 0
let lastError: string | null = null

const MAX_PAGES = 2
const IDLE_MS = 5 * 60 * 1000

async function launchBrowser(): Promise<Browser> {
  const executablePath = detectChromePath()
  if (!executablePath) {
    throw new Error('未找到 Chrome/Edge，可设置 CHROME_PATH 环境变量指定路径')
  }

  const userDataDir = process.env.SCRAPER_USER_DATA_DIR || null
  const args = [
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-blink-features=AutomationControlled',
    // 窗口必须真正在屏幕内可见，否则 Chrome 判定为不可见，CF 验证脚本不执行
    '--window-position=100,100',
    '--window-size=1200,800',
  ]
  // 默认交给 puppeteer 建临时 profile；需要复用 cf_clearance 时才固定目录
  if (userDataDir) {
    args.push(`--user-data-dir=${userDataDir}`)
  }

  const manual = isManualChallengeMode()
  // Cloudflare 只放行「真正可见」的窗口：窗口移到屏幕外会被判定为不可见，
  // 验证脚本不执行，所以窗口保持 100,100 的屏内位置。
  const forceHeadless = process.env.SCRAPER_HEADLESS === '1'
  const headless = manual ? false : forceHeadless

  const proxy = detectProxy()
  if (proxy) {
    args.push(`--proxy-server=${proxy}`, '--proxy-bypass-list=<-loopback>')
  }

  const browser = await puppeteer.launch({
    executablePath,
    headless,
    args,
    // 关键：puppeteer 默认会加 --enable-automation，暴露 navigator.webdriver，
    // Cloudflare 会据此判定为自动化并一直卡在验证页
    ignoreDefaultArgs: ['--enable-automation'],
    // 不做视口模拟：模拟视口会暴露自动化特征，Cloudflare 会直接拦
    defaultViewport: null,
    protocolTimeout: 60_000,
  })

  browser.on('disconnected', () => {
    browserPromise = null
  })

  console.log(`[browser] launched ${path.basename(executablePath)}${proxy ? ` via ${proxy}` : ''}`)
  return browser
}

export async function getBrowser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = launchBrowser().catch((err) => {
      browserPromise = null
      throw err
    })
  }
  return browserPromise
}

export async function closeBrowser(): Promise<void> {
  if (idleTimer) {
    clearTimeout(idleTimer)
    idleTimer = null
  }
  const current = browserPromise
  browserPromise = null
  if (!current) return
  try {
    const browser = await current
    await browser.close()
  } catch {
    /* ignore */
  }
}

function scheduleIdleClose() {
  if (idleTimer) clearTimeout(idleTimer)
  idleTimer = setTimeout(() => {
    void closeBrowser()
  }, IDLE_MS)
}

async function acquireSlot(): Promise<void> {
  while (activePages >= MAX_PAGES) {
    await new Promise((r) => setTimeout(r, 50))
  }
  activePages += 1
}

function releaseSlot() {
  activePages = Math.max(0, activePages - 1)
}

export interface BrowserPageResult {
  status: number
  html: string
  finalUrl: string
  elapsedMs: number
  via: 'browser'
}

export interface BrowserFetchOptions {
  timeoutMs?: number
  /** 额外等待页面里出现的 CSS 选择器 */
  waitForSelector?: string
  /** 人机验证最长等待时间 */
  challengeTimeoutMs?: number
}

const CHALLENGE_MARKERS = [
  'cf-browser-verification',
  'challenge-platform',
  'just a moment',
  'verify you are human',
  'checking your browser',
  '人机验证',
]

/**
 * 只根据页面内容判断是否为人机验证页。
 * 注意：正常页面（如 nowsecure.nl）的脚本里也可能出现 challenge-platform 字样，
 * 所以只在小体积页面或标题命中时才判定。
 */
function isChallengeDocument(html: string): boolean {  const title = (/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '')
    .trim()
    .toLowerCase()
  const titleHit = [
    'just a moment',
    'attention required',
    'checking your browser',
    '请稍候',
    '請稍候',
    '正在验证',
    '正在驗證',
  ].some((t) => title.includes(t))
  if (titleHit) return true

  if (html.length > 60_000) return false
  const head = html.slice(0, 8000).toLowerCase()
  return CHALLENGE_MARKERS.some((m) => head.includes(m))
}

/** 供上层复用：判断返回内容是否仍是被拦截的验证页 */
export function isChallengeHtml(html: string, status?: number): boolean {
  if (status === 403 || status === 429 || status === 503) return true
  return isChallengeDocument(html)
}

export async function fetchPageWithBrowser(
  url: string,
  options: BrowserFetchOptions = {},
): Promise<BrowserPageResult> {
  const timeoutMs = options.timeoutMs ?? 30_000
  const challengeTimeoutMs =
    options.challengeTimeoutMs ?? (isManualChallengeMode() ? 180_000 : 15_000)
  const started = Date.now()

  await acquireSlot()
  let page: Awaited<ReturnType<Browser['newPage']>> | null = null
  try {
    const browser = await getBrowser()
    page = await browser.newPage()

    await page.setUserAgent(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
    )
    await page.evaluateOnNewDocument(() => {
      Object.defineProperty(navigator, 'webdriver', { get: () => undefined })
    })
    // 必须置前：被其他窗口遮挡时 Chrome 会节流，CF 验证脚本跑不完
    await page.bringToFront()

    const response = await page.goto(url, {
      waitUntil: 'domcontentloaded',
      timeout: timeoutMs,
    })

    let html = await page.content()
    const initialStatus = response?.status() ?? 200
    const challengeDeadline = Date.now() + challengeTimeoutMs
    // 循环里只看页面本身（标题/标记），不看状态码，避免 403 一上来就判死等满
    while (isChallengeDocument(html) && Date.now() < challengeDeadline) {
      await new Promise((r) => setTimeout(r, 1200))
      html = await page.content()
    }

    if (isChallengeDocument(html)) {
      throw new Error('页面仍处于人机验证状态（可能需要手动过一次验证）')
    }

    // CF 自动放行后会重新导航，用 Navigation Timing 拿最新的真实状态码
    let finalStatus = initialStatus
    try {
      const navStatus = await page.evaluate(() => {
        const nav = performance.getEntriesByType('navigation')[0] as
          | (PerformanceNavigationTiming & { responseStatus?: number })
          | undefined
        return nav?.responseStatus ?? 0
      })
      if (navStatus) finalStatus = navStatus
    } catch {
      /* 拿不到就沿用初始状态码 */
    }

    if (options.waitForSelector) {
      try {
        await page.waitForSelector(options.waitForSelector, { timeout: 8_000 })
        html = await page.content()
      } catch {
        /* selector 可选，超时不致命 */
      }
    }

    // 详情面板是客户端渲染的，给页面留出挂载时间
    await new Promise((r) => setTimeout(r, 1500))
    html = await page.content()

    lastError = null
    return {
      status: finalStatus,
      html,
      finalUrl: page.url(),
      elapsedMs: Date.now() - started,
      via: 'browser',
    }
  } catch (err) {
    lastError = (err as Error).message
    throw err
  } finally {
    if (page) {
      try {
        await page.close()
      } catch {
        /* ignore */
      }
    }
    releaseSlot()
    scheduleIdleClose()
  }
}

export function getBrowserStatus() {
  return {
    enabled: isBrowserScrapingEnabled(),
    manualChallengeMode: isManualChallengeMode(),
    chromePath: detectChromePath(),
    running: browserPromise !== null,
    activePages,
    lastError,
    proxy: detectProxy(),
  }
}
