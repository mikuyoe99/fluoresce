/**
 * 从文件名/标题里提取标准番号（前端副本，逻辑与 server/missav-parse.ts 保持一致）
 *
 *   aavv36.xyz@ATID566  -> ATID-566
 *   4k688.com@MIKR-140  -> MIKR-140
 *   ssis-741ch          -> SSIS-741
 *   IPZZ-296-C          -> IPZZ-296
 *   FC2-PPV-4953636     -> FC2-PPV-4953636
 */
const IGNORE_PREFIX = new Set([
  'H264', 'X264', 'H265', 'X265', 'HEVC', 'MPEG', 'MP4', 'AVC', 'AAC',
  'WEB', 'DL', 'FHD', 'UHD', 'HDR', 'VR', 'SD', 'HD',
])

export function normalizeVideoCode(input: string): string | null {
  if (!input) return null
  let text = String(input).trim().replace(/\.[a-z0-9]{2,4}$/i, '')

  // 去掉 [电影天堂www.dytt89.com] / 【某某站】 这类站点标签
  text = text.replace(/\[[^\]]*\]/g, ' ').replace(/【[^】]*】/g, ' ')

  const at = text.lastIndexOf('@')
  if (at >= 0) text = text.slice(at + 1)

  if (/www\.|\.(com|xyz|net|org|cc|tv|me|top|vip)\b/i.test(text)) return null

  const fc2 = text.match(/FC2[-_\s]?PPV[-_\s]?(\d{5,8})/i)
  if (fc2) return `FC2-PPV-${fc2[1]}`

  let m = text.match(/([A-Za-z]{2,10})[-_ ](\d{2,6})(?!\d)/)
  if (!m) {
    m = text.match(/([A-Za-z]{3,10})(\d{2,6})(?!\d)/)
  }
  if (!m) return null

  const prefix = m[1].toUpperCase()
  if (IGNORE_PREFIX.has(prefix)) return null
  return `${prefix}-${m[2]}`
}
