import { useMemo, useState, type FormEvent } from 'react'
import { formatDate, formatMoney, formatQty } from '../lib/format'
import {
  extractAccessKey,
  NFCE_DUPLICATE_MESSAGE,
  NFCE_INVALID_MESSAGE,
  NFCE_UNREADABLE_MESSAGE,
} from '../lib/nfce'
import { useStore } from '../store'
import { ReceiptCamera } from './ReceiptCamera'
import { Modal } from './Modal'
import { Button, Field } from './ui'

interface ReceiptPreview {
  supermarket: string
  date: string
  accessKey: string
  discount: number
  items: { name: string; quantity: number; unit: string; unitPrice: number }[]
}

interface Props {
  open: boolean
  onClose: () => void
  onSaved: () => void
}

export function ImportReceiptDialog({ open, onClose, onSaved }: Props) {
  const sessions = useStore((s) => s.sessions)
  const importReceipt = useStore((s) => s.importReceipt)
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [preview, setPreview] = useState<ReceiptPreview | null>(null)
  const [market, setMarket] = useState('')
  const [marketError, setMarketError] = useState('')
  const [camera, setCamera] = useState(true)
  const [seenOpen, setSeenOpen] = useState(open)

  const markets = useMemo(() => [...new Set(sessions.map((session) => session.supermarket))].sort(), [sessions])

  if (open !== seenOpen) {
    setSeenOpen(open)
    if (open) {
      setText('')
      setError('')
      setLoading(false)
      setPreview(null)
      setMarket('')
      setMarketError('')
      setCamera(true)
    }
  }

  const readKey = async (raw: string) => {
    setText(raw)
    const key = extractAccessKey(raw)
    if (!key) {
      setPreview(null)
      setError(NFCE_INVALID_MESSAGE)
      return
    }
    if (sessions.some((session) => session.accessKey === key)) {
      setPreview(null)
      setError(NFCE_DUPLICATE_MESSAGE)
      return
    }
    setLoading(true)
    setError('')
    try {
      const response = await fetch('/api/nfce', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key }),
      })
      const data: unknown = await response.json().catch(() => null)
      if (!response.ok || !isPreview(data)) {
        setPreview(null)
        setError(errorMessage(data))
        return
      }
      setPreview(data)
      setMarket(data.supermarket)
      setMarketError('')
    } catch {
      setPreview(null)
      setError(NFCE_UNREADABLE_MESSAGE)
    } finally {
      setLoading(false)
    }
  }

  const read = (event: FormEvent) => {
    event.preventDefault()
    void readKey(text)
  }

  const save = (event: FormEvent) => {
    event.preventDefault()
    if (!preview) return
    if (!market.trim()) {
      setMarketError('Informe o nome do supermercado')
      return
    }
    const outcome = importReceipt({
      supermarket: market,
      date: preview.date,
      accessKey: preview.accessKey,
      items: preview.items.map((item) => ({ name: item.name, price: item.unitPrice, quantity: item.quantity })),
    })
    if (outcome === 'duplicate') {
      setPreview(null)
      setError(NFCE_DUPLICATE_MESSAGE)
      return
    }
    onClose()
    onSaved()
  }

  return (
    <Modal open={open} onClose={onClose} title="Escanear nota fiscal">
      {preview ? (
        <form onSubmit={save} noValidate className="space-y-4">
          <Field
            id="receipt-market"
            label="Supermercado"
            autoComplete="off"
            list="receipt-market-list"
            value={market}
            error={marketError}
            onChange={(event) => setMarket(event.target.value)}
            onFocus={(event) => event.target.select()}
          />
          <datalist id="receipt-market-list">
            {markets.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          <p className="text-sm text-slate-600">Data da nota: {formatDate(preview.date)}</p>
          <ul className="max-h-64 space-y-2 overflow-y-auto text-sm">
            {preview.items.map((item, index) => (
              <li key={`${item.name}-${index}`} className="flex items-start justify-between gap-3">
                <span className="text-slate-800">{item.name}</span>
                <span className="tabular shrink-0 text-slate-600">
                  {formatQty(item.quantity)} {item.unit} × {formatMoney(item.unitPrice)}
                </span>
              </li>
            ))}
          </ul>
          {preview.discount > 0 && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Desconto da nota {formatMoney(preview.discount)}. Esse valor não entra na compra.
            </p>
          )}
          {error && (
            <p className="text-sm text-red-700" role="alert">
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3">
            <Button
              variant="secondary"
              onClick={() => {
                setPreview(null)
                setError('')
                setCamera(true)
              }}
            >
              Voltar
            </Button>
            <Button type="submit">Salvar compra</Button>
          </div>
        </form>
      ) : camera ? (
        <ReceiptCamera
          onCode={(value) => {
            setCamera(false)
            void readKey(value)
          }}
          onError={(message) => {
            setCamera(false)
            setError(message)
          }}
          onType={() => {
            setError('')
            setCamera(false)
          }}
        />
      ) : (
        <form onSubmit={read} noValidate className="space-y-4">
          <Field
            id="receipt-key"
            label="Chave ou número da nota"
            placeholder="Chave, número ou link"
            autoFocus
            value={text}
            error={error}
            onChange={(event) => setText(event.target.value)}
          />
          <Button
            variant="secondary"
            className="w-full"
            onClick={() => {
              setError('')
              setCamera(true)
            }}
            disabled={loading}
          >
            Usar a câmera
          </Button>
          <div className="grid grid-cols-2 gap-3">
            <Button variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? 'Lendo nota…' : 'Ler nota'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}

function isPreview(value: unknown): value is ReceiptPreview {
  if (!isRecord(value) || !Array.isArray(value.items) || value.items.length === 0) return false
  const { supermarket, date, accessKey, discount } = value
  if (typeof supermarket !== 'string' || typeof date !== 'string' || typeof accessKey !== 'string') return false
  if (typeof discount !== 'number' || !Number.isFinite(discount)) return false
  return value.items.every(
    (item) =>
      isRecord(item) &&
      typeof item.name === 'string' &&
      typeof item.quantity === 'number' &&
      typeof item.unit === 'string' &&
      typeof item.unitPrice === 'number',
  )
}

function errorMessage(value: unknown): string {
  if (isRecord(value) && typeof value.error === 'string' && value.error.trim()) return value.error
  return NFCE_UNREADABLE_MESSAGE
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}
