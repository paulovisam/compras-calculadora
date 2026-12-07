interface FocusDistanceRange {
  min: number
  max: number
  step?: number
}

interface FocusCapabilities {
  focusMode?: string[]
  focusDistance?: FocusDistanceRange
  pointsOfInterest?: boolean
}

const NEAR_FOCUS_METERS = 0.2

export function framePoint(
  frameWidth: number,
  frameHeight: number,
  boxWidth: number,
  boxHeight: number,
  offsetX: number,
  offsetY: number,
): { x: number; y: number } | null {
  if (frameWidth <= 0 || frameHeight <= 0 || boxWidth <= 0 || boxHeight <= 0) return null
  const scale = Math.max(boxWidth / frameWidth, boxHeight / frameHeight)
  const displayedWidth = frameWidth * scale
  const displayedHeight = frameHeight * scale
  return {
    x: clamp01((offsetX + (displayedWidth - boxWidth) / 2) / displayedWidth),
    y: clamp01((offsetY + (displayedHeight - boxHeight) / 2) / displayedHeight),
  }
}

/** Distância em metros para uma nota na mão. O mínimo do aparelho vence se ele não chega tão perto. */
export function nearFocusDistance(range: FocusDistanceRange | undefined, meters = NEAR_FOCUS_METERS): number | null {
  if (!range || !Number.isFinite(range.min)) return null
  const max = Number.isFinite(range.max) ? range.max : Math.max(range.min, meters)
  if (max < range.min) return null
  const target = Math.min(max, Math.max(range.min, meters))
  const step = range.step && range.step > 0 ? range.step : 0
  const value = step ? range.min + Math.round((target - range.min) / step) * step : target
  return Math.round(Math.min(max, Math.max(range.min, value)) * 1000) / 1000
}

export async function focusAtPoint(track: MediaStreamTrack, point: { x: number; y: number }): Promise<void> {
  let caps: FocusCapabilities
  try {
    caps = track.getCapabilities() as FocusCapabilities
  } catch {
    return
  }
  const distance = caps.focusMode?.includes('manual') ? nearFocusDistance(caps.focusDistance) : null
  const spot = caps.pointsOfInterest ? [{ x: clamp01(point.x), y: clamp01(point.y) }] : null
  const mode = distance != null ? 'manual' : caps.focusMode?.includes('single-shot') ? 'single-shot' : null
  if (!mode && !spot) return
  const requested = {
    ...(mode ? { focusMode: mode } : {}),
    ...(distance != null ? { focusDistance: distance } : {}),
    ...(spot ? { pointsOfInterest: spot } : {}),
  }
  try {
    await track.applyConstraints({ advanced: [requested as MediaTrackConstraintSet] })
  } catch {
    if (!mode) return
    try {
      await track.applyConstraints({
        advanced: [{ focusMode: mode, ...(distance != null ? { focusDistance: distance } : {}) } as MediaTrackConstraintSet],
      })
    } catch {
      // O aparelho não deixou ajustar o foco.
    }
  }
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0.5
  return Math.min(1, Math.max(0, value))
}
