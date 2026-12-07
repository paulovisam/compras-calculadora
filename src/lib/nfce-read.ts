import { get as httpsGet, type ClientRequest, type IncomingMessage } from 'node:https'
import {
  danfeUrls,
  extractAccessKey,
  isOfficialDanfeUrl,
  NFCE_INVALID_MESSAGE,
  NFCE_UNREADABLE_MESSAGE,
  parseDanfe,
} from './nfce.ts'

const BODY_LIMIT = 1_000_000
const TIMEOUT_MS = 12_000
const USER_AGENT =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

export interface NfceReadItem {
  name: string
  quantity: number
  unit: string
  unitPrice: number
}

export interface NfceRead {
  supermarket: string
  date: string
  accessKey: string
  discount: number
  items: NfceReadItem[]
}

export async function fetchDanfe(accessKey: string): Promise<NfceRead | null> {
  const urls = danfeUrls(accessKey)
  if (!urls) return null
  const shell = await getText(urls.shell)
  if (!shell) return null
  const parsed = parseDanfe(shell.text) ?? parseDanfe((await getText(urls.render, shell.cookie))?.text ?? '')
  if (!parsed) return null
  return {
    supermarket: parsed.supermarket,
    date: parsed.date,
    accessKey,
    discount: parsed.discount,
    items: parsed.items.map(({ name, quantity, unit, unitPrice }) => ({ name, quantity, unit, unitPrice })),
  }
}

export async function readNfceRequest(body: unknown): Promise<{ status: number; body: NfceRead | { error: string } }> {
  const payload = typeof body === 'string' ? parseJson(body) : body
  const key = isRecord(payload) && typeof payload.key === 'string' ? extractAccessKey(payload.key) : null
  if (!key) return { status: 400, body: { error: NFCE_INVALID_MESSAGE } }
  const receipt = await fetchDanfe(key)
  if (!receipt) return { status: 422, body: { error: NFCE_UNREADABLE_MESSAGE } }
  return { status: 200, body: receipt }
}

function getText(url: string, cookie = '', hops = 0): Promise<{ text: string; cookie: string } | null> {
  if (!isOfficialDanfeUrl(url) || hops > 2) return Promise.resolve(null)
  return new Promise((resolve) => {
    let request: ClientRequest
    try {
      // O fetch do Node recebe 403 do firewall da SEFAZ. O cliente https nativo passa.
      request = httpsGet(
        url,
        {
          headers: {
            Accept: 'text/html',
            'Accept-Language': 'pt-BR,pt;q=0.9',
            'Accept-Encoding': 'identity',
            'User-Agent': USER_AGENT,
            ...(cookie ? { Cookie: cookie } : {}),
          },
        },
        (response) => {
          const nextCookie = joinCookies(cookie, response)
          const status = response.statusCode ?? 0
          if (status >= 300 && status < 400) {
            response.resume()
            const location = headerValue(response, 'location')
            if (!location) {
              resolve(null)
              return
            }
            const next = new URL(location, url)
            if (!isOfficialDanfeUrl(next.toString())) {
              resolve(null)
              return
            }
            resolve(getText(next.toString(), nextCookie, hops + 1))
            return
          }
          readLimited(response).then(
            (text) => resolve(status === 200 && text != null ? { text, cookie: nextCookie } : null),
            () => resolve(null),
          )
        },
      )
    } catch {
      resolve(null)
      return
    }
    request.setTimeout(TIMEOUT_MS, () => request.destroy())
    request.on('error', () => resolve(null))
  })
}

function joinCookies(current: string, response: IncomingMessage): string {
  const raw = response.headers['set-cookie']
  const fresh = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((entry) => entry.split(';')[0]?.trim() ?? '').filter(Boolean)
  const names = new Set(fresh.map((entry) => entry.split('=')[0]))
  const kept = current.split(';').map((entry) => entry.trim()).filter((entry) => entry && !names.has(entry.split('=')[0]))
  return [...kept, ...fresh].join('; ')
}

function headerValue(response: IncomingMessage, name: string): string {
  const value = response.headers[name]
  return Array.isArray(value) ? (value[0] ?? '') : (value ?? '')
}

function readLimited(response: IncomingMessage): Promise<string | null> {
  const declared = Number(headerValue(response, 'content-length'))
  if (Number.isFinite(declared) && declared > BODY_LIMIT) {
    response.resume()
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    const chunks: Uint8Array[] = []
    let size = 0
    response.on('data', (chunk) => {
      size += chunk.byteLength
      if (size > BODY_LIMIT) {
        response.destroy()
        resolve(null)
        return
      }
      chunks.push(chunk)
    })
    response.on('end', () => resolve(decodeBytes(chunks, size, headerValue(response, 'content-type'))))
    response.on('error', () => resolve(null))
  })
}

function decodeBytes(chunks: Uint8Array[], size: number, contentType: string): string {
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  const charset = contentType.match(/charset=([^;]+)/i)?.[1]?.trim().toLowerCase()
  const label = charset === 'iso-8859-1' || charset === 'latin1' || charset === 'iso8859-1' ? 'iso-8859-1' : 'utf-8'
  return new TextDecoder(label).decode(bytes)
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
