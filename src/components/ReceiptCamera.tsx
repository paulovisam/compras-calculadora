import { useEffect, useRef, useState } from 'react'
import { focusAtPoint, framePoint } from '../lib/camera-focus'
import { cameraErrorMessage, createQrReader, enableContinuousFocus, openRearCamera } from '../lib/qr-camera'
import { Button } from './ui'

interface Props {
  onCode: (value: string) => void
  onError: (message: string) => void
  onType: () => void
}

export function ReceiptCamera({ onCode, onError, onType }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const trackRef = useRef<MediaStreamTrack | null>(null)
  const onCodeRef = useRef(onCode)
  const onErrorRef = useRef(onError)
  const [ring, setRing] = useState<{ x: number; y: number } | null>(null)
  onCodeRef.current = onCode
  onErrorRef.current = onError

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    let stopped = false
    let stream: MediaStream | null = null
    const stopTracks = () => stream?.getTracks().forEach((track) => track.stop())

    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        onErrorRef.current('A câmera só abre em uma conexão segura.')
        return
      }
      try {
        stream = await openRearCamera()
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        const [track] = stream.getVideoTracks()
        trackRef.current = track ?? null
        if (track) await enableContinuousFocus(track)
        video.muted = true
        video.srcObject = stream
        await video.play()
        const read = await createQrReader()
        while (!stopped) {
          const text = await read(video)
          if (stopped) return
          if (text) {
            onCodeRef.current(text)
            return
          }
          await delay(250)
        }
      } catch (error) {
        if (!stopped) onErrorRef.current(cameraErrorMessage(error))
      }
    })()

    return () => {
      stopped = true
      trackRef.current = null
      stopTracks()
    }
  }, [])

  const focusHere = (event: React.PointerEvent<HTMLVideoElement>) => {
    const video = event.currentTarget
    const rect = video.getBoundingClientRect()
    const offsetX = event.clientX - rect.left
    const offsetY = event.clientY - rect.top
    setRing({ x: offsetX, y: offsetY })
    const track = trackRef.current
    if (!track) return
    const point = framePoint(video.videoWidth, video.videoHeight, rect.width, rect.height, offsetX, offsetY) ?? {
      x: 0.5,
      y: 0.5,
    }
    void focusAtPoint(track, point)
  }

  return (
    <div className="space-y-4">
      <div className="relative">
        <video
          ref={videoRef}
          className="aspect-square w-full touch-none rounded-2xl bg-slate-900 object-cover"
          autoPlay
          muted
          playsInline
          aria-label="Câmera para ler o QR Code. Toque para focar."
          onPointerDown={focusHere}
        />
        {ring && (
          <span
            className="pointer-events-none absolute size-14 -translate-x-1/2 -translate-y-1/2 rounded-md border-2 border-white"
            style={{ left: ring.x, top: ring.y }}
          />
        )}
      </div>
      <p className="text-center text-sm text-slate-600">Toque no QR Code da nota para focar.</p>
      <Button variant="secondary" className="w-full" onClick={onType}>
        Digitar a chave
      </Button>
    </div>
  )
}

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}
