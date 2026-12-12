import { execFile, execSync } from 'child_process'
import fs from 'fs'
import path from 'path'
import { promisify } from 'util'
import express from 'express'
import cors from 'cors'
import * as cheerio from 'cheerio'
import { ProxyAgent } from 'undici'
import WebTorrent from 'webtorrent'
import {
  closeBrowser,
  fetchPageWithBrowser,
  getBrowserStatus,
  isBrowserScrapingEnabled,
  isChallengeHtml,
} from './browser.js'
import { normalizeVideoCode, parseMissavPage } from './missav-parse.js'
import {
  applyMetadata,
  coerceMetadata,
  uploadPrimaryImage,
  writeLocalAssets,
} from './library-scrape.js'
import {
  getAutoState,
  restoreWatch,
  runAutoScrape,
  startWatch,
  stopWatch,
} from './auto-scraper.js'

const execFileAsync = promisify(execFile)

const app = express()
const PORT = Number(process.env.API_PORT || 3001)

app.use(cors())
app.use(express.json({ limit: '2mb' }))

const DEFAULT_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept:
    'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
  'Accept-Language': 'zh-TW,zh;q=0.9,en-US;q=0.8,en;q=0.7',
}

function detectProxyUrl(): string | null {
  const envProxy =
    process.env.SCRAPER_PROXY ||
    process.env.HTTPS_PROXY ||
    process.env.HTTP_PROXY
  if (envProxy) return envProxy

  if (process.platform === 'win32') {
    try {
      const out = execSync(
        'reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyEnable',
        { encoding: 'utf8' },
      )
      if (!/0x1/i.test(out)) return null
      const srvOut = execSync(
        'reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings" /v ProxyServer',
        { encoding: 'utf8' },
      )
      const match = srvOut.match(/ProxyServer\s+REG_SZ\s+(\S+)/i)
      if (match?.[1]) {
        const raw = match[1].trim()
        return raw.startsWith('http') ? raw : `http://${raw}`
      }
    } catch {
      return null
    }
  }
  return null
}

let cachedProxyUrl: string | null = null
let cachedProxyAgent: ProxyAgent | undefined

function getProxyDispatcher(): ProxyAgent | undefined {
  const currentUrl = detectProxyUrl()
  if (currentUrl !== cachedProxyUrl) {
    cachedProxyUrl = currentUrl
    cachedProxyAgent = currentUrl ? new ProxyAgent(currentUrl) : undefined
    if (currentUrl) {
      console.log(`[Fluoresce API] using proxy ${currentUrl} for external scraping`)
    }
  }
  return cachedProxyAgent
}

async function externalFetch(url: string): Promise<Response> {
  const dispatcher = getProxyDispatcher()
  const init: RequestInit & { dispatcher?: ProxyAgent } = {
    headers: DEFAULT_HEADERS,
    redirect: 'follow',
    signal: AbortSignal.timeout(15_000),
  }
  if (dispatcher) {
    init.dispatcher = dispatcher
  }
  try {
    return await fetch(url, init)
  } catch (err) {
    const code = (err as Error & { cause?: { code?: string } })?.cause?.code
    if (code === 'ECONNRESET') {
      return await fetch(url, init)
    }
    throw err
  }
}

function formatFetchError(err: unknown, fallback: string): string {
  if (!(err instanceof Error)) return fallback
  const cause = (err as Error & { cause?: { code?: string; message?: string } })
    .cause
  const detail = cause?.code || cause?.message || err.message
  return `${fallback}（${detail}）`
}

interface PageFetchResult {
  status: number
  html: string
  finalUrl: string
  via: 'browser' | 'http'
}

/**
 * 抓取外部页面：优先走无头浏览器（可绕过 JS 人机验证），
 * 浏览器不可用或失败时回退到 undici。
 */
async function scrapeFetch(url: string, selector?: string): Promise<PageFetchResult> {
  if (isBrowserScrapingEnabled()) {
    // 不做重试：Cloudflare 跳转后旧 page 会 detached，重试只会拿到失效 Frame。
    // 单次长等待（180s）与 scripts/scrape-browser.ts 的行为保持一致。
    try {
      const result = await fetchPageWithBrowser(url, {
        waitForSelector: selector,
        timeoutMs: 60_000,
        challengeTimeoutMs: 180_000,
      })
      if (!isChallengeHtml(result.html, result.status) && result.html.length > 500) {
        return {
          status: result.status,
          html: result.html,
          finalUrl: result.finalUrl,
          via: 'browser',
        }
      }
      console.warn(`[scrape] browser blocked (status ${result.status})`)
    } catch (err) {
      console.warn(`[scrape] browser failed: ${(err as Error).message}`)
    }
  }

  const response = await externalFetch(url)
  return {
    status: response.status,
    html: await response.text(),
    finalUrl: response.url,
    via: 'http',
  }
}

function isAntiBotChallenge(status: number, html: string): boolean {
  // 交给浏览器模块做精确判断：正常页面里也可能出现 challenge-platform 字样，
  // 旧的「全文包含关键字」判断会把正常页面误判成被拦截。
  return isChallengeHtml(html, status)
}

function buildMissAvUrl(rawQuery: string): string {
  const trimmed = rawQuery.trim()
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed
  }
  // 能从文件名/乱七八糟的前缀里提取出标准番号，就直接拼详情页
  const code = normalizeVideoCode(trimmed)
  if (code) {
    return `https://missav.ai/cn/${code.toLowerCase()}`
  }
  return `https://missav.ai/search/${encodeURIComponent(trimmed)}`
}

function buildTorrentKittyUrl(rawQuery: string): string {
  const trimmed = rawQuery.trim()
  return `https://tw.torrentkitty.one/search/${encodeURIComponent(trimmed)}/`
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: new Date().toISOString() })
})

app.get('/api/scraper/status', (_req, res) => {
  res.json(getBrowserStatus())
})

/**
 * 预热浏览器：打开页面等待人机验证通过，把 cookie 写进浏览器 profile。
 * 需要配合 SCRAPER_CF_MANUAL=1 使用（窗口可见，可手动点验证）。
 */
app.post('/api/scraper/warmup', async (req, res) => {
  const url = String(req.body?.url || 'https://missav.ai/').trim()
  try {
    const result = await fetchPageWithBrowser(url, {
      timeoutMs: 45_000,
      challengeTimeoutMs: 180_000,
    })
    res.json({
      ok: true,
      status: result.status,
      htmlLength: result.html.length,
      finalUrl: result.finalUrl,
      elapsedMs: result.elapsedMs,
    })
  } catch (err) {
    res.json({ ok: false, error: (err as Error).message })
  }
})

app.post('/api/scrape', async (req, res) => {
  const query = String(req.body?.query || '').trim()
  if (!query) {
    res.status(400).json({ error: '请提供番号、关键词或 MissAV 链接' })
    return
  }

  const targetUrl = buildMissAvUrl(query)

  try {
    // 等详情面板（.text-secondary 字段块）挂载，比 og:title 晚
    const page = await scrapeFetch(targetUrl, 'div.text-secondary')
    const html = page.html
    if (isAntiBotChallenge(page.status, html)) {
      res.json({
        blocked: true,
        via: page.via,
        openUrl: targetUrl,
        status: page.status,
        message:
          'MissAV 返回了人机验证/防护页面，无头浏览器也未能通过，请点击「打开网页」手动查看或完成验证。',
      })
      return
    }

    if (page.status >= 400) {
      res.json({
        blocked: false,
        via: page.via,
        openUrl: targetUrl,
        error: `请求返回状态码 ${page.status}，请尝试直接打开网页确认链接。`,
      })
      return
    }

    const parsed = parseMissavPage(html)
    const codeMatch = query.match(/[A-Za-z]{2,6}-\d{2,6}/i)
    const code =
      parsed.code || (codeMatch ? codeMatch[0].toUpperCase() : query.toUpperCase())

    res.json({
      blocked: false,
      via: page.via,
      openUrl: targetUrl,
      metadata: {
        code,
        title: parsed.title,
        originalTitle: parsed.originalTitle,
        overview: parsed.overview,
        coverUrl: parsed.coverUrl,
        releaseDate: parsed.releaseDate,
        actors: parsed.actors,
        genres: parsed.genres,
      },
    })
  } catch (err) {
    res.json({
      blocked: false,
      openUrl: targetUrl,
      error: formatFetchError(err, '无法连接到 MissAV，请检查网络或代理设置'),
    })
  }
})

async function fetchImageBuffer(url: string): Promise<Buffer> {
  const res = await externalFetch(url)
  if (!res.ok) throw new Error(`图片请求失败 ${res.status}`)
  return Buffer.from(await res.arrayBuffer())
}

/** 扫描后自动刮削：状态 */
app.get('/api/scrape/auto/status', (_req, res) => {
  res.json(getAutoState())
})

/** 扫描后自动刮削：立即跑一轮 */
app.post('/api/scrape/auto', async (req, res) => {
  const { serverUrl, accessToken, limit } = req.body || {}
  if (!serverUrl || !accessToken) {
    res.status(400).json({ error: '缺少 serverUrl / accessToken' })
    return
  }
  try {
    const result = await runAutoScrape(
      { jfUrl: String(serverUrl), accessToken: String(accessToken), limit: Number(limit) || undefined },
      'manual',
      fetchImageBuffer,
    )
    res.json(result)
  } catch (err) {
    res.status(500).json({ error: (err as Error).message })
  }
})

/** 扫描后自动刮削：开关常驻监听 */
app.post('/api/scrape/auto/watch', (req, res) => {
  const { enabled, serverUrl, accessToken, limit } = req.body || {}
  if (enabled) {
    if (!serverUrl || !accessToken) {
      res.status(400).json({ error: '开启监听需要 serverUrl / accessToken' })
      return
    }
    res.json(
      startWatch({
        jfUrl: String(serverUrl),
        accessToken: String(accessToken),
        limit: Number(limit) || undefined,
      }),
    )
  } else {
    res.json(stopWatch())
  }
})

/**
 * 一条龙：浏览器刮削 → 写 NFO/封面 → 写入 Jellyfin 元数据 → 上传封面
 * body: { query, itemId, serverUrl, accessToken }
 */
app.post('/api/scrape/apply', async (req, res) => {
  const { query, itemId, serverUrl, accessToken } = req.body || {}
  if (!query || !itemId || !serverUrl || !accessToken) {
    res.status(400).json({ error: '缺少必要参数（query/itemId/serverUrl/accessToken）' })
    return
  }

  const base = String(serverUrl).replace(/\/+$/, '')
  const targetUrl = buildMissAvUrl(String(query))

  try {
    const page = await scrapeFetch(targetUrl, 'div.text-secondary')
    if (isAntiBotChallenge(page.status, page.html)) {
      res.json({
        blocked: true,
        via: page.via,
        openUrl: targetUrl,
        message: 'MissAV 人机验证未通过，请先在窗口中手动完成验证后重试。',
      })
      return
    }

    const meta = parseMissavPage(page.html)
    const code =
      meta.code || String(query).match(/[A-Za-z]{2,10}-\d{2,6}/)?.[0]?.toUpperCase() || String(query).toUpperCase()
    meta.code = code

    const itemRes = await fetch(`${base}/Items/${itemId}`, {
      headers: buildJellyfinHeaders(accessToken),
      signal: AbortSignal.timeout(10_000),
    })
    if (!itemRes.ok) {
      res.status(itemRes.status).json({ error: `读取条目失败 ${itemRes.status}` })
      return
    }
    const item = (await itemRes.json()) as { Path?: string }
    const itemPath = String(item.Path || '')

    const assets = await writeLocalAssets(itemPath, code, meta, fetchImageBuffer)
    await applyMetadata(base, accessToken, itemId, meta)
    let coverUploaded = false
    if (assets.coverPath) {
      await uploadPrimaryImage(base, accessToken, itemId, fs.readFileSync(assets.coverPath))
      coverUploaded = true
    }

    res.json({
      ok: true,
      via: page.via,
      metadata: meta,
      assets,
      coverUploaded,
    })
  } catch (err) {
    res.status(500).json({ error: formatFetchError(err, '刮削并入库失败') })
  }
})

app.get('/api/torrents', async (req, res) => {
  const query = String(req.query.q || '').trim()
  if (!query) {
    res.status(400).json({ error: '请提供搜索关键词' })
    return
  }

  const targetUrl = buildTorrentKittyUrl(query)

  try {
    const page = await scrapeFetch(targetUrl, '#archiveResult')
    const html = page.html
    if (isAntiBotChallenge(page.status, html)) {
      res.json({
        blocked: true,
        via: page.via,
        openUrl: targetUrl,
        items: [],
        message:
          'TorrentKitty 返回了人机验证/防护页面，请点击「在 TorrentKitty 打开」直接搜索下载。',
      })
      return
    }

    const $ = cheerio.load(html)
    const items: Array<{
      name: string
      size: string
      date: string
      magnet: string
    }> = []

    $('#archiveResult tr').each((_i, row) => {
      const name = $(row).find('td.name').text().trim()
      const size = $(row).find('td.size').text().trim()
      const date = $(row).find('td.date').text().trim()
      const magnet =
        $(row).find('a[href^="magnet:"]').attr('href')?.trim() || ''

      if (name && magnet) {
        items.push({ name, size, date, magnet })
      }
    })

    res.json({
      blocked: false,
      via: page.via,
      openUrl: targetUrl,
      items: items.slice(0, 30),
    })
  } catch (err) {
    res.json({
      blocked: false,
      openUrl: targetUrl,
      items: [],
      error: formatFetchError(err, '无法连接到 TorrentKitty，请检查网络或代理设置'),
    })
  }
})

function buildJellyfinHeaders(accessToken: string, extra?: Record<string, string>) {
  return {
    Authorization: `MediaBrowser Token="${accessToken}"`,
    'X-Emby-Token': accessToken,
    ...extra,
  }
}

const ACTOR_ZH_MAP: Array<[RegExp, string]> = [
  [/三上悠亜|三上悠亞|yua\s*mikami/i, '三上悠亚'],
  [/橋本ありな|桥本ありな|arina\s*hashimoto/i, '桥本有菜'],
  [/新ありな|arina\s*arata/i, '新有菜'],
  [/深田えいみ|eimi\s*fukada/i, '深田咏美'],
  [/天使もえ|moe\s*amatsuka/i, '天使萌'],
  [/櫻空もも|桜空もも|momo\s*sakura/i, '樱空桃'],
  [/桃乃木かな|kana\s*momonogi/i, '桃乃木香奈'],
  [/相沢みなみ|相澤南|minami\s*aizawa/i, '相泽南'],
  [/河北彩花|河北彩伽|saika\s*kawakita/i, '河北彩花'],
  [/石川澪|mio\s*ishikawa/i, '石川澪'],
  [/伊藤舞雪|mayuki\s*ito/i, '伊藤舞雪'],
  [/楓カレン|枫カレン|karen\s*kaede/i, '枫可怜'],
  [/山岸逢花|山岸あや花|aika\s*yamagishi/i, '山岸逢花'],
  [/小倉由菜|yuna\s*ogura/i, '小仓由菜'],
  [/明里つむぎ|tsumugi\s*akari/i, '明里紬'],
  [/葵つかさ|tsukasa\s*aoi/i, '葵司'],
  [/凪ひかる|hikaru\s*nagi/i, '凪光'],
  [/瀬戸環奈|kanna\s*seto/i, '濑户环奈'],
  [/鈴村あいり|airi\s*suzumura/i, '铃村爱里'],
  [/凉森れむ|remu\s*suzumori/i, '凉森玲梦'],
  [/七沢みあ|mia\s*nanasawa/i, '七泽米亚'],
  [/水卜さくら|sakura\s*miura/i, '水卜樱'],
  [/神宮寺ナオ|nao\s*jinguji/i, '神宫寺奈绪'],
  [/木下ひまり|himari\s*kinoshita/i, '木下日葵'],
]

function normalizeActorName(raw: string): string {
  const trimmed = raw.trim()
  for (const [pattern, zh] of ACTOR_ZH_MAP) {
    if (pattern.test(trimmed)) return zh
  }
  return trimmed
}

app.post('/api/jellyfin/apply-metadata', async (req, res) => {
  const { serverUrl, accessToken, itemId, userId, metadata } = req.body || {}
  if (!serverUrl || !accessToken || !itemId || !userId || !metadata) {
    res.status(400).json({ error: '缺少必要参数' })
    return
  }

  const base = String(serverUrl).replace(/\/+$/, '')

  try {
    const itemRes = await fetch(`${base}/Items/${itemId}?userId=${encodeURIComponent(userId)}`, {
      headers: buildJellyfinHeaders(accessToken),
      signal: AbortSignal.timeout(10_000),
    })

    if (!itemRes.ok) {
      const msg =
        itemRes.status === 401
          ? 'Jellyfin 登录凭证已失效 (401)，请点击左侧「退出登录」后重新登录'
          : `读取 Jellyfin 条目失败 (${itemRes.status})`
      res.status(itemRes.status).json({ error: msg })
      return
    }

    const currentItem = (await itemRes.json()) as Record<string, unknown>

    // 只提交可写字段。之前把整个 BaseItemDto 原样回写会导致 500
    // （Path/DateCreated/ImageTags 等只读字段会被拒绝）。
    const code = String(metadata.code || '').toUpperCase()
    const meta = coerceMetadata(metadata as Record<string, unknown>, code)
    if (Array.isArray(meta.actors)) {
      meta.actors = Array.from(
        new Set(meta.actors.map((a) => normalizeActorName(a)).filter(Boolean)),
      )
    }
    await applyMetadata(base, accessToken, itemId, meta)

    // 顺手落本地 NFO/封面并把封面写进 Jellyfin（失败不影响元数据写入结果）
    let assets = null
    try {
      const itemPath = String(currentItem.Path || '')
      if (itemPath && code) {
        assets = await writeLocalAssets(itemPath, code, meta, fetchImageBuffer)
        if (assets.coverPath) {
          await uploadPrimaryImage(base, accessToken, itemId, fs.readFileSync(assets.coverPath))
        }
      }
    } catch (err) {
      console.warn('[apply-metadata] 本地资源/封面处理失败:', (err as Error).message)
    }

    res.json({ ok: true, assets })
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '写入 Jellyfin 元数据时出错',
    })
  }
})

app.post('/api/jellyfin/batch-tags', async (req, res) => {
  const { serverUrl, accessToken, userId, itemIds, addActors, addGenres } =
    req.body || {}
  if (
    !serverUrl ||
    !accessToken ||
    !userId ||
    !Array.isArray(itemIds) ||
    itemIds.length === 0
  ) {
    res.status(400).json({ error: '缺少必要参数' })
    return
  }

  const base = String(serverUrl).replace(/\/+$/, '')
  const newActors: string[] = Array.isArray(addActors) ? addActors : []
  const newGenres: string[] = Array.isArray(addGenres) ? addGenres : []
  let updated = 0

  for (const itemId of itemIds) {
    try {
      const itemRes = await fetch(`${base}/Items/${itemId}?userId=${encodeURIComponent(userId)}`, {
        headers: buildJellyfinHeaders(accessToken),
        signal: AbortSignal.timeout(10_000),
      })
      if (!itemRes.ok) continue
      const currentItem = (await itemRes.json()) as {
        Genres?: string[]
        People?: Array<{ Name?: string; Type?: string }>
      }

      const mergedGenres = Array.from(
        new Set([...(currentItem.Genres || []), ...newGenres]),
      )
      const existingPeople = currentItem.People || []
      const existingActorNames = new Set(
        existingPeople.map((p) => p.Name).filter(Boolean),
      )
      const mergedPeople = [
        ...existingPeople,
        ...newActors
          .map((n) => normalizeActorName(n))
          .filter((n) => n && !existingActorNames.has(n))
          .map((Name) => ({ Name, Type: 'Actor' })),
      ]

      const saveRes = await fetch(`${base}/Items/${itemId}`, {
        method: 'POST',
        headers: buildJellyfinHeaders(accessToken, {
          'Content-Type': 'application/json',
        }),
        body: JSON.stringify({
          ...currentItem,
          Genres: mergedGenres,
          People: mergedPeople,
        }),
        signal: AbortSignal.timeout(10_000),
      })
      if (saveRes.ok) updated += 1
    } catch {
      // continue remaining items
    }
  }

  res.json({ ok: true, updated })
})

app.post('/api/jellyfin/extract-cover', async (req, res) => {
  const { serverUrl, accessToken, itemId } = req.body || {}
  if (!serverUrl || !accessToken || !itemId) {
    res.status(400).json({ error: '缺少必要参数' })
    return
  }

  const base = String(serverUrl).replace(/\/+$/, '')
  const streamUrl = `${base}/Videos/${itemId}/stream?Static=true&api_key=${encodeURIComponent(accessToken)}`

  try {
    const { stdout } = await execFileAsync(
      'ffmpeg',
      [
        '-ss',
        '00:00:30',
        '-i',
        streamUrl,
        '-vframes',
        '1',
        '-q:v',
        '3',
        '-f',
        'image2pipe',
        '-vcodec',
        'mjpeg',
        'pipe:1',
      ],
      { encoding: 'buffer', maxBuffer: 10 * 1024 * 1024, timeout: 25_000 },
    )

    if (!stdout || stdout.length === 0) {
      res.status(500).json({ error: 'ffmpeg 未能截取到画面' })
      return
    }

    const base64Img = stdout.toString('base64')
    const uploadRes = await fetch(`${base}/Items/${itemId}/Images/Primary`, {
      method: 'POST',
      headers: {
        'Content-Type': 'image/jpeg',
        'X-Emby-Token': accessToken,
      },
      body: base64Img,
      signal: AbortSignal.timeout(15_000),
    })

    if (!uploadRes.ok) {
      res
        .status(uploadRes.status)
        .json({ error: `上传封面到 Jellyfin 失败 (${uploadRes.status})` })
      return
    }

    res.json({ ok: true })
  } catch (err) {
    const msg =
      err instanceof Error && err.message.includes('ENOENT')
        ? '未检测到 ffmpeg，请先安装 ffmpeg 并加入系统 PATH'
        : err instanceof Error
          ? err.message
          : '截帧失败'
    res.status(500).json({ error: msg })
  }
})

async function qbLogin(
  baseUrl: string,
  username?: string,
  password?: string,
): Promise<string | null> {
  if (!username) return null
  const form = new URLSearchParams({
    username,
    password: password || '',
  })
  const loginRes = await fetch(`${baseUrl}/api/v2/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: form.toString(),
    signal: AbortSignal.timeout(8_000),
  })
  return loginRes.headers.get('set-cookie')
}

app.post('/api/downloader/test', async (req, res) => {
  const { type, url, username, password, secret } = req.body || {}
  const baseUrl = String(url || '').replace(/\/+$/, '')
  if (!baseUrl) {
    res.status(400).json({ error: '请填写下载器地址' })
    return
  }

  try {
    if (type === 'aria2') {
      const rpcRes = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 'fluoresce',
          method: 'aria2.getVersion',
          params: secret ? [`token:${secret}`] : [],
        }),
        signal: AbortSignal.timeout(8_000),
      })
      const data = (await rpcRes.json()) as {
        result?: { version?: string }
        error?: { message?: string }
      }
      if (data.error) {
        res.status(400).json({ error: data.error.message || 'Aria2 连接失败' })
        return
      }
      res.json({ ok: true, version: `Aria2 ${data.result?.version || ''}` })
      return
    }

    const cookie = await qbLogin(baseUrl, username, password)
    const verRes = await fetch(`${baseUrl}/api/v2/app/version`, {
      headers: cookie ? { Cookie: cookie } : undefined,
      signal: AbortSignal.timeout(8_000),
    })
    if (!verRes.ok) {
      res.status(verRes.status).json({ error: `连接失败 (${verRes.status})` })
      return
    }
    const ver = await verRes.text()
    res.json({ ok: true, version: `qBittorrent ${ver}` })
  } catch (err) {
    res.status(500).json({
      error: formatFetchError(err, '无法连接到下载器'),
    })
  }
})

app.post('/api/downloader/add', async (req, res) => {
  const { config, magnet } = req.body || {}
  const baseUrl = String(config?.url || '').replace(/\/+$/, '')
  if (!baseUrl || !magnet) {
    res.status(400).json({ error: '缺少下载器配置或磁力链接' })
    return
  }

  try {
    if (config.type === 'aria2') {
      const params: unknown[] = config.secret
        ? [`token:${config.secret}`, [magnet]]
        : [[magnet]]
      const rpcRes = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 'fluoresce',
          method: 'aria2.addUri',
          params,
        }),
        signal: AbortSignal.timeout(10_000),
      })
      const data = (await rpcRes.json()) as { error?: { message?: string } }
      if (data.error) {
        res.status(400).json({ error: data.error.message || 'Aria2 添加失败' })
        return
      }
      res.json({ ok: true })
      return
    }

    const cookie = await qbLogin(baseUrl, config.username, config.password)
    const form = new URLSearchParams({ urls: magnet })
    const addRes = await fetch(`${baseUrl}/api/v2/torrents/add`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(cookie ? { Cookie: cookie } : {}),
      },
      body: form.toString(),
      signal: AbortSignal.timeout(10_000),
    })
    if (!addRes.ok) {
      res.status(addRes.status).json({ error: `推送失败 (${addRes.status})` })
      return
    }
    res.json({ ok: true })
  } catch (err) {
    res.status(500).json({ error: formatFetchError(err, '推送到下载器失败') })
  }
})

app.post('/api/downloader/list', async (req, res) => {
  const { type, url, username, password, secret } = req.body || {}
  const baseUrl = String(url || '').replace(/\/+$/, '')
  if (!baseUrl) {
    res.json({ items: [] })
    return
  }

  try {
    if (type === 'aria2') {
      const rpcRes = await fetch(baseUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 'fluoresce',
          method: 'aria2.tellActive',
          params: secret ? [`token:${secret}`] : [],
        }),
        signal: AbortSignal.timeout(8_000),
      })
      const data = (await rpcRes.json()) as {
        result?: Array<{
          gid: string
          totalLength: string
          completedLength: string
          downloadSpeed: string
          status: string
          bittorrent?: { info?: { name?: string } }
        }>
      }
      const items = (data.result || []).map((t) => {
        const total = Number(t.totalLength) || 1
        const done = Number(t.completedLength) || 0
        return {
          id: t.gid,
          name: t.bittorrent?.info?.name || t.gid,
          progress: Math.round((done / total) * 100),
          speed: Number(t.downloadSpeed) || 0,
          state: t.status,
        }
      })
      res.json({ items })
      return
    }

    const cookie = await qbLogin(baseUrl, username, password)
    const listRes = await fetch(`${baseUrl}/api/v2/torrents/info?limit=20`, {
      headers: cookie ? { Cookie: cookie } : undefined,
      signal: AbortSignal.timeout(8_000),
    })
    if (!listRes.ok) {
      res.json({ items: [], error: `状态码 ${listRes.status}` })
      return
    }
    const raw = (await listRes.json()) as Array<{
      hash: string
      name: string
      progress: number
      dlspeed: number
      state: string
    }>
    const items = raw.map((t) => ({
      id: t.hash,
      name: t.name,
      progress: Math.round((t.progress || 0) * 100),
      speed: t.dlspeed || 0,
      state: t.state,
    }))
    res.json({ items })
  } catch (err) {
    res.json({
      items: [],
      error: formatFetchError(err, '无法获取下载列表'),
    })
  }
})

const DEFAULT_DOWNLOAD_DIR = path.resolve(process.cwd(), 'downloads')
const BT_STATE_FILE = path.resolve(process.cwd(), 'server', 'bt-tasks.json')
const btClient = new WebTorrent()

interface PersistedBtTask {
  magnet: string
  infoHash?: string
  downloadPath: string
  jellyfinUrl?: string
  jellyfinToken?: string
  paused?: boolean
}

function loadPersistedBtTasks(): PersistedBtTask[] {
  try {
    if (!fs.existsSync(BT_STATE_FILE)) return []
    const raw = fs.readFileSync(BT_STATE_FILE, 'utf8')
    return JSON.parse(raw) as PersistedBtTask[]
  } catch {
    return []
  }
}

function savePersistedBtTasks(tasks: PersistedBtTask[]) {
  fs.mkdirSync(path.dirname(BT_STATE_FILE), { recursive: true })
  fs.writeFileSync(BT_STATE_FILE, JSON.stringify(tasks, null, 2), 'utf8')
}

function attachTorrentListeners(
  torrent: WebTorrent.Torrent,
  task: PersistedBtTask,
) {
  // Update infoHash in persisted store once parsed
  const tasks = loadPersistedBtTasks()
  const idx = tasks.findIndex((t) => t.magnet === task.magnet)
  if (idx !== -1 && torrent.infoHash && tasks[idx].infoHash !== torrent.infoHash) {
    tasks[idx].infoHash = torrent.infoHash
    savePersistedBtTasks(tasks)
  }

  torrent.on('done', () => {
    console.log(`[Fluoresce BT] download completed: ${torrent.name}`)
    if (task.jellyfinUrl && task.jellyfinToken) {
      const jfBase = String(task.jellyfinUrl).replace(/\/+$/, '')
      void fetch(`${jfBase}/Library/Refresh`, {
        method: 'POST',
        headers: { 'X-Emby-Token': task.jellyfinToken },
      }).catch(() => undefined)
    }
  })
}

// Restore persisted tasks on startup so downloads resume from disk pieces
for (const task of loadPersistedBtTasks()) {
  try {
    fs.mkdirSync(task.downloadPath, { recursive: true })
    const torrent = btClient.add(task.magnet, { path: task.downloadPath })
    attachTorrentListeners(torrent, task)
    if (task.paused) {
      torrent.pause()
    }
  } catch {
    // skip invalid persisted entry
  }
}

btClient.on('error', (err) => {
  console.error('[Fluoresce BT] client error:', err)
})

app.get('/api/bt/list', (_req, res) => {
  const items = btClient.torrents.map((t) => ({
    infoHash: t.infoHash,
    name: t.name || t.infoHash,
    progress: Math.round((t.progress || 0) * 100),
    downloadSpeed: t.downloadSpeed || 0,
    uploadSpeed: t.uploadSpeed || 0,
    numPeers: t.numPeers || 0,
    downloaded: t.downloaded || 0,
    length: t.length || 0,
    done: Boolean(t.done),
    paused: Boolean(t.paused),
    path: t.path,
  }))
  res.json({ items, defaultPath: DEFAULT_DOWNLOAD_DIR })
})

app.post('/api/bt/add', (req, res) => {
  const { magnet, downloadPath, jellyfinUrl, jellyfinToken } = req.body || {}
  const uri = String(magnet || '').trim()
  if (!uri) {
    res.status(400).json({ error: '请提供磁力链接 (magnet:) 或种子地址' })
    return
  }

  const targetDir = String(downloadPath || '').trim() || DEFAULT_DOWNLOAD_DIR
  fs.mkdirSync(targetDir, { recursive: true })

  const existing = btClient.get(uri)
  if (existing) {
    res.json({
      ok: true,
      infoHash: existing.infoHash,
      name: existing.name || existing.infoHash,
      alreadyExists: true,
    })
    return
  }

  try {
    const task: PersistedBtTask = {
      magnet: uri,
      downloadPath: targetDir,
      jellyfinUrl,
      jellyfinToken,
      paused: false,
    }
    const torrent = btClient.add(uri, { path: targetDir })
    const tasks = loadPersistedBtTasks()
    if (!tasks.some((t) => t.magnet === uri)) {
      tasks.push({ ...task, infoHash: torrent.infoHash })
      savePersistedBtTasks(tasks)
    }
    attachTorrentListeners(torrent, task)

    res.json({
      ok: true,
      infoHash: torrent.infoHash,
      name: torrent.name || '正在解析磁力元数据...',
    })
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '添加下载任务失败',
    })
  }
})

app.post('/api/bt/pause', (req, res) => {
  const { infoHash } = req.body || {}
  const t = infoHash ? btClient.get(String(infoHash)) : null
  if (!t) {
    res.status(404).json({ error: '未找到该下载任务' })
    return
  }
  t.pause()
  const tasks = loadPersistedBtTasks()
  const target = tasks.find((x) => x.infoHash === t.infoHash)
  if (target) {
    target.paused = true
    savePersistedBtTasks(tasks)
  }
  res.json({ ok: true })
})

app.post('/api/bt/resume', (req, res) => {
  const { infoHash } = req.body || {}
  const t = infoHash ? btClient.get(String(infoHash)) : null
  if (!t) {
    res.status(404).json({ error: '未找到该下载任务' })
    return
  }
  t.resume()
  const tasks = loadPersistedBtTasks()
  const target = tasks.find((x) => x.infoHash === t.infoHash)
  if (target) {
    target.paused = false
    savePersistedBtTasks(tasks)
  }
  res.json({ ok: true })
})

app.post('/api/bt/remove', (req, res) => {
  const { infoHash, deleteFiles } = req.body || {}
  const t = infoHash ? btClient.get(String(infoHash)) : null
  if (!t) {
    res.status(404).json({ error: '未找到该下载任务' })
    return
  }
  const hash = t.infoHash
  t.destroy({ destroyStore: Boolean(deleteFiles) }, () => {
    const next = loadPersistedBtTasks().filter((x) => x.infoHash !== hash)
    savePersistedBtTasks(next)
    res.json({ ok: true })
  })
})

const VIDEO_EXTS = new Set(['.mp4', '.mkv', '.avi', '.wmv', '.mov', '.ts', '.flv'])

function buildCleanFilename(originalName: string): string {
  const ext = path.extname(originalName)
  const base = path.basename(originalName, ext)

  const fc2 = base.match(/FC2[-_\s]?PPV[-_\s]?(\d{5,8})/i)
  const code = base.match(/\b([A-Za-z]{2,6})[-_]?(\d{2,6})\b/)
  const hasSub = /中字|sub|-c\b|_c\b/i.test(base)
  const has4k = /4k|2160p/i.test(base)

  let cleanBase = ''
  if (fc2) {
    cleanBase = `FC2-PPV-${fc2[1]}`
  } else if (code && !['H264', 'X264', 'H265', 'X265'].includes(code[1].toUpperCase())) {
    cleanBase = `${code[1].toUpperCase()}-${code[2]}`
  } else {
    // Standard movie naming: Movie Name (Year)
    const yearMatch = base.match(/\b((?:19|20)\d{2})\b/)
    const rawMovie = yearMatch
      ? base.slice(0, yearMatch.index).trim()
      : base
    const cleanedTitle =
      rawMovie
        .replace(/\[[^\]]*\]/g, '')
        .replace(/【[^】]*】/g, '')
        .replace(/https?:\/\/\S+/gi, '')
        .replace(/\b[a-z0-9-]+\.(com|net|org|cc|me|xyz|tv|la|io)\b/gi, '')
        .replace(/[._]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim() || base
    cleanBase = yearMatch ? `${cleanedTitle} (${yearMatch[1]})` : cleanedTitle
  }

  const suffixes: string[] = []
  if (hasSub) suffixes.push('C')
  if (has4k) suffixes.push('4K')
  const suffixStr = suffixes.length > 0 ? `-${suffixes.join('-')}` : ''
  return `${cleanBase}${suffixStr}${ext.toLowerCase()}`
}

function collectVideoFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      collectVideoFiles(full, out)
    } else if (VIDEO_EXTS.has(path.extname(entry.name).toLowerCase())) {
      out.push(full)
    }
  }
  return out
}

app.post('/api/files/organize-preview', (req, res) => {
  const sourceDir = String(req.body?.sourceDir || '').trim() || DEFAULT_DOWNLOAD_DIR
  const files = collectVideoFiles(sourceDir)
  const items = files.map((filePath) => {
    const originalName = path.basename(filePath)
    const cleanName = buildCleanFilename(originalName)
    return {
      sourcePath: filePath,
      originalName,
      cleanName,
    }
  })
  res.json({ sourceDir, items })
})

app.post('/api/files/organize-apply', async (req, res) => {
  const { items, targetDir, jellyfinUrl, jellyfinToken } = req.body || {}
  if (!Array.isArray(items) || items.length === 0) {
    res.status(400).json({ error: '没有可归档的文件' })
    return
  }

  const destRoot = String(targetDir || '').trim() || DEFAULT_DOWNLOAD_DIR
  fs.mkdirSync(destRoot, { recursive: true })
  let moved = 0

  for (const item of items as Array<{ sourcePath: string; cleanName: string }>) {
    try {
      if (!item.sourcePath || !fs.existsSync(item.sourcePath)) continue
      const destPath = path.join(destRoot, item.cleanName)
      if (path.resolve(item.sourcePath) === path.resolve(destPath)) continue
      fs.renameSync(item.sourcePath, destPath)
      moved += 1
    } catch {
      // skip locked or cross-device failure by copy+unlink fallback
      try {
        const destPath = path.join(destRoot, item.cleanName)
        fs.copyFileSync(item.sourcePath, destPath)
        fs.unlinkSync(item.sourcePath)
        moved += 1
      } catch {
        // skip
      }
    }
  }

  if (jellyfinUrl && jellyfinToken) {
    const jfBase = String(jellyfinUrl).replace(/\/+$/, '')
    void fetch(`${jfBase}/Library/Refresh`, {
      method: 'POST',
      headers: { 'X-Emby-Token': jellyfinToken },
    }).catch(() => undefined)
  }

  res.json({ ok: true, moved })
})

app.get('/api/bt/files/:infoHash', (req, res) => {
  const t = btClient.get(String(req.params.infoHash))
  if (!t) {
    res.status(404).json({ error: '未找到该磁力任务' })
    return
  }
  const files = t.files
    .map((f, index) => ({
      index,
      name: f.name,
      length: f.length,
      isVideo: VIDEO_EXTS.has(path.extname(f.name).toLowerCase()),
    }))
    .sort((a, b) => Number(b.isVideo) - Number(a.isVideo) || b.length - a.length)

  res.json({
    ready: Boolean(t.ready && t.files.length > 0),
    name: t.name || t.infoHash,
    progress: Math.round((t.progress || 0) * 100),
    downloadSpeed: t.downloadSpeed || 0,
    numPeers: t.numPeers || 0,
    files,
  })
})

app.get('/api/bt/stream/:infoHash', (req, res) => {
  const t = btClient.get(String(req.params.infoHash))
  if (!t || !t.files || t.files.length === 0) {
    res.status(404).json({ error: '磁力元数据尚未就绪' })
    return
  }

  const fileIndexParam = req.query.fileIndex
  let targetFile =
    fileIndexParam !== undefined ? t.files[Number(fileIndexParam)] : undefined

  if (!targetFile) {
    const videoFiles = t.files.filter((f) =>
      VIDEO_EXTS.has(path.extname(f.name).toLowerCase()),
    )
    const pool = videoFiles.length > 0 ? videoFiles : t.files
    targetFile = [...pool].sort((a, b) => b.length - a.length)[0]
  }

  if (!targetFile) {
    res.status(404).json({ error: '未找到可播放的视频文件' })
    return
  }

  const total = targetFile.length
  const ext = path.extname(targetFile.name).toLowerCase()
  const mime =
    ext === '.mkv'
      ? 'video/x-matroska'
      : ext === '.webm'
        ? 'video/webm'
        : 'video/mp4'

  const range = req.headers.range
  if (range) {
    const parts = range.replace(/bytes=/, '').split('-')
    const start = parseInt(parts[0], 10)
    const end = parts[1] ? parseInt(parts[1], 10) : total - 1
    const chunkSize = end - start + 1

    res.writeHead(206, {
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Content-Type': mime,
    })

    const stream = targetFile.createReadStream({ start, end })
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end()
    })
    stream.pipe(res)
  } else {
    res.writeHead(200, {
      'Content-Length': total,
      'Content-Type': mime,
      'Accept-Ranges': 'bytes',
    })
    const stream = targetFile.createReadStream()
    stream.on('error', () => {
      if (!res.headersSent) res.status(500).end()
    })
    stream.pipe(res)
  }
})

app.post('/api/jellyfin/attach-subtitle', async (req, res) => {
  const { serverUrl, accessToken, userId, itemId, filename, content } =
    req.body || {}
  if (!serverUrl || !accessToken || !userId || !itemId || !content) {
    res.status(400).json({ error: '缺少必要参数' })
    return
  }

  const base = String(serverUrl).replace(/\/+$/, '')

  try {
    const itemRes = await fetch(
      `${base}/Items/${itemId}?userId=${encodeURIComponent(userId)}`,
      {
        headers: buildJellyfinHeaders(accessToken),
        signal: AbortSignal.timeout(10_000),
      },
    )
    if (!itemRes.ok) {
      res
        .status(itemRes.status)
        .json({ error: `读取 Jellyfin 条目失败 (${itemRes.status})` })
      return
    }

    const itemData = (await itemRes.json()) as { Path?: string }
    if (!itemData.Path) {
      res.status(400).json({ error: 'Jellyfin 未返回该视频的磁盘路径' })
      return
    }

    const videoDir = path.dirname(itemData.Path)
    const videoBase = path.basename(
      itemData.Path,
      path.extname(itemData.Path),
    )
    const subExt = path.extname(String(filename || 'sub.srt')).toLowerCase() || '.srt'
    const destPath = path.join(videoDir, `${videoBase}.zh${subExt}`)

    fs.mkdirSync(videoDir, { recursive: true })
    fs.writeFileSync(destPath, String(content), 'utf8')

    // Trigger Jellyfin item refresh so the new subtitle is indexed immediately
    void fetch(`${base}/Items/${itemId}/Refresh?Recursive=false`, {
      method: 'POST',
      headers: buildJellyfinHeaders(accessToken),
    }).catch(() => undefined)

    res.json({ ok: true, savedPath: destPath })
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '保存字幕到视频目录失败',
    })
  }
})

const SUB_EXTS = new Set(['.srt', '.vtt', '.ass', '.ssa'])

app.post('/api/jellyfin/list-dir-subtitles', async (req, res) => {
  const { serverUrl, accessToken, userId, itemId } = req.body || {}
  if (!serverUrl || !accessToken || !userId || !itemId) {
    res.status(400).json({ error: '缺少必要参数' })
    return
  }

  const base = String(serverUrl).replace(/\/+$/, '')

  try {
    const itemRes = await fetch(
      `${base}/Items/${itemId}?userId=${encodeURIComponent(userId)}`,
      {
        headers: buildJellyfinHeaders(accessToken),
        signal: AbortSignal.timeout(10_000),
      },
    )
    if (!itemRes.ok) {
      res
        .status(itemRes.status)
        .json({ error: `读取 Jellyfin 条目失败 (${itemRes.status})` })
      return
    }

    const itemData = (await itemRes.json()) as {
      Path?: string
      Name?: string
      OriginalTitle?: string
    }
    if (!itemData.Path) {
      res.json({ videoDir: '', files: [] })
      return
    }

    const videoDir = path.dirname(itemData.Path)
    const files: Array<{ name: string; filePath: string }> = []
    const seenPaths = new Set<string>()

    const addFile = (name: string, filePath: string) => {
      const norm = path.resolve(filePath)
      if (!seenPaths.has(norm)) {
        seenPaths.add(norm)
        files.push({ name, filePath })
      }
    }

    const scanDir = (dir: string, depth = 0, prefix = '') => {
      if (!fs.existsSync(dir) || depth > 2) return
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          scanDir(full, depth + 1, `${prefix}${entry.name}/`)
        } else if (
          entry.isFile() &&
          SUB_EXTS.has(path.extname(entry.name).toLowerCase())
        ) {
          addFile(`${prefix}${entry.name}`, full)
        }
      }
    }

    scanDir(videoDir)

    // Fallback: if no subtitle found in videoDir, search parent / E:\Games by video code
    if (files.length === 0) {
      const rawText = `${itemData.OriginalTitle || ''} ${itemData.Name || ''} ${path.basename(itemData.Path)}`
      const codeMatch = rawText.match(/(?:^|[^A-Za-z])([A-Za-z]{2,6})[-_]?(\d{2,6})(?:$|[^0-9])/i)
      const codeKey = codeMatch
        ? `${codeMatch[1]}-${codeMatch[2]}`.toLowerCase()
        : ''
      const compactKey = codeMatch
        ? `${codeMatch[1]}${codeMatch[2]}`.toLowerCase()
        : ''

      const searchRoots = [path.dirname(videoDir), 'E:\\Games'].filter((r) =>
        fs.existsSync(r),
      )
      const walkMatch = (dir: string, depth = 0) => {
        if (depth > 3 || files.length >= 10) return
        try {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name)
            if (entry.isDirectory()) {
              walkMatch(full, depth + 1)
            } else if (
              entry.isFile() &&
              SUB_EXTS.has(path.extname(entry.name).toLowerCase())
            ) {
              const lower = full.toLowerCase()
              if (
                (codeKey && lower.includes(codeKey)) ||
                (compactKey && lower.includes(compactKey))
              ) {
                addFile(entry.name, full)
              }
            }
          }
        } catch {
          // ignore unreadable dir
        }
      }
      if (codeKey) {
        for (const root of searchRoots) walkMatch(root)
      }
    }

    // Also collect subtitles under parent / E:\Games so user can pick any file in the modal
    const parentDir = path.dirname(videoDir)
    const parentFiles: Array<{ name: string; filePath: string }> = []
    const parentSeen = new Set<string>()
    const scanParent = (dir: string, depth = 0, prefix = '') => {
      if (!fs.existsSync(dir) || depth > 2 || parentFiles.length >= 200) return
      try {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name)
          if (entry.isDirectory()) {
            scanParent(full, depth + 1, `${prefix}${entry.name}/`)
          } else if (
            entry.isFile() &&
            SUB_EXTS.has(path.extname(entry.name).toLowerCase())
          ) {
            const norm = path.resolve(full)
            if (!parentSeen.has(norm)) {
              parentSeen.add(norm)
              parentFiles.push({ name: `${prefix}${entry.name}`, filePath: full })
            }
          }
        }
      } catch {
        // ignore
      }
    }
    if (parentDir && parentDir !== videoDir) {
      scanParent(parentDir)
    }
    if (fs.existsSync('E:\\Games') && path.resolve(parentDir) !== path.resolve('E:\\Games')) {
      scanParent('E:\\Games')
    }

    res.json({ videoDir, parentDir, files, parentFiles })
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '扫描视频目录字幕失败',
    })
  }
})

app.post('/api/jellyfin/read-subtitle', (req, res) => {
  const { filePath } = req.body || {}
  const target = String(filePath || '')
  if (!target || !SUB_EXTS.has(path.extname(target).toLowerCase())) {
    res.status(400).json({ error: '无效的字幕文件路径' })
    return
  }
  if (!fs.existsSync(target)) {
    res.status(404).json({ error: '字幕文件不存在' })
    return
  }
  const content = fs.readFileSync(target, 'utf8')
  res.json({ filename: path.basename(target), content })
})

app.post('/api/jellyfin/delete-item', async (req, res) => {
  const { serverUrl, accessToken, userId, itemId } = req.body || {}
  if (!serverUrl || !accessToken || !userId || !itemId) {
    res.status(400).json({ error: '缺少必要参数' })
    return
  }

  const base = String(serverUrl).replace(/\/+$/, '')

  try {
    let diskPath = ''
    const itemRes = await fetch(
      `${base}/Items/${itemId}?userId=${encodeURIComponent(userId)}`,
      {
        headers: buildJellyfinHeaders(accessToken),
        signal: AbortSignal.timeout(10_000),
      },
    )
    if (itemRes.ok) {
      const itemData = (await itemRes.json()) as { Path?: string }
      diskPath = itemData.Path || ''
    }

    const delRes = await fetch(`${base}/Items/${itemId}`, {
      method: 'DELETE',
      headers: buildJellyfinHeaders(accessToken),
      signal: AbortSignal.timeout(10_000),
    })

    let deletedFile = false
    let unlinkError = ''
    if (diskPath && fs.existsSync(diskPath)) {
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          fs.unlinkSync(diskPath)
          deletedFile = true
          unlinkError = ''
          break
        } catch (err) {
          unlinkError = err instanceof Error ? err.message : String(err)
          await new Promise((r) => setTimeout(r, 300))
        }
      }
    } else if (diskPath && !fs.existsSync(diskPath)) {
      deletedFile = true
    }

    if (deletedFile && !delRes.ok) {
      // File removed from disk; trigger library refresh so Jellyfin drops the missing item
      void fetch(`${base}/Library/Refresh`, {
        method: 'POST',
        headers: buildJellyfinHeaders(accessToken),
      }).catch(() => undefined)
      res.json({ ok: true, deletedFile, diskPath, refreshed: true })
      return
    }

    if (!delRes.ok && !deletedFile) {
      const detail = await delRes.text().catch(() => '')
      console.warn(
        `[delete-item] failed for ${itemId}: status=${delRes.status}, path=${diskPath}, detail=${detail}, unlinkError=${unlinkError}`,
      )
      const hint =
        delRes.status === 401 || delRes.status === 403
          ? '请在 Jellyfin 控制台 -> 用户 -> 允许删除媒体 中勾选权限，或重新登录后再试。'
          : ''
      res.status(delRes.status).json({
        error: `删除失败 (Jellyfin ${delRes.status})${hint ? `：${hint}` : ''}${detail ? ` [${detail}]` : ''}${unlinkError ? `；本地文件: ${unlinkError}` : ''}`,
      })
      return
    }

    res.json({ ok: true, deletedFile, diskPath, unlinkError })
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : '删除媒体失败',
    })
  }
})

// Production: proxy /jf -> Jellyfin & serve built dist/ SPA
const JELLYFIN_TARGET = (
  process.env.VITE_JELLYFIN_URL || 'http://192.168.1.5:8096'
).replace(/\/+$/, '')

app.use('/jf', async (req, res) => {
  try {
    const targetUrl = `${JELLYFIN_TARGET}${req.url}`
    const headers: Record<string, string> = {}
    for (const [k, v] of Object.entries(req.headers)) {
      if (
        v &&
        !['host', 'connection', 'content-length'].includes(k.toLowerCase())
      ) {
        headers[k] = Array.isArray(v) ? v.join(', ') : v
      }
    }
    const hasBody = !['GET', 'HEAD'].includes(req.method)
    const body = hasBody
      ? req.body && Object.keys(req.body).length > 0
        ? JSON.stringify(req.body)
        : undefined
      : undefined

    const upstream = await fetch(targetUrl, {
      method: req.method,
      headers,
      body,
    })
    res.status(upstream.status)
    upstream.headers.forEach((val, key) => {
      if (!['content-encoding', 'transfer-encoding'].includes(key.toLowerCase())) {
        res.setHeader(key, val)
      }
    })
    if (upstream.body) {
      const { Readable } = await import('stream')
      Readable.fromWeb(upstream.body as never).pipe(res)
    } else {
      res.end()
    }
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Jellyfin proxy error',
    })
  }
})

const DIST_DIR = path.resolve(process.cwd(), 'dist')
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR))
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/jf')) {
      next()
      return
    }
    res.sendFile(path.join(DIST_DIR, 'index.html'))
  })
}

app.listen(PORT, '0.0.0.0', () => {
  const scraper = getBrowserStatus()
  console.log(`[Fluoresce API] running at http://localhost:${PORT}`)
  console.log(
    `[Fluoresce API] scraper: ${scraper.enabled ? 'headless browser' : 'http only'}` +
      (scraper.enabled ? ` (${scraper.chromePath || 'Chrome 未找到'})` : ''),
  )
  // 恢复「扫描后自动刮削」监听
  restoreWatch(fetchImageBuffer)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.on(signal, () => {
    void closeBrowser().finally(() => process.exit(0))
  })
}
process.on('exit', () => {
  void closeBrowser()
})
