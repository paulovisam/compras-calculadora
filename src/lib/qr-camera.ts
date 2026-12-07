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

interface ZoomRange {
  min: number
  max: number
  step?: number
}

interface CameraOption {
  deviceId: string
  label: string
}

const ULTRAWIDE = /ultra|wide\s*angle|wideangle/i
const TELEPHOTO = /tele/i
const REAR = /back|rear|environment|traseir/i

/** Zoom da lente principal quando o intervalo começa na ultrawide. */
export function mainLensZoom(zoom: ZoomRange | undefined): number | null {
  if (!zoom || zoom.min <= 0 || zoom.min >= 1 || zoom.max < 1) return null
  const step = zoom.step && zoom.step > 0 ? zoom.step : 0.01
  const ticks = Math.ceil((1 - zoom.min) / step - 1e-9)
  const value = Math.round((zoom.min + ticks * step) * 1000) / 1000
  if (value < 1 || value > zoom.max + 1e-6) return null
  return value
}

export function mainRearDeviceId(cameras: CameraOption[], activeId: string | undefined): string | null {
  const active = cameras.find((camera) => camera.deviceId === activeId)
  if (!active || !ULTRAWIDE.test(active.label)) return null
  const main = cameras.find(
    (camera) => camera.deviceId !== activeId && REAR.test(camera.label) && !ULTRAWIDE.test(camera.label) && !TELEPHOTO.test(camera.label),
  )
  return main?.deviceId ?? null
}

export async function useMainLens(track: MediaStreamTrack): Promise<boolean> {
  let zoom: ZoomRange | undefined
  try {
    zoom = (track.getCapabilities() as { zoom?: ZoomRange }).zoom
  } catch {
    return false
  }
  const value = mainLensZoom(zoom)
  if (value == null) return false
  try {
    await track.applyConstraints({ advanced: [{ zoom: value } as MediaTrackConstraintSet] })
    return true
  } catch {
    return false
  }
}

export async function openRearCamera(): Promise<MediaStream> {
  const devices = navigator.mediaDevices
  let stream = await devices.getUserMedia({
    audio: false,
    video: { facingMode: { ideal: 'environment' } },
  })
  let cameras: CameraOption[] = []
  try {
    cameras = (await devices.enumerateDevices())
      .filter((device) => device.kind === 'videoinput')
      .map((device) => ({ deviceId: device.deviceId, label: device.label }))
  } catch {
    cameras = []
  }
  const track = stream.getVideoTracks()[0]
  if (!track || (await useMainLens(track))) return stream
  const nextId = mainRearDeviceId(cameras, track.getSettings().deviceId)
  if (!nextId) return stream
  try {
    const next = await devices.getUserMedia({ audio: false, video: { deviceId: { exact: nextId } } })
    stream.getTracks().forEach((item) => item.stop())
    const nextTrack = next.getVideoTracks()[0]
    if (nextTrack) await useMainLens(nextTrack)
    stream = next
  } catch {
    // A outra câmera não abriu. A ultrawide continua melhor do que nenhuma.
  }
  return stream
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
