import type { PoseLandmark } from '../tracking/poseTracker'

// MediaPipe pose connections (subset for key body parts)
const KEY_CONNECTIONS: [number, number][] = [
  [11, 12], // shoulders
  [11, 13], [13, 15], // left arm
  [12, 14], [14, 16], // right arm
  [11, 23], [12, 24], // torso sides
  [23, 24], // hips
  [23, 25], [25, 27], // left leg
  [24, 26], [26, 28], // right leg
]

const KEY_LANDMARKS = new Set([11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28])

export interface DebugOverlayOptions {
  width: number
  height: number
  mirror: boolean
}

export class DebugOverlay {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null
  private width: number
  private height: number
  private mirror: boolean

  constructor(container: HTMLElement, opts: DebugOverlayOptions) {
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'tf-canvas'
    this.canvas.style.position = 'absolute'
    this.canvas.style.inset = '0'
    this.canvas.style.width = '100%'
    this.canvas.style.height = '100%'
    if (opts.mirror) {
      this.canvas.style.transform = 'scaleX(-1)'
    }
    container.appendChild(this.canvas)

    this.width = opts.width
    this.height = opts.height
    this.mirror = opts.mirror
    this.ctx = null
    this.resize()
  }

  resize(): void {
    this.canvas.width = this.width
    this.canvas.height = this.height
    this.ctx = this.canvas.getContext('2d')
  }

  setMirror(mirror: boolean): void {
    this.mirror = mirror
    this.canvas.style.transform = mirror ? 'scaleX(-1)' : 'none'
  }

  setSize(width: number, height: number): void {
    this.width = width
    this.height = height
    this.resize()
  }

  draw(
    rawLandmarks: PoseLandmark[] | null,
    smoothedLandmarks: PoseLandmark[] | null,
    fps: number,
    tracking: 'found' | 'lost' | 'none'
  ): void {
    const ctx = this.ctx
    if (!ctx) return

    ctx.clearRect(0, 0, this.width, this.height)

    const drawPoint = (x: number, y: number, color: string, size: number = 4) => {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x, y, size, 0, Math.PI * 2)
      ctx.fill()
    }

    const drawLine = (x1: number, y1: number, x2: number, y2: number, color: string) => {
      ctx.strokeStyle = color
      ctx.lineWidth = 2
      ctx.beginPath()
      ctx.moveTo(x1, y1)
      ctx.lineTo(x2, y2)
      ctx.stroke()
    }

    const px = (nx: number) => (this.mirror ? this.width - nx * this.width : nx * this.width)
    const py = (ny: number) => ny * this.height

    // Draw smoothed skeleton (green)
    if (smoothedLandmarks && smoothedLandmarks.length > 0) {
      for (const [a, b] of KEY_CONNECTIONS) {
        const la = smoothedLandmarks[a]
        const lb = smoothedLandmarks[b]
        if (la && lb && la.visibility > 0.3 && lb.visibility > 0.3) {
          drawLine(px(la.x), py(la.y), px(lb.x), py(lb.y), '#00ff00')
        }
      }
      for (const idx of KEY_LANDMARKS) {
        const lm = smoothedLandmarks[idx]
        if (lm && lm.visibility > 0.3) {
          drawPoint(px(lm.x), py(lm.y), '#00ff00', 5)
        }
      }
    }

    // Draw raw landmarks (red) for comparison
    if (rawLandmarks && rawLandmarks.length > 0) {
      for (const idx of KEY_LANDMARKS) {
        const lm = rawLandmarks[idx]
        if (lm && lm.visibility > 0.3) {
          drawPoint(px(lm.x), py(lm.y), '#ff0000', 3)
        }
      }
    }

    // Readout
    ctx.fillStyle = tracking === 'lost' ? '#ff0000' : tracking === 'found' ? '#00ff00' : '#ffffff'
    ctx.font = '16px sans-serif'
    ctx.textBaseline = 'top'
    ctx.fillText(`FPS: ${fps}`, 10, 10)
    ctx.fillText(`Tracking: ${tracking}`, 10, 32)

    if (smoothedLandmarks && smoothedLandmarks.length > 0) {
      const l11 = smoothedLandmarks[11]
      const l12 = smoothedLandmarks[12]
      if (l11 && l12 && l11.visibility > 0.5 && l12.visibility > 0.5) {
        const shoulderWidth = Math.abs(l12.x - l11.x) * this.width
        ctx.fillText(`Shoulder width: ${shoulderWidth.toFixed(0)}px`, 10, 54)
      }
    }
  }

  destroy(): void {
    if (this.canvas.parentNode) {
      this.canvas.parentNode.removeChild(this.canvas)
    }
  }
}
