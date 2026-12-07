import type { Plugin } from 'vite'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { readNfceRequest } from './src/lib/nfce-read.ts'

interface DevRequest {
  url?: string
  method?: string
  on(event: 'data', listener: (chunk: Uint8Array | string) => void): void
  on(event: 'end' | 'error', listener: () => void): void
}

interface DevResponse {
  statusCode: number
  setHeader(name: string, value: string): void
  end(body: string): void
}

function nfceDevApi(): Plugin {
  return {
    name: 'nfce-dev-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const request = req as unknown as DevRequest
        const response = res as unknown as DevResponse
        const path = request.url?.split('?')[0]
        if (path !== '/api/nfce') {
          next()
          return
        }
        void readAndReply(request, response)
      })
    },
  }
}

async function readAndReply(req: DevRequest, res: DevResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, { error: 'Método não permitido.' })
    return
  }
  const result = await readNfceRequest(await readRequestBody(req))
  sendJson(res, result.status, result.body)
}

function sendJson(res: DevResponse, status: number, body: unknown) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

function readRequestBody(req: DevRequest): Promise<unknown> {
  return new Promise((resolve) => {
    const chunks: Uint8Array[] = []
    req.on('data', (chunk) => {
      chunks.push(typeof chunk === 'string' ? new TextEncoder().encode(chunk) : chunk)
    })
    req.on('end', () => {
      const size = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0)
      const bytes = new Uint8Array(size)
      let offset = 0
      for (const chunk of chunks) {
        bytes.set(chunk, offset)
        offset += chunk.byteLength
      }
      const text = new TextDecoder().decode(bytes)
      if (!text) {
        resolve(null)
        return
      }
      try {
        resolve(JSON.parse(text))
      } catch {
        resolve(null)
      }
    })
    req.on('error', () => resolve(null))
  })
}

export default defineConfig({
  plugins: [nfceDevApi(), react(), tailwindcss()],
})
