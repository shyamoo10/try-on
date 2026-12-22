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
    const H = placement.height
    // Pivot around the shoulder midpoint; mirror flips the horizontal screen
    // position and negates rotation (the garment image itself is never flipped,
    // so it is never visually reversed).
    const pivotX = this.mirror ? this.width - placement.pivotX : placement.pivotX
    const pivotY = placement.pivotY
    const rotation = this.mirror ? -placement.rotation : placement.rotation

    // Clip: if the hem sits below the clip line (hip line + hemOffset), cut the
    // source image bottom instead of squashing, then soft-fade the last 6 px.
    let sy = 0
    let sh = H
    let fade = false
    if (placement.clipY != null) {
      const screenTop = pivotY - placement.shoulderOy
      let effH = placement.clipY - screenTop
      if (effH < 0) effH = 0
      if (effH < H) {
        sh = effH
        fade = true
      }
    }

    ctx.save()
    ctx.globalAlpha = placement.opacity
    ctx.translate(pivotX, pivotY)
    ctx.rotate(rotation)
    // 9-arg drawImage: source [0,0,W,sh] -> dest, keeping aspect, clipping bottom.
    ctx.drawImage(image, 0, sy, W, sh, -placement.shoulderOx, -placement.shoulderOy, W, sh)
    ctx.restore()

    if (fade && placement.clipY != null) {
      const fadeTop = placement.clipY - 6
      const grad = ctx.createLinearGradient(0, fadeTop, 0, placement.clipY)
      grad.addColorStop(0, 'rgba(0, 0, 0, 1)')
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)')
      ctx.save()
      ctx.globalAlpha = placement.opacity
      ctx.fillStyle = grad
      ctx.fillRect(pivotX - W / 2, fadeTop, W, 6)
      ctx.restore()
    }
  }

  destroy(): void {
    this.canvas.remove()
  }
}
