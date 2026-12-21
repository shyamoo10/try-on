export type CameraErrorCode =
  | 'PERMISSION_DENIED'
  | 'NO_CAMERA'
  | 'INSECURE_CONTEXT'
  | 'CAMERA_IN_USE'
  | 'UNKNOWN'

export interface CameraError extends Error {
  code: CameraErrorCode
}

function isSecureContext(): boolean {
  return (window.isSecureContext ?? false) || location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1'
}

export function startCamera(
  video: HTMLVideoElement,
  opts: { facingMode?: 'user' | 'environment'; width?: number; height?: number }
): { stop: () => void } {
  const facingMode = opts.facingMode ?? 'user'
  const width = opts.width ?? 640
  const height = opts.height ?? 480

  if (!isSecureContext()) {
    const err: CameraError = Object.assign(
      new Error('Camera requires a secure context (HTTPS or localhost).'),
      { code: 'INSECURE_CONTEXT' as CameraErrorCode }
    )
    throw err
  }

  const constraints: MediaStreamConstraints = {
    audio: false,
    video: {
      facingMode: { exact: facingMode },
      width: { ideal: width },
      height: { ideal: height },
    },
  }

  let stream: MediaStream | null = null

  navigator.mediaDevices
    .getUserMedia(constraints)
    .then((s) => {
      stream = s
      video.srcObject = stream
      video.playsInline = true
      video.muted = true
      return video.play()
    })
    .catch((err: unknown) => {
      const baseErr = err instanceof Error ? err : new Error(String(err))
      let code: CameraErrorCode = 'UNKNOWN'
      const name = baseErr.name
      const message = baseErr.message
      if (name === 'NotAllowedError' || message.includes('permission')) {
        code = 'PERMISSION_DENIED'
      } else if (name === 'NotFoundError' || message.includes('not found')) {
        code = 'NO_CAMERA'
      } else if (name === 'NotReadableError' || message.includes('in use')) {
        code = 'CAMERA_IN_USE'
      }
      const cameraErr: CameraError = Object.assign(baseErr, { code })
      throw cameraErr
    })

  return {
    stop: () => {
      if (stream) {
        stream.getTracks().forEach((track) => track.stop())
        stream = null
      }
      video.srcObject = null
    },
  }
}
