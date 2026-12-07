import { useEffect, useRef } from 'react'
import { cameraErrorMessage, createQrReader, enableContinuousFocus } from '../lib/qr-camera'
import { Button } from './ui'

interface Props {
  onCode: (value: string) => void
  onError: (message: string) => void
  onType: () => void
}

export function ReceiptCamera({ onCode, onError, onType }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const onCodeRef = useRef(onCode)
  const onErrorRef = useRef(onError)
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
        stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' } },
        })
        if (stopped) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        const [track] = stream.getVideoTracks()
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
      stopTracks()
    }
  }, [])

  return (
    <div className="space-y-4">
      <video
        ref={videoRef}
        className="aspect-square w-full rounded-2xl bg-slate-900 object-cover"
        autoPlay
        muted
        playsInline
        aria-label="Câmera para ler o QR Code"
      />
      <p className="text-center text-sm text-slate-600">Aponte a câmera para o QR Code da nota.</p>
      <Button variant="secondary" className="w-full" onClick={onType}>
        Digitar a chave
      </Button>
    </div>
  )
}

function delay(ms: number) {
  return new Promise((resolve) => window.setTimeout(resolve, ms))
}
