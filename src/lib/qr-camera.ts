const MAX_SIDE = 800

interface DetectedBarcode {
  rawValue: string
}

interface BarcodeDetectorInstance {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance
  getSupportedFormats(): Promise<string[]>
}

export type QrReader = (video: HTMLVideoElement) => Promise<string | null>

type FocusMode = 'single-shot' | 'continuous'

export function focusModesToApply(supported: readonly string[] | undefined): FocusMode[] {
  const modes = supported ?? []
  const steps: FocusMode[] = []
  if (modes.includes('single-shot')) steps.push('single-shot')
  if (modes.includes('continuous')) steps.push('continuous')
  return steps
}

export async function enableContinuousFocus(track: MediaStreamTrack): Promise<void> {
  let supported: string[] | undefined
  try {
    supported = (track.getCapabilities() as { focusMode?: string[] }).focusMode
  } catch {
    return
  }
  for (const focusMode of focusModesToApply(supported)) {
    try {
      await track.applyConstraints({ advanced: [{ focusMode } as MediaTrackConstraintSet] })
    } catch {
      // O aparelho recusou este modo. O próximo, se existir, ainda pode valer.
    }
  }
}

export function cameraErrorMessage(error: unknown): string {
  const name = errorName(error)
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return 'Permita a câmera para ler o QR Code da nota.'
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || name === 'OverconstrainedError') {
    return 'Não encontrei uma câmera neste aparelho. Cole o link da nota.'
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return 'A câmera está em uso por outro aplicativo.'
  }
  if (name === 'SecurityError') return 'A câmera só abre em uma conexão segura.'
  return 'Não foi possível abrir a câmera. Cole o link da nota.'
}

export async function createQrReader(): Promise<QrReader> {
  const native = await nativeReader()
  if (native) return native
  const { default: jsQR } = await import('jsqr')
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d', { willReadFrequently: true })
  return async (video) => {
    if (!context || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || !video.videoWidth) return null
    const scale = Math.min(1, MAX_SIDE / Math.max(video.videoWidth, video.videoHeight))
    const width = Math.max(1, Math.round(video.videoWidth * scale))
    const height = Math.max(1, Math.round(video.videoHeight * scale))
    canvas.width = width
    canvas.height = height
    context.drawImage(video, 0, 0, width, height)
    const image = context.getImageData(0, 0, width, height)
    return jsQR(image.data, width, height, { inversionAttempts: 'dontInvert' })?.data ?? null
  }
}

async function nativeReader(): Promise<QrReader | null> {
  const Detector = (globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector
  if (!Detector) return null
  try {
    const formats = await Detector.getSupportedFormats()
    if (!formats.includes('qr_code')) return null
    const detector = new Detector({ formats: ['qr_code'] })
    return async (video) => {
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return null
      const codes = await detector.detect(video)
      return codes.find((code) => code.rawValue)?.rawValue ?? null
    }
  } catch {
    return null
  }
}

function errorName(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'name' in error && typeof error.name === 'string') return error.name
  return ''
}
