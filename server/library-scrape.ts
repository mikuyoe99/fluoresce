/**
 * 把刮削结果落到媒体库（服务端复用）
 *
 * 职责：
 *   1. 按 Jellyfin 条目路径写本地 NFO / poster.jpg
 *   2. 通过 Jellyfin API 写入元数据
 *   3. 上传封面（该接口要求 base64 正文 + image/* Content-Type）
 */
import fs from 'node:fs'
import path from 'node:path'
import type { MissavMetadata } from './missav-parse.js'

export interface LibraryItemInfo {
  id: string
  name: string
  path: string
}

/** 把前端/接口传来的松散元数据补成完整结构 */
export function coerceMetadata(input: Record<string, unknown>, code: string): MissavMetadata {
  const arr = (v: unknown) => (Array.isArray(v) ? v.map(String) : [])
  return {
    code: String(code || input?.code || '').toUpperCase(),
    title: String(input?.title || ''),
    originalTitle: String(input?.originalTitle || ''),
    overview: String(input?.overview || ''),
    coverUrl: String(input?.coverUrl || ''),
    releaseDate: String(input?.releaseDate || ''),
    actors: arr(input?.actors),
    genres: arr(input?.genres),
    maker: String(input?.maker || ''),
    series: String(input?.series || ''),
    director: String(input?.director || ''),
  }
}

export function jfAuthHeaders(accessToken: string, extra?: Record<string, string>) {
  return {
    Authorization: `MediaBrowser Token="${accessToken}", Client="fluoresce", Device="pc", DeviceId="fluoresce", Version="1.0"`,
    'X-Emby-Token': accessToken,
    ...extra,
  }
}

function xml(s: string) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export function buildNfo(code: string, m: MissavMetadata) {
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

export interface LocalAssetResult {
  nfoPath: string | null
  coverPath: string | null
  coverBytes: number
}

/** 在视频旁边写 NFO 和封面文件（不依赖 Jellyfin API） */
export async function writeLocalAssets(
  itemPath: string,
  code: string,
  meta: MissavMetadata,
  fetchCover: (url: string) => Promise<Buffer>,
): Promise<LocalAssetResult> {
  const result: LocalAssetResult = { nfoPath: null, coverPath: null, coverBytes: 0 }
  if (!itemPath || !fs.existsSync(itemPath)) return result

  const dir = path.dirname(itemPath)
  const base = path.basename(itemPath, path.extname(itemPath))
  const folderIsItem = path.basename(dir).toUpperCase().includes(code.toUpperCase())

  try {
    const nfoPath = folderIsItem ? path.join(dir, 'movie.nfo') : path.join(dir, `${base}.nfo`)
    fs.writeFileSync(nfoPath, buildNfo(code, meta), 'utf-8')
    result.nfoPath = nfoPath
  } catch (err) {
    console.error('[library] 写 NFO 失败:', (err as Error).message)
  }

  if (meta.coverUrl) {
    try {
      const buf = await fetchCover(meta.coverUrl)
      const coverPath = folderIsItem
        ? path.join(dir, 'poster.jpg')
        : path.join(dir, `${base}-poster.jpg`)
      fs.writeFileSync(coverPath, buf)
      result.coverPath = coverPath
      result.coverBytes = buf.length
    } catch (err) {
      console.error('[library] 存封面失败:', (err as Error).message)
    }
  }
  return result
}

/** 通过 Jellyfin API 写入元数据 */
export async function applyMetadata(
  baseUrl: string,
  accessToken: string,
  itemId: string,
  meta: MissavMetadata,
) {
  const base = baseUrl.replace(/\/+$/, '')
  const body = {
    Name: meta.title || meta.code,
    OriginalTitle: meta.originalTitle || meta.code,
    Overview: meta.overview || '',
    Genres: meta.genres,
    Tags: meta.series ? [meta.series] : [],
    Studios: meta.maker ? [{ Name: meta.maker }] : [],
    PremiereDate: meta.releaseDate || undefined,
    ProductionYear: meta.releaseDate ? Number(meta.releaseDate.slice(0, 4)) : undefined,
    People: meta.actors.map((name, idx) => ({ Name: name, Type: 'Actor', Role: '', SortOrder: idx })),
  }
  const res = await fetch(`${base}/Items/${itemId}`, {
    method: 'POST',
    headers: jfAuthHeaders(accessToken, { 'Content-Type': 'application/json' }),
    body: JSON.stringify(body),
  })
  if (!res.ok) throw new Error(`写入元数据失败 ${res.status}`)
}

/**
 * 上传主图。
 * Jellyfin 这个接口要求「base64 正文 + image/* Content-Type」，
 * 直接发二进制会 500。
 */
export async function uploadPrimaryImage(
  baseUrl: string,
  accessToken: string,
  itemId: string,
  image: Buffer,
) {
  const base = baseUrl.replace(/\/+$/, '')
  const res = await fetch(`${base}/Items/${itemId}/Images/Primary`, {
    method: 'POST',
    headers: jfAuthHeaders(accessToken, { 'Content-Type': 'image/jpeg' }),
    body: image.toString('base64'),
  })
  if (!res.ok) throw new Error(`上传封面失败 ${res.status}`)
}
