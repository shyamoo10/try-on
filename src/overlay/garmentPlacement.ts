import type { PoseLandmark } from '../tracking/poseTracker'
import type { GarmentCategory, AnchorConfig, GarmentAnchors, SmoothingConfig } from '../types'
import { defaultAnchors, DEFAULT_FIT_FACTOR } from '../types'
import { OneEuroFilter } from '../smoothing/oneEuro'

export interface Placement {
  x: number
  y: number
  width: number
  height: number
  rotation: number
  opacity: number
  estimated: boolean
  // Anchor-based fields. pivot is the shoulder midpoint (rotation pivot).
  pivotX: number
  pivotY: number
  // Scaled offset from the image's top-left corner to the shoulder point.
  shoulderOx: number
  shoulderOy: number
  // Screen y of the clip line (hip line + hemOffset), or null when no clipping.
  clipY: number | null
}

const VISIBLE = 0.5
const TURN_FADE_DEG = 60

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

function resolveAnchors(anchors: GarmentAnchors | undefined): Required<GarmentAnchors> {
  return {
    shoulderY: anchors?.shoulderY ?? defaultAnchors.shoulderY,
    shoulderSpan: anchors?.shoulderSpan ?? defaultAnchors.shoulderSpan,
    hemY: anchors?.hemY ?? defaultAnchors.hemY,
  }
}

export function computePlacement(
  landmarks: PoseLandmark[],
  category: GarmentCategory,
  anchor: AnchorConfig,
  videoSize: { width: number; height: number },
  imageSize?: { width: number; height: number },
  anchors?: GarmentAnchors,
  fitFactor: number = DEFAULT_FIT_FACTOR,
): Placement | null {
  const l11 = landmarks[11]
  const l12 = landmarks[12]
  const DETECT = 0.3
  if (!l11 || !l12 || l11.visibility < DETECT || l12.visibility < DETECT) return null

  const shoulderPad = anchor.shoulderPad ?? 12
  const hemOffset = anchor.hemOffset ?? 0
  const widthScale = anchor.widthScale ?? 1.35

  const w = videoSize.width
  const h = videoSize.height
  const sx = (n: number) => n * w
  const sy = (n: number) => n * h

  const sx1 = sx(l11.x)
  const sy1 = sy(l11.y)
  const sx2 = sx(l12.x)
  const sy2 = sy(l12.y)
  const pivotX = (sx1 + sx2) / 2
  const pivotY = (sy1 + sy2) / 2
  const shoulderW = Math.hypot(sx2 - sx1, sy2 - sy1)
  // Rotation from the shoulder with the smaller image x to the one with the
  // larger image x, so an upright person yields rotation ~ 0.
  let rotation: number
  if (sx1 <= sx2) {
    rotation = Math.atan2(sy2 - sy1, sx2 - sx1)
  } else {
    rotation = Math.atan2(sy1 - sy2, sx1 - sx2)
  }

  const shouldersOk = l11.visibility >= VISIBLE && l12.visibility >= VISIBLE

  const l23 = landmarks[23]
  const l24 = landmarks[24]
  const l25 = landmarks[25]
  const l26 = landmarks[26]
  const l27 = landmarks[27]
  const l28 = landmarks[28]

  const hipsVis = Boolean(l23 && l24 && l23.visibility >= VISIBLE && l24.visibility >= VISIBLE)
  const hipMidY = hipsVis ? (sy(l23!.y) + sy(l24!.y)) / 2 : null

  const requireHips = category === 'bottom' || category === 'dress'

  const a = resolveAnchors(anchors)
  let x: number
  let y: number
  let width: number
  let height: number
  let shoulderOy: number
  let shoulderOx: number
  let estimated = false
  let opacity = shouldersOk ? 1 : 0
  let clipY: number | null = null

  if (imageSize) {
    // Anchor-based sizing: scale so shoulderSpan * imageWidth == shoulderW *
    // FIT_FACTOR, keeping aspect ratio. Pivot around the shoulder midpoint.
    const scale = (shoulderW * fitFactor) / (a.shoulderSpan * imageSize.width)
    width = imageSize.width * scale
    height = imageSize.height * scale
    shoulderOx = width / 2
    shoulderOy = a.shoulderY * imageSize.height * scale
    x = pivotX - shoulderOx
    y = pivotY - shoulderOy
    estimated = false

    // Clip line: hip line + hemOffset. Clip the image hem (hemY fraction) at
    // that line instead of squashing.
    if (hipsVis && hipMidY != null) {
      const hipLine = hipMidY + hemOffset
      const hemScreenY = pivotY + (a.hemY - a.shoulderY) * imageSize.height * scale
      if (hemScreenY > hipLine) {
        clipY = hipLine
      }
    }
  } else {
    // Legacy fallback (no image): size from shoulder width, pivot at image center.
    let topY = pivotY - shoulderPad
    let bottomY = topY
    let garmentW = shoulderW * widthScale

    if (category === 'bottom') {
      if (!hipsVis) return null
      garmentW = Math.hypot(sx(l24!.x) - sx(l23!.x), sy(l24!.y) - sy(l23!.y)) * widthScale
      const ankVis = l27 && l28 && l27.visibility >= VISIBLE && l28.visibility >= VISIBLE
      const kneeVis = l25 && l26 && l25.visibility >= VISIBLE && l26.visibility >= VISIBLE
      if (ankVis) {
        bottomY = (sy(l27.y) + sy(l28.y)) / 2
      } else if (kneeVis) {
        bottomY = (sy(l25.y) + sy(l26.y)) / 2
      } else {
        bottomY = (hipMidY ?? pivotY) + shoulderW * 1.6
      }
    } else {
      if (hipsVis) {
        bottomY = hipMidY! + hemOffset
        estimated = false
      } else {
        bottomY = pivotY + 1.4 * shoulderW + hemOffset
        estimated = true
      }
      if (
        category === 'dress' &&
        l25 &&
        l26 &&
        l25.visibility >= VISIBLE &&
        l26.visibility >= VISIBLE
      ) {
        bottomY = (sy(l25.y) + sy(l26.y)) / 2 + hemOffset
        garmentW = shoulderW * (widthScale * 1.15)
        estimated = false
      }
    }

    // Turn compensation
    if (hipsVis) {
      const hipRef = hipMidY!
      const torsoH = Math.abs(hipRef - pivotY)
      const ratio = shoulderW / Math.max(torsoH, 1)
      const turn = Math.acos(clamp(ratio / 1.5, 0, 1))
      const turnDeg = (turn * 180) / Math.PI
      if (turnDeg > TURN_FADE_DEG) {
        const p = (turnDeg - TURN_FADE_DEG) / 30
        opacity *= Math.max(0, 1 - p)
        garmentW *= Math.max(0.4, 1 - p * 0.6)
      }
    }

    if (requireHips && !hipsVis) {
      opacity = 0
    }

    const heightFallback = Math.max(bottomY - topY, 0)
    width = garmentW
    height = heightFallback
    shoulderOx = width / 2
    shoulderOy = height / 2
    x = pivotX - shoulderOx
    y = pivotY - shoulderOy
  }

  if (requireHips && !hipsVis && !imageSize) {
    opacity = 0
  }

  return {
    x,
    y,
    width,
    height,
    rotation,
    opacity,
    estimated,
    pivotX,
    pivotY,
    shoulderOx,
    shoulderOy,
    clipY,
  }
}

// ---------------------------------------------------------------------------
// Stateful engine: smooths + holds last good placement 300 ms on low visibility
// ---------------------------------------------------------------------------

export function createPlacementEngine(smoothing: SmoothingConfig) {
  let lastGood: Placement | null = null
  let lastGoodTime = 0
  const filters: Record<string, OneEuroFilter> = {}
  const get = (key: string) =>
    (filters[key] ??= new OneEuroFilter(smoothing.minCutoff, smoothing.beta, smoothing.dCutoff))

  return {
    update(placement: Placement | null, timestamp: number): Placement | null {
      if (placement) {
        lastGood = placement
        lastGoodTime = timestamp
      }
      const base = placement ?? lastGood
      if (!base) return null

      let hold = 1
      if (!placement) {
        hold = Math.max(0, 1 - (timestamp - lastGoodTime) / 300)
      }
      if (hold === 0) return null

      const baseOpacity = base.opacity * hold
      return {
        x: get('x').update(base.x, timestamp),
        y: get('y').update(base.y, timestamp),
        width: get('w').update(base.width, timestamp),
        height: get('h').update(base.height, timestamp),
        rotation: get('r').update(base.rotation, timestamp),
        opacity: Math.min(1, baseOpacity * get('o').update(baseOpacity, timestamp)),
        estimated: base.estimated,
        pivotX: base.pivotX,
        pivotY: base.pivotY,
        shoulderOx: base.shoulderOx,
        shoulderOy: base.shoulderOy,
        clipY: base.clipY,
      }
    },
    reset: () => {
      lastGood = null
      lastGoodTime = 0
    },
  }
}
