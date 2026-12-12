/**
 * MissAV 详情页解析
 *
 * 页面结构（2026-12 实测）：
 *   <h1>DLDSS-487 标题…</h1>
 *   <meta property="og:title|og:description|og:image">
 *   <div class="text-secondary"><span>女优:</span> <a>…</a></div>
 *   <div class="text-secondary"><span>类型:</span> <a>…</a>, <a>…</a></div>
 *   <div class="text-secondary"><span>发行日期:</span> <time datetime="…">…</time></div>
 *   <div class="text-secondary"><span>番号:</span> <span class="font-medium">…</span></div>
 *   <div class="text-secondary"><span>标题:</span> …</div>
 *
 * 注意：侧边栏/导航里也有 /actresses/、/genres/ 链接，直接全文正则会把
 * 「女优排行 DEC 2026」这类噪声抓进来，所以必须按字段区块解析。
 */

export interface MissavMetadata {
  code: string
  title: string
  originalTitle: string
  overview: string
  coverUrl: string
  releaseDate: string
  actors: string[]
  genres: string[]
  maker: string
  series: string
  director: string
}

function text(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim()
}

function uniq(list: string[], limit: number): string[] {
  return [...new Set(list.map((s) => s.trim()).filter(Boolean))].slice(0, limit)
}

const IGNORE_PREFIX = new Set([
  'H264', 'X264', 'H265', 'X265', 'HEVC', 'MPEG', 'MP4', 'AVC', 'AAC',
  'WEB', 'DL', 'FHD', 'UHD', 'HDR', 'VR', 'SD', 'HD',
])

/**
 * 从文件名/标题里提取标准番号。
 * 处理这些情况：
 *   aavv36.xyz@ATID566  -> ATID-566   （站点前缀 + 无横线）
 *   4k688.com@MIKR-140  -> MIKR-140
 *   ssis-741ch          -> SSIS-741
 *   IPZZ-296-C          -> IPZZ-296
 *   FC2-PPV-4953636     -> FC2-PPV-4953636
 */
export function normalizeVideoCode(input: string): string | null {
  if (!input) return null
  let text = String(input).trim().replace(/\.[a-z0-9]{2,4}$/i, '')

  // 去掉 [电影天堂www.dytt89.com] / 【某某站】 这类站点标签，避免把站名当番号
  text = text.replace(/\[[^\]]*\]/g, ' ').replace(/【[^】]*】/g, ' ')

  // 去掉 xxx.com@ / xxx.xyz@ 这类站点前缀，取最后一个 @ 之后
  const at = text.lastIndexOf('@')
  if (at >= 0) text = text.slice(at + 1)

  // 剩余文本里还带域名特征（www. / .com / .xyz）就不当番号，交给搜索
  if (/www\.|\.(com|xyz|net|org|cc|tv|me|top|vip)\b/i.test(text)) return null

  const fc2 = text.match(/FC2[-_\s]?PPV[-_\s]?(\d{5,8})/i)
  if (fc2) return `FC2-PPV-${fc2[1]}`

  // 优先匹配带分隔符的
  let m = text.match(/([A-Za-z]{2,10})[-_ ](\d{2,6})(?!\d)/)
  if (!m) {
    // 无分隔符，如 ATID566、MIKR140
    m = text.match(/([A-Za-z]{3,10})(\d{2,6})(?!\d)/)
  }
  if (!m) return null

  const prefix = m[1].toUpperCase()
  if (IGNORE_PREFIX.has(prefix)) return null
  return `${prefix}-${m[2]}`
}

/** 解析 <div class="text-secondary"> 字段块 */
function parseFields(html: string): Record<string, string[]> {
  const fields: Record<string, string[]> = {}
  const blocks = html.matchAll(/<div[^>]*class="[^"]*text-secondary[^"]*"[^>]*>([\s\S]*?)<\/div>/g)
  for (const block of blocks) {
    const inner = block[1]
    const label = inner.match(/<span>([^<:：]{1,12})[:：]<\/span>/)?.[1]?.trim()
    if (!label) continue

    const links = [...inner.matchAll(/<a[^>]*>([\s\S]*?)<\/a>/g)]
      .map((m) => text(m[1]))
      .filter(Boolean)
    if (links.length) {
      fields[label] = links
      continue
    }
    const time = inner.match(/<time[^>]*datetime="([^"]+)"/)?.[1]
    if (time) {
      fields[label] = [time]
      continue
    }
    const value = inner.match(/class="font-medium"[^>]*>([\s\S]*?)<\/span>/)?.[1]
    if (value) fields[label] = [text(value)]
  }
  return fields
}

export function parseMissavPage(html: string): MissavMetadata {
  const meta = (prop: string) =>
    text(html.match(new RegExp(`property="${prop}"\\s+content="([^"]*)"`, 'i'))?.[1] || '')

  const fields = parseFields(html)
  const code = fields['番号']?.[0] || ''
  const ogTitle = meta('og:title')
  const jaTitle = fields['标题']?.[0] || ''

  // 中文标题：og:title 去掉开头的番号
  let title = ogTitle
  if (code && title.toUpperCase().startsWith(code.toUpperCase())) {
    title = title.slice(code.length).trim()
  }
  if (!title) title = jaTitle || code

  const actors = fields['女优'] || fields['女優'] || fields['演员'] || fields['演員'] || []
  const genres = fields['类型'] || fields['類型'] || []
  const releaseDate =
    fields['发行日期']?.[0] || fields['發行日期']?.[0] || fields['发行时间']?.[0] || ''

  return {
    code: code.toUpperCase(),
    title,
    originalTitle: jaTitle,
    overview: meta('og:description'),
    coverUrl: meta('og:image'),
    releaseDate,
    actors: uniq(actors, 12),
    genres: uniq(genres, 12),
    maker: (fields['发行商'] || fields['發行商'] || fields['制作商'] || [''])[0] || '',
    series: (fields['系列'] || [''])[0] || '',
    director: (fields['导演'] || fields['導演'] || [''])[0] || '',
  }
}
