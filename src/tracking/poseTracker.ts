import {
  PoseLandmarker,
  NormalizedLandmark,
} from '@mediapipe/tasks-vision'

interface WasmFileset {
  wasmLoaderPath: string
  wasmBinaryPath: string
}
import type { SmoothingConfig, GarmentCategory } from '../types'
import { createLandmarkSmoother } from '../smoothing/oneEuro'

export interface PoseLandmark {
  x: number
  y: number
  z: number
  visibility: number
}

export interface PoseTrackerOptions {
  assetsBaseUrl: string
  smoothing: SmoothingConfig
  outputSegmentationMasks?: boolean
  maxFps?: number
  category?: GarmentCategory
  onLandmarks: (landmarks: PoseLandmark[]) => void
  onTrackingFound: () => void
  onTrackingLost: () => void
  onReady: () => void
  onError: (err: Error) => void
  onStatus?: (message: string) => void
}

export class PoseTracker {
  private landmarker: PoseLandmarker | null = null
  private smoother: ReturnType<typeof createLandmarkSmoother> | null = null
  private animationId: number | null = null
  private lastVideoTime = -1
  private lastDetectionTime = 0
  private trackingFound = false
  private lostStartTime: number | null = null
  private video: HTMLVideoElement | null = null
  private disposed = false
  private fps = 0
  private frameCount = 0
  private lastFpsTime = 0
  private category: GarmentCategory | undefined
  private estimated = false

  constructor(private opts: PoseTrackerOptions) {
    this.category = opts.category
  }

  private async checkAssets(baseUrl: string): Promise<void> {
    const assets = [
      `${baseUrl}/vision_wasm_internal.js`,
      `${baseUrl}/vision_wasm_internal.wasm`,
      `${baseUrl}/pose_landmarker_lite.task`,
    ]

    for (const url of assets) {
      try {
        const res = await fetch(url, { method: 'HEAD' })
        if (!res.ok) {
          throw new Error(`Asset not found (${res.status}): ${url}`)
        }
      } catch (err) {
        const e = err instanceof Error ? err : new Error(String(err))
        throw new Error(
          `Missing MediaPipe asset: ${url}\n` +
            `Run "npm run postinstall" or copy the wasm files and download pose_landmarker_lite.task into ${baseUrl}/.\n` +
            `Original error: ${e.message}`
        )
      }
    }
  }

  async init(video: HTMLVideoElement): Promise<void> {
    this.video = video

    await this.checkAssets(this.opts.assetsBaseUrl)

    const wasmFileset: WasmFileset = {
      wasmLoaderPath: `${this.opts.assetsBaseUrl}/vision_wasm_internal.js`,
      wasmBinaryPath: `${this.opts.assetsBaseUrl}/vision_wasm_internal.wasm`,
    }

    try {
      await this.createLandmarker(wasmFileset, 'GPU')
    } catch (gpuErr) {
      try {
        await this.createLandmarker(wasmFileset, 'CPU')
      } catch (cpuErr) {
        const e = cpuErr instanceof Error ? cpuErr : new Error(String(cpuErr))
        this.opts.onError(e)
        return
      }
    }

    this.smoother = createLandmarkSmoother(this.opts.smoothing)
    this.lastFpsTime = performance.now()
    this.disposed = false
    this.opts.onReady()
  }

  private async createLandmarker(
    wasmFileset: WasmFileset,
    delegate: 'GPU' | 'CPU'
  ): Promise<void> {
    this.landmarker = await PoseLandmarker.createFromOptions(wasmFileset, {
      baseOptions: {
        modelAssetPath: `${this.opts.assetsBaseUrl}/pose_landmarker_lite.task`,
        delegate,
      },
      runningMode: 'VIDEO',
      numPoses: 1,
      minPoseDetectionConfidence: 0.5,
      minPosePresenceConfidence: 0.5,
      minTrackingConfidence: 0.5,
      outputSegmentationMasks: this.opts.outputSegmentationMasks ?? false,
    })
  }

  private getInterval(): number {
    return 1000 / (this.opts.maxFps ?? 30)
  }

  start(): void {
    if (this.disposed || !this.video || !this.landmarker || !this.smoother) return
    this.lastVideoTime = -1
    this.lastDetectionTime = 0
    this.loop()
  }

  private loop(): void {
    if (this.disposed || !this.video || !this.landmarker || !this.smoother) return

    const now = performance.now()
    const videoTime = this.video.currentTime * 1000

    if (
      videoTime !== this.lastVideoTime &&
      now - this.lastDetectionTime >= this.getInterval()
    ) {
      this.lastVideoTime = videoTime
      this.lastDetectionTime = now

      try {
        const result = this.landmarker.detectForVideo(this.video, now)
        this.processResult(result, now)
      } catch (err) {
        const e = err instanceof Error ? err : new Error(String(err))
        this.opts.onError(e)
      }

      this.frameCount++
      if (now - this.lastFpsTime >= 1000) {
        this.fps = this.frameCount
        this.frameCount = 0
        this.lastFpsTime = now
      }
    }

    this.animationId = requestAnimationFrame(() => this.loop())
  }

  private processResult(
    result: { landmarks: NormalizedLandmark[][] },
    timestamp: number
  ): void {
    if (!this.smoother || this.disposed) return

    const landmarks = result.landmarks[0]
    if (!landmarks || landmarks.length === 0) {
      this.estimated = false
      this.handleLost()
      this.opts.onStatus?.('Step back so your shoulders are in view')
      return
    }

    const smoothed = this.smoother.smooth(landmarks, timestamp)

    const l11 = smoothed[11]
    const l12 = smoothed[12]
    const l23 = smoothed[23]
    const l24 = smoothed[24]

    const shouldersVisible =
      !!l11 &&
      !!l12 &&
      l11.visibility > 0.5 &&
      l12.visibility > 0.5
    const hipsVisible =
      !!l23 &&
      !!l24 &&
      l23.visibility > 0.5 &&
      l24.visibility > 0.5
    const hipsRequired =
      this.category === 'bottom' || this.category === 'dress'

    if (!shouldersVisible) {
      this.estimated = false
      this.handleLost()
      this.opts.onStatus?.('Step back so your shoulders are in view')
      this.opts.onLandmarks(smoothed)
      return
    }

    if (hipsRequired && !hipsVisible) {
      this.estimated = false
      this.handleLost()
      this.opts.onStatus?.('Step back to show your hips')
      this.opts.onLandmarks(smoothed)
      return
    }

    // Hips are optional for this category. Estimate the hip line from the
    // shoulders (~1.4 x shoulder width below the shoulder line) when they are
    // not visible, and mark the placement as estimated.
    let estimated = false
    if (!hipsVisible) {
      const shoulderMidY = (l11!.y + l12!.y) / 2
      const shoulderWidth = Math.abs(l12!.x - l11!.x)
      const hipY = shoulderMidY + 1.4 * shoulderWidth
      estimated = true
      smoothed[23] = { x: l11!.x, y: hipY, z: 0, visibility: 0.6 }
      smoothed[24] = { x: l12!.x, y: hipY, z: 0, visibility: 0.6 }
    }
    this.estimated = estimated
    this.opts.onStatus?.('')

    // Always feed landmarks to consumers so the debug skeleton can be drawn
    // even when tracking is not yet "found".
    this.opts.onLandmarks(smoothed)

    if (!this.trackingFound) {
      this.trackingFound = true
      this.lostStartTime = null
      this.opts.onTrackingFound()
    }
  }

  private handleLost(): void {
    const now = performance.now()
    if (this.lostStartTime === null) {
      this.lostStartTime = now
    }
    if (this.trackingFound && now - this.lostStartTime >= 300) {
      this.trackingFound = false
      this.lostStartTime = null
      this.opts.onTrackingLost()
    }
  }

  getFps(): number {
    return this.fps
  }

  setCategory(category: GarmentCategory | undefined): void {
    this.category = category
  }

  isEstimated(): boolean {
    return this.estimated
  }

  stop(): void {
    if (this.animationId) {
      cancelAnimationFrame(this.animationId)
      this.animationId = null
    }
    this.video = null
    this.landmarker?.close()
    this.landmarker = null
    this.smoother = null
    this.trackingFound = false
    this.lostStartTime = null
    this.estimated = false
    this.fps = 0
    this.frameCount = 0
  }

  dispose(): void {
    this.disposed = true
    this.stop()
  }
}
