import { parseNumber } from './format.ts'

const GO_HOST = 'nfeweb.sefaz.go.gov.br'

export const NFCE_INVALID_MESSAGE = 'Esse texto não é uma nota de Goiás.'
export const NFCE_UNREADABLE_MESSAGE = 'Não foi possível ler a nota.'
export const NFCE_DUPLICATE_MESSAGE = 'Esta nota já está nas suas compras'

export function isOfficialDanfeUrl(value: string): boolean {
  try {
    return new URL(value).hostname === GO_HOST
  } catch {
    return false
  }
}

export interface NfceItem {
  name: string
  quantity: number
  unit: string
  unitPrice: number
  total: number
}

export interface NfceReceipt {
  supermarket: string
  date: string
  discount: number
  items: NfceItem[]
}

export function extractAccessKey(input: string): string | null {
  const raw = input.trim()
  if (!raw) return null
  if (/^https?:\/\//i.test(raw)) {
    try {
      const url = new URL(raw)
      if (url.hostname !== GO_HOST) return null
      return validKey(url.searchParams.get('chNFe') ?? url.searchParams.get('p'))
    } catch {
      return null
    }
  }
  return validKey(raw)
}

export function danfeUrls(key: string): { shell: string; render: string } | null {
  const accessKey = validKey(key)
  if (!accessKey) return null
  const shell = new URL('https://nfeweb.sefaz.go.gov.br/nfeweb/sites/nfce/danfeNFCe')
  shell.searchParams.set('p', `${accessKey}|3|1`)
  return {
    shell: shell.toString(),
    render: `https://nfeweb.sefaz.go.gov.br/nfeweb/sites/nfce/render/danfeNFCe?chNFe=${accessKey}`,
  }
}

export function parseDanfe(html: string): NfceReceipt | null {
  const source = normalizeDanfeHtml(html)
  const tableStart = source.search(/<table\b[^>]*\bid=["']tabResult["'][^>]*>/i)
  const tableEnd = tableStart >= 0 ? source.indexOf('</table>', tableStart) : -1
  if (tableStart < 0 || tableEnd < 0) return null
  const table = source.slice(tableStart, tableEnd)
  const items = table
    .split(/<tr\b/i)
    .slice(1)
    .map(parseRow)
    .filter((item): item is NfceItem => item !== null)
  const supermarket = matchText(source, /<div class="txtTopo"[^>]*>([^<]*)<\/div>/i)
  const issued = source.match(/Emissão:\s*<\/strong>\s*(\d{2})\/(\d{2})\/(\d{4})/i)
  if (!supermarket || items.length === 0 || !issued) return null
  const date = `${issued[3]}-${issued[2]}-${issued[1]}`
  if (!isISODate(date)) return null
  const discountText = source.match(/Descontos R\$:\s*<\/label>\s*<span class="totalNumb">([^<]*)<\/span>/i)?.[1]
  const discount = discountText ? parseNumber(discountText) : 0
  return {
    supermarket,
    date,
    discount: Number.isFinite(discount) && discount > 0 ? discount : 0,
    items,
  }
}

function parseRow(row: string): NfceItem | null {
  const name = field(row, 'txtTit')
  const quantity = field(row, 'Rqtd')
  const unit = field(row, 'RUN')
  const unitPrice = field(row, 'RvlUnit')
  const total = field(row, 'valor')
  if (!name || !quantity || !unit || !unitPrice || !total) return null
  const parsedQuantity = parseNumber(quantity)
  const parsedPrice = parseNumber(unitPrice)
  const parsedTotal = parseNumber(total)
  const unitName = unit.match(/^[A-Za-z]+/)?.[0]?.toUpperCase()
  if (!unitName || !Number.isFinite(parsedQuantity) || parsedQuantity <= 0) return null
  if (!Number.isFinite(parsedPrice) || parsedPrice < 0 || !Number.isFinite(parsedTotal) || parsedTotal < 0) return null
  return { name, quantity: parsedQuantity, unit: unitName, unitPrice: parsedPrice, total: parsedTotal }
}

function field(row: string, className: string): string | null {
  const match = row.match(new RegExp(`<span class="${className}">([\\s\\S]*?)<\\/span>`, 'i'))
  if (!match) return null
  const withoutLabel = match[1].replace(/<strong>[\s\S]*?<\/strong>/gi, ' ')
  const text = decode(withoutLabel.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim()
  return text || null
}

function matchText(html: string, pattern: RegExp): string | null {
  const text = html.match(pattern)?.[1]
  if (!text) return null
  const cleaned = decode(text).replace(/\s+/g, ' ').trim()
  return cleaned || null
}

function normalizeDanfeHtml(html: string): string {
  const readable = /<table\b[^>]*\bid=["']tabResult["']/i.test(html) ? html : unescapeJs(html)
  return decode(readable)
}

function unescapeJs(value: string): string {
  return value
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, '\t')
    .replace(/\\"/g, '"')
    .replace(/\\\//g, '/')
    .replace(/\\\\/g, '\\')
}

const ENTITIES: Record<string, string> = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  atilde: 'ã',
  Atilde: 'Ã',
  aacute: 'á',
  Aacute: 'Á',
  acirc: 'â',
  agrave: 'à',
  ccedil: 'ç',
  Ccedil: 'Ç',
  eacute: 'é',
  Eacute: 'É',
  ecirc: 'ê',
  iacute: 'í',
  oacute: 'ó',
  ocirc: 'ô',
  Ocirc: 'Ô',
  uacute: 'ú',
}

function decode(value: string): string {
  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (all, entity: string) => {
    if (entity.startsWith('#')) {
      const code = entity[1] === 'x' || entity[1] === 'X' ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10)
      return Number.isFinite(code) ? String.fromCodePoint(code) : all
    }
    return ENTITIES[entity] ?? ENTITIES[entity.toLowerCase()] ?? all
  })
}

function validKey(value: string | null): string | null {
  if (!value) return null
  const digits = value.split('|')[0].replace(/\D/g, '')
  return /^52\d{42}$/.test(digits) ? digits : null
}

function isISODate(value: string): boolean {
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(year, month - 1, day)
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day
}
