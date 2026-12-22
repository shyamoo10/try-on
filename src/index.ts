import type {
  TryOnOptions,
  TryOnInstance,
  Product,
  TryOnEvent,
  TryOnTheme,
  FitMode,
  GarmentCategory,
  FpsPayload,
} from './types'
import { defaultTheme, mergeTheme, darkTheme, defaultSmoothing, DEFAULT_FIT_FACTOR } from './types'
import { applyTheme, injectStyles } from './theme/applyTheme'
import { startCamera, type CameraError } from './camera/camera'
import { PoseTracker, type PoseLandmark } from './tracking/poseTracker'
import { DebugOverlay } from './overlay/debugOverlay'
import { GarmentRenderer } from './overlay/renderer'
import { imageCache } from './overlay/imageCache'
import {
  computePlacement,
  createPlacementEngine,
  type Placement,
} from './overlay/garmentPlacement'

export const version = '0.1.0'

export function init(
  container: HTMLElement,
  options: TryOnOptions
): TryOnInstance {
  const listeners = new Map<TryOnEvent, Set<(payload?: unknown) => void>>()
  let theme = mergeTheme(defaultTheme, options.theme)

  let cameraStop: (() => void) | null = null
  let poseTracker: PoseTracker | null = null
  let debugOverlay: DebugOverlay | null = null

  let video: HTMLVideoElement | null = null
  let isRunning = false

  // Garment rendering
  let renderer: GarmentRenderer | null = null
  let placementEngine: ReturnType<typeof createPlacementEngine> | null = null
  let currentProduct: Product | null = null
  let currentImage: ImageBitmap | null = null
  let currentPlacement: Placement | null = null
  let currentFitFactor = DEFAULT_FIT_FACTOR

  // Last results for debug overlay drawing
  let lastSmoothed: PoseLandmark[] | null = null
  let lastTracking: 'found' | 'lost' | 'none' = 'none'

  // Privacy notice
  const privacyNotice = document.createElement('div')
  privacyNotice.className = 'tf-privacy'
  privacyNotice.textContent = 'Your camera stays on this device.'
  container.appendChild(privacyNotice)

  // On-screen tracking hint (e.g. "Step back so your shoulders are in view")
  const hint = document.createElement('div')
  hint.className = 'tf-hint'
  hint.style.display = 'none'
  container.appendChild(hint)

  function on(event: TryOnEvent, cb: (payload?: unknown) => void): void {
    let set = listeners.get(event)
    if (!set) {
      set = new Set()
      listeners.set(event, set)
    }
    set.add(cb)
  }

  function off(event: TryOnEvent, cb: (payload?: unknown) => void): void {
    listeners.get(event)?.delete(cb)
  }

  function emit(event: TryOnEvent, payload?: unknown): void {
    listeners.get(event)?.forEach((cb) => cb(payload))
  }

  injectStyles()
  applyTheme(container, theme)

  function createVideo(): HTMLVideoElement {
    const el = document.createElement('video')
    el.className = 'tf-video'
    el.playsInline = true
    el.muted = true
    el.style.display = 'block'
    if (options.mirror !== false) {
      // Selfie view: mirror the video so the user sees themselves mirrored.
      el.style.transform = 'scaleX(-1)'
    }
    container.appendChild(el)
    return el
  }

  function waitForVideoReady(v: HTMLVideoElement, timeoutMs = 10000): Promise<void> {
    return new Promise((resolve, reject) => {
      if (v.readyState >= HTMLMediaElement.HAVE_METADATA && v.videoWidth > 0) {
        resolve()
        return
      }
      const t = setTimeout(() => { cleanup(); reject(new Error('Camera timed out')) }, timeoutMs)
      const ok = () => { cleanup(); resolve() }
      const bad = () => { cleanup(); reject(new Error('Failed to load video')) }
      const cleanup = () => {
        clearTimeout(t)
        v.removeEventListener('loadedmetadata', ok)
        v.removeEventListener('loadeddata', ok)
        v.removeEventListener('error', bad)
      }
      v.addEventListener('loadedmetadata', ok)
      v.addEventListener('loadeddata', ok)
      v.addEventListener('error', bad)
    })
  }

  function renderGarment(): void {
    if (!renderer || !placementEngine) return
    const now = performance.now()
    renderer.clear()
    const placement = placementEngine.update(currentPlacement, now)
    renderer.draw(placement, currentImage)
  }

  async function start(): Promise<void> {
    if (isRunning) return

    video = createVideo()

    try {
      const { stop } = await startCamera(video, {
        facingMode: options.facingMode,
        width: 640,
        height: 480,
      })
      cameraStop = stop
    } catch (err) {
      const cameraErr = err as CameraError
      video.remove()
      video = null

      if (cameraErr.code === 'PERMISSION_DENIED') {
        showPermissionDenied()
        emit('permissionDenied', { code: cameraErr.code, message: cameraErr.message })
      } else {
        emit('error', { code: cameraErr.code, message: cameraErr.message })
      }
      return
    }

    await waitForVideoReady(video!)

    const mirror = options.mirror !== false
    const smoothing = options.smoothing ?? defaultSmoothing

    const category: GarmentCategory = currentProduct?.category ?? 'top'
    placementEngine = createPlacementEngine(smoothing)

    renderer = new GarmentRenderer(container)
    renderer.setMirror(options.mirror !== false)
    renderer.setSize(video.videoWidth || 640, video.videoHeight || 480)
    renderer.setDPR(window.devicePixelRatio ?? 1)

    poseTracker = new PoseTracker({
      assetsBaseUrl: options.assetsBaseUrl,
      smoothing,
      outputSegmentationMasks: options.occlusion ?? false,
      maxFps: options.maxFps ?? 30,
      category,
      onLandmarks: (smoothed) => {
        lastSmoothed = smoothed

        const placement = computePlacement(
          smoothed,
          category,
          currentProduct?.anchor ?? {},
          {
            width: video!.videoWidth,
            height: video!.videoHeight,
          },
          currentImage ? { width: currentImage.width, height: currentImage.height } : undefined,
          currentProduct?.anchors,
          currentFitFactor
        )
        currentPlacement = placement

        if (placement) {
          if (lastTracking !== 'found') {
            lastTracking = 'found'
            emit('trackingFound')
          }
        } else if (lastTracking !== 'lost') {
          lastTracking = 'lost'
          emit('trackingLost')
        }
      },
      onTrackingFound: () => {
        lastTracking = 'found'
        emit('trackingFound')
      },
      onTrackingLost: () => {
        lastTracking = 'lost'
        emit('trackingLost')
      },
      onReady: () => {
        isRunning = true
        emit('ready')
      },
      onError: (err) => {
        emit('error', { code: 'TRACKING_ERROR', message: err.message })
      },
      onStatus: (msg) => {
        if (msg) {
          hint.textContent = msg
          hint.style.display = 'block'
        } else {
          hint.style.display = 'none'
        }
      },
    })

    await poseTracker.init(video)
    poseTracker.start()

    // Debug overlay
    if (options.debug && !debugOverlay) {
      debugOverlay = new DebugOverlay(container, {
        width: video.videoWidth || 640,
        height: video.videoHeight || 480,
        mirror,
      })
    }

    // FPS loop
    let lastFpsTime = performance.now()
    let frameCount = 0
    const fpsLoop = () => {
      if (!isRunning) return
      const now = performance.now()
      frameCount++
      if (now - lastFpsTime >= 1000) {
        const fps = Math.round((frameCount * 1000) / (now - lastFpsTime))
        emit('fps', { fps, frameMs: 1000 / fps } as FpsPayload)
        frameCount = 0
        lastFpsTime = now
      }
      renderGarment()
      requestAnimationFrame(fpsLoop)
    }
    requestAnimationFrame(fpsLoop)

    // Debug draw loop
    if (debugOverlay) {
      const drawLoop = () => {
        if (!isRunning || !debugOverlay) return
        // Raw landmarks aren't available from PoseTracker (only smoothed),
        // so pass null for raw
        debugOverlay.draw(null, lastSmoothed, poseTracker?.getFps() ?? 0, lastTracking)
        requestAnimationFrame(drawLoop)
      }
      drawLoop()
    }

    // Pause when hidden
    const onVisibilityChange = () => {
      if (document.hidden) {
        poseTracker?.stop()
      } else {
        poseTracker?.start()
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)
  }

  function stop(): void {
    isRunning = false
    poseTracker?.stop()
    cameraStop?.()
    cameraStop = null
    video?.remove()
    video = null
    debugOverlay?.destroy()
    debugOverlay = null
    lastSmoothed = null
    lastTracking = 'none'
    emit('trackingLost')
  }

  function selectProduct(idOrProduct: string | Product): void {
    const product =
      typeof idOrProduct === 'string'
        ? (options.products ?? []).find((p) => p.id === idOrProduct)
        : idOrProduct
    if (!product) return
    currentProduct = product
    poseTracker?.setCategory(product.category)
    void imageCache
      .load(product.imageUrl)
      .then((img) => {
        currentImage = img
        // Recompute the placement now that the image dimensions are known so
        // anchor-based scaling can use the image size.
        if (lastSmoothed) {
          currentPlacement = computePlacement(
            lastSmoothed,
            product.category,
            currentProduct?.anchor ?? {},
            {
              width: video!.videoWidth,
              height: video!.videoHeight,
            },
            { width: img.width, height: img.height },
            currentProduct?.anchors,
            currentFitFactor
          )
        }
        renderGarment()
      })
      .catch((err) => {
        emit('error', { code: 'IMAGE_LOAD_FAILED', message: err.message })
      })
    emit('productChanged', product)
  }

  function setColor(_hex: string): void {
    emit('error', { code: 'NOT_IMPLEMENTED', message: 'setColor is implemented in stage 4.' })
  }

  function setSize(_size: string): void {
    emit('error', { code: 'NOT_IMPLEMENTED', message: 'setSize is implemented in stage 4.' })
  }

  function setFitFactor(fitFactor: number): void {
    currentFitFactor = fitFactor
    if (lastSmoothed && currentProduct) {
      currentPlacement = computePlacement(
        lastSmoothed,
        currentProduct.category,
        currentProduct?.anchor ?? {},
        {
          width: video!.videoWidth,
          height: video!.videoHeight,
        },
        currentImage ? { width: currentImage.width, height: currentImage.height } : undefined,
        currentProduct.anchors,
        currentFitFactor
      )
      renderGarment()
    }
  }

  async function screenshot(): Promise<Blob> {
    emit('error', { code: 'NOT_IMPLEMENTED', message: 'screenshot is implemented in stage 4.' })
    return new Blob()
  }

  function setTheme(
    overrides: Partial<TryOnTheme>,
    mode?: FitMode
  ): void {
    theme = mergeTheme(theme, overrides)
    if (mode) theme.mode = mode
    applyTheme(container, theme)
    emit('themeChanged', theme)
  }

  function destroy(): void {
    stop()
    listeners.clear()
    privacyNotice.remove()
  }

  function showPermissionDenied(): void {
    const msg = document.createElement('div')
    msg.className = 'tf-status'
    msg.style.color = theme.colors.danger
    msg.textContent =
      'Camera permission denied. Click the lock icon in the address bar and allow camera access, then refresh.'
    container.appendChild(msg)
  }

  return {
    start,
    stop,
    selectProduct,
    setColor,
    setSize,
    setFitFactor,
    screenshot,
    setTheme,
    destroy,
    on,
    off,
  }
}

export const TryOn = {
  init,
  version,
  defaultTheme,
  mergeTheme,
  darkTheme,
}

export type {
  TryOnOptions,
  Product,
  TryOnTheme,
  TryOnInstance,
  TryOnEvent,
  FitMode,
  GarmentCategory,
  FpsPayload,
}
