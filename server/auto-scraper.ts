/**
 * 扫描后自动刮削
 *
 * 两种触发：
 *   1. 常驻监听：轮询 Jellyfin /ScheduledTasks，检测到「扫描媒体库」由 Running 变 Idle 后自动跑
 *   2. 手动：POST /api/scrape/auto 立即跑一轮
 *
 * 待刮判定：条目名还是文件名（含 4k688.com@ 之类）或 Overview 为空。
 */
import fs from 'node:fs'
import path from 'node:path'
import { fetchPageWithBrowser, isChallengeHtml } from './browser.js'
import { normalizeVideoCode, parseMissavPage } from './missav-parse.js'
import {
  applyMetadata,
  uploadPrimaryImage,
  writeLocalAssets,
} from './library-scrape.js'

export interface AutoScrapeConfig {
  jfUrl: string
  accessToken: string
  limit?: number
}

export interface AutoScrapeEntry {
  itemId: string
  code: string
  ok: boolean
  title?: string
  error?: string
  at: string
}

export interface AutoScrapeState {
  enabled: boolean
  running: boolean
  currentCode: string | null
  total: number
  done: number
  lastRunAt: string | null
  lastTrigger: 'watch' | 'manual' | null
  lastError: string | null
  entries: AutoScrapeEntry[]
  watchingSince: string | null
}

const STATE_FILE = path.resolve(process.cwd(), '.cache', 'auto-scrape.json')

const state: AutoScrapeState = {
  enabled: false,
  running: false,
  currentCode: null,
  total: 0,
  done: 0,
  lastRunAt: null,
  lastTrigger: null,
  lastError: null,
  entries: [],
  watchingSince: null,
}

let watchTimer: ReturnType<typeof setInterval> | null = null
let watchConfig: AutoScrapeConfig | null = null
let lastScanRunning = false
let fetchCoverRef: ((url: string) => Promise<Buffer>) | null = null

export function getAutoState(): AutoScrapeState {
  return { ...state, entries: state.entries.slice(-50) }
}

function jfHeaders(token: string) {
  return {
    Authorization: `MediaBrowser Token="${token}", Client="fluoresce-auto", Device="pc", DeviceId="fluoresce-auto", Version="1.0"`,
    'X-Emby-Token': token,
  }
}

interface JfItem {
  Id: string
  Name?: string
  Path?: string
  Overview?: string
}

function extractCode(item: JfItem): string | null {
  return normalizeVideoCode(item.Path || '') || normalizeVideoCode(item.Name || '')
}

function needsScrape(item: JfItem, code: string): boolean {
  const name = (item.Name || '').trim()
  const overview = (item.Overview || '').trim()
  // 名字里还带番号（说明是文件名）或没有简介 → 认为没刮过
  if (!overview) return true
  if (name.toUpperCase().includes(code)) return true
  if (/@|\.mp4|\.mkv|\.ts/i.test(name)) return true
  return false
}

async function listMovies(cfg: AutoScrapeConfig): Promise<JfItem[]> {
  const base = cfg.jfUrl.replace(/\/+$/, '')
  const res = await fetch(
    `${base}/Items?Recursive=true&IncludeItemTypes=Movie&Fields=Path,Overview&Limit=5000`,
    { headers: jfHeaders(cfg.accessToken) },
  )
  if (!res.ok) throw new Error(`读取 Jellyfin 条目失败 ${res.status}`)
  const data = (await res.json()) as { Items?: JfItem[] }
  return data.Items || []
}

export async function runAutoScrape(
  cfg: AutoScrapeConfig,
  trigger: 'watch' | 'manual',
  fetchCover: (url: string) => Promise<Buffer>,
) {
  if (state.running) return getAutoState()
  fetchCoverRef = fetchCover
  state.running = true
  state.lastTrigger = trigger
  state.lastError = null
  state.entries = []
  state.done = 0
  state.total = 0
  state.currentCode = null
  state.lastRunAt = new Date().toISOString()

  try {
    const items = await listMovies(cfg)
    const pending = items
      .map((it) => ({ item: it, code: extractCode(it) }))
      .filter((x): x is { item: JfItem; code: string } => Boolean(x.code))
      .filter((x) => needsScrape(x.item, x.code))

    state.total = cfg.limit ? Math.min(cfg.limit, pending.length) : pending.length
    const queue = cfg.limit ? pending.slice(0, cfg.limit) : pending
    console.log(`[auto-scrape] 待处理 ${state.total} 部（触发: ${trigger}）`)

    for (const { item, code } of queue) {
      state.currentCode = code
      const entry: AutoScrapeEntry = {
        itemId: item.Id,
        code,
        ok: false,
        at: new Date().toISOString(),
      }
      try {
        const page = await fetchPageWithBrowser(`https://missav.ai/cn/${code.toLowerCase()}`, {
          timeoutMs: 60_000,
          challengeTimeoutMs: 180_000,
          waitForSelector: 'div.text-secondary',
        })
        if (isChallengeHtml(page.html, page.status)) {
          entry.error = '人机验证未通过'
          state.entries.push(entry)
          state.done += 1
          state.lastError = '人机验证未通过，已暂停本轮'
          console.warn('[auto-scrape] 验证拦截，暂停本轮')
          break
        }
        const meta = parseMissavPage(page.html)
        if (!meta.title) {
          entry.error = '解析为空'
          state.entries.push(entry)
          state.done += 1
          continue
        }
        meta.code = code

        const assets = await writeLocalAssets(item.Path || '', code, meta, fetchCover)
        await applyMetadata(cfg.jfUrl, cfg.accessToken, item.Id, meta)
        if (assets.coverPath) {
          await uploadPrimaryImage(cfg.jfUrl, cfg.accessToken, item.Id, fs.readFileSync(assets.coverPath))
        }

        entry.ok = true
        entry.title = meta.title
        state.entries.push(entry)
        state.done += 1
        console.log(`[auto-scrape] ${code} ok: ${meta.title.slice(0, 30)}`)
      } catch (err) {
        entry.error = (err as Error).message
        state.entries.push(entry)
        state.done += 1
        console.warn(`[auto-scrape] ${code} 失败: ${entry.error}`)
      }
    }
  } catch (err) {
    state.lastError = (err as Error).message
    console.error('[auto-scrape] 整轮失败:', state.lastError)
  } finally {
    state.running = false
    state.currentCode = null
    saveState()
  }
  return getAutoState()
}

async function isLibraryScanRunning(cfg: AutoScrapeConfig): Promise<boolean> {
  const base = cfg.jfUrl.replace(/\/+$/, '')
  const res = await fetch(`${base}/ScheduledTasks`, { headers: jfHeaders(cfg.accessToken) })
  if (!res.ok) return false
  const tasks = (await res.json()) as Array<{ Key?: string; State?: string }>
  const scan = tasks.find((t) => t.Key === 'RefreshLibrary')
  return scan?.State === 'Running'
}

/** 开启常驻监听 */
export function startWatch(cfg: AutoScrapeConfig) {
  stopWatch()
  watchConfig = cfg
  state.enabled = true
  state.watchingSince = new Date().toISOString()
  lastScanRunning = false

  watchTimer = setInterval(async () => {
    if (!watchConfig || state.running) return
    try {
      const running = await isLibraryScanRunning(watchConfig)
      if (lastScanRunning && !running) {
        console.log('[auto-scrape] 检测到媒体库扫描完成，开始自动刮削')
        if (fetchCoverRef) await runAutoScrape(watchConfig, 'watch', fetchCoverRef)
      }
      lastScanRunning = running
    } catch {
      /* 忽略单次轮询失败 */
    }
  }, 20_000)

  saveState()
  return getAutoState()
}

export function stopWatch() {
  if (watchTimer) clearInterval(watchTimer)
  watchTimer = null
  watchConfig = null
  state.enabled = false
  state.watchingSince = null
  saveState()
  return getAutoState()
}

function saveState() {
  try {
    fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true })
    const persist = {
      enabled: state.enabled,
      jfUrl: watchConfig?.jfUrl || null,
      accessToken: watchConfig?.accessToken || null,
      limit: watchConfig?.limit || null,
      watchingSince: state.watchingSince,
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(persist, null, 2), 'utf-8')
  } catch {
    /* 忽略 */
  }
}

/** 服务启动时恢复监听（如果有配置） */
export function restoreWatch(fetchCover: (url: string) => Promise<Buffer>) {
  fetchCoverRef = fetchCover
  try {
    if (!fs.existsSync(STATE_FILE)) return
    const saved = JSON.parse(fs.readFileSync(STATE_FILE, 'utf-8')) as {
      enabled?: boolean
      jfUrl?: string
      accessToken?: string
      limit?: number | null
    }
    if (saved.enabled && saved.jfUrl && saved.accessToken) {
      fetchCoverRef = fetchCover
      startWatch({
        jfUrl: saved.jfUrl,
        accessToken: saved.accessToken,
        limit: saved.limit || undefined,
      })
      console.log('[auto-scrape] 已恢复扫描后自动刮削监听')
    }
  } catch {
    /* 忽略 */
  }
}
