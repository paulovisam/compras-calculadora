declare module 'node:https' {
  export interface IncomingMessage {
    statusCode?: number
    headers: Record<string, string | string[] | undefined>
    on(event: 'data', listener: (chunk: Uint8Array) => void): void
    on(event: 'end' | 'error', listener: () => void): void
    resume(): void
    destroy(): void
  }

  export interface ClientRequest {
    destroy(): void
    setTimeout(ms: number, callback: () => void): void
    on(event: 'error', listener: () => void): void
  }

  export function get(
    url: string,
    options: { headers?: Record<string, string> },
    callback: (response: IncomingMessage) => void,
  ): ClientRequest
}
