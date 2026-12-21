export type CameraErrorCode =
  | 'PERMISSION_DENIED'
  | 'NO_CAMERA'
  | 'INSECURE_CONTEXT'
  | 'CAMERA_IN_USE'
  | 'UNKNOWN'

export interface CameraError extends Error {
  code: CameraErrorCode
}

function makeCameraError(message: string, code: CameraErrorCode): CameraError {
  return Object.assign(new Error(message), { code })
}

function isSecureContext(): boolean {
  return (
    (window.isSecureContext ?? false) ||
    location.protocol === 'https:' ||
    location.hostname === 'localhost' ||
    location.hostname === '127.0.0.1'
  )
}

export function startCamera(
  video: HTMLVideoElement,
  opts: {
    facingMode?: 'user' | 'environment'
    width?: number
    height?: number
  }
): Promise<{ stop: () => void }> {
  const facingMode = opts.facingMode ?? 'user'
  const width = opts.width ?? 640
  const height = opts.height ?? 480

  return new Promise((resolve, reject) => {
    if (!isSecureContext()) {
      reject(
        makeCameraError(
          'Camera requires a secure context (HTTPS or localhost).',
          'INSECURE_CONTEXT'
        )
      )
      return
    }

    const constraints: MediaStreamConstraints = {
      audio: false,
      video: {
        facingMode: { ideal: facingMode },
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
      .then(() => {
        resolve({
          stop: () => {
            if (stream) {
              stream.getTracks().forEach((track) => track.stop())
              stream = null
            }
            video.srcObject = null
          },
        })
      })
      .catch((err: unknown) => {
        const baseErr = err instanceof Error ? err : new Error(String(err))
        const name = baseErr.name
        const message = baseErr.message
        let code: CameraErrorCode = 'UNKNOWN'
        if (name === 'NotAllowedError' || message.includes('permission')) {
          code = 'PERMISSION_DENIED'
        } else if (name === 'NotFoundError' || message.includes('not found')) {
          code = 'NO_CAMERA'
        } else if (name === 'NotReadableError' || message.includes('in use')) {
          code = 'CAMERA_IN_USE'
        }
        // Do not mutate DOMException (read-only code); create a new Error.
        reject(makeCameraError(baseErr.message, code))
      })
  })
}
