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
import { defaultTheme, mergeTheme, darkTheme, defaultSmoothing } from './types'
import { applyTheme, injectStyles } from './theme/applyTheme'
import { startCamera, type CameraError } from './camera/camera'
import { PoseTracker, type PoseLandmark } from './tracking/poseTracker'
import { DebugOverlay } from './overlay/debugOverlay'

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

  // Last results for debug overlay drawing
  let lastSmoothed: PoseLandmark[] | null = null
  let lastTracking: 'found' | 'lost' | 'none' = 'none'

  // Privacy notice
  const privacyNotice = document.createElement('div')
  privacyNotice.className = 'tf-privacy'
  privacyNotice.textContent = 'Your camera stays on this device.'
  container.appendChild(privacyNotice)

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

    poseTracker = new PoseTracker({
      assetsBaseUrl: options.assetsBaseUrl,
      smoothing,
      outputSegmentationMasks: options.occlusion ?? false,
      maxFps: options.maxFps ?? 30,
      onLandmarks: (smoothed) => {
        lastSmoothed = smoothed
        if (lastTracking !== 'found') {
          lastTracking = 'found'
          emit('trackingFound')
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

  function selectProduct(_idOrProduct: string | Product): void {
    emit('error', { code: 'NOT_IMPLEMENTED', message: 'selectProduct is implemented in stage 3.' })
  }

  function setColor(_hex: string): void {
    emit('error', { code: 'NOT_IMPLEMENTED', message: 'setColor is implemented in stage 4.' })
  }

  function setSize(_size: string): void {
    emit('error', { code: 'NOT_IMPLEMENTED', message: 'setSize is implemented in stage 4.' })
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
