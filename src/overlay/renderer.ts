import type { Placement } from './garmentPlacement'

export class GarmentRenderer {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D | null = null
  private width = 0
  private height = 0
  private dpr = 1
  private mirror = false

  constructor(container: HTMLElement) {
    this.canvas = document.createElement('canvas')
    this.canvas.className = 'tf-garment'
    this.canvas.style.position = 'absolute'
    this.canvas.style.inset = '0'
    this.canvas.style.display = 'block'
    this.canvas.style.pointerEvents = 'none'
    container.appendChild(this.canvas)
  }

  setMirror(mirror: boolean): void {
    this.mirror = mirror
  }

  setSize(width: number, height: number): void {
    this.width = width
    this.height = height
    this.resize()
  }

  setDPR(dpr: number): void {
    this.dpr = dpr
    this.resize()
  }

  private resize(): void {
    this.canvas.width = Math.max(1, Math.round(this.width * this.dpr))
    this.canvas.height = Math.max(1, Math.round(this.height * this.dpr))
    this.canvas.style.width = `${this.width}px`
    this.canvas.style.height = `${this.height}px`
    this.ctx = this.canvas.getContext('2d')
    if (this.ctx) this.ctx.scale(this.dpr, this.dpr)
  }

  clear(): void {
    const ctx = this.ctx
    if (ctx) ctx.clearRect(0, 0, this.width, this.height)
  }

  draw(placement: Placement | null, image: ImageBitmap | null): void {
    const ctx = this.ctx
    if (!ctx || !placement || !image || placement.opacity <= 0) return

    const W = placement.width
    const H = placement.height // max torso height available
    const cy = placement.y + H / 2

    let dx = placement.x
    let rot = placement.rotation
    if (this.mirror) {
      // Mirror the garment horizontally to match the mirrored video (no CSS
      // transform on the canvas, so the image is never visually reversed).
      dx = this.width - placement.x - W
      rot = -placement.rotation
    }

    // Fit by width, keep aspect ratio, clamp height to torso height.
    const aspect = image.height / image.width
    let dispW = W
    let dispH = W * aspect
    if (dispH > H) {
      dispH = H
      dispW = H / aspect
    }

    ctx.save()
    ctx.globalAlpha = placement.opacity
    ctx.translate(dx + dispW / 2, cy)
    ctx.rotate(rot)
    ctx.drawImage(image, -dispW / 2, -dispH / 2, dispW, dispH)
    ctx.restore()
  }

  destroy(): void {
    this.canvas.remove()
  }
}
