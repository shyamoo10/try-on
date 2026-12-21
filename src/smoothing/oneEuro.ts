import type { NormalizedLandmark } from '@mediapipe/tasks-vision'
import type { SmoothingConfig } from '../types'

/**
 * One Euro filter for smoothing a single signal.
 * Based on: https://cristal.univ-lille.fr/~casies/1euro/
 */

export class OneEuroFilter {
  private minCutoff: number
  private beta: number
  private dCutoff: number
  private prevTime: number | null = null
  private prevValue: number | null = null
  private prevDx: number | null = null

  constructor(minCutoff: number, beta: number, dCutoff: number) {
    this.minCutoff = minCutoff
    this.beta = beta
    this.dCutoff = dCutoff
  }

  private alpha(cutoff: number, dt: number): number {
    const tau = 1 / (2 * Math.PI * cutoff)
    return 1 / (1 + tau / dt)
  }

  update(value: number, timestamp: number): number {
    const dt = this.prevTime !== null ? timestamp - this.prevTime : 0
    const prevValue = this.prevValue ?? value

    this.prevTime = timestamp

    // Filter derivative
    const dx = dt > 0 ? (value - prevValue) / dt : 0
    const alphaD = this.alpha(this.dCutoff, dt)
    const filteredDx = this.prevDx !== null ? alphaD * dx + (1 - alphaD) * (this.prevDx ?? 0) : dx
    this.prevDx = filteredDx

    // Filter value with adaptive cutoff
    const cutoff = this.minCutoff + this.beta * Math.abs(filteredDx)
    const alphaV = this.alpha(cutoff, dt)
    const filteredValue =
      this.prevValue !== null ? alphaV * value + (1 - alphaV) * prevValue : value
    this.prevValue = filteredValue

    return filteredValue
  }
}

/**
 * Creates a landmark smoother that holds one OneEuroFilter per landmark axis (x, y, z).
 * visibility is passed through unsmoothed.
 */
export function createLandmarkSmoother(config: SmoothingConfig) {
  const filters = new Array(33).fill(null).map(() => ({
    x: new OneEuroFilter(config.minCutoff, config.beta, config.dCutoff),
    y: new OneEuroFilter(config.minCutoff, config.beta, config.dCutoff),
    z: new OneEuroFilter(config.minCutoff, config.beta, config.dCutoff),
  }))

  return {
    smooth: (landmarks: NormalizedLandmark[], timestamp: number) => {
      return landmarks.map((lm, idx) => {
        const f = filters[idx]
        if (!f) {
          return { x: lm.x, y: lm.y, z: lm.z, visibility: lm.visibility }
        }
        return {
          x: f.x.update(lm.x, timestamp),
          y: f.y.update(lm.y, timestamp),
          z: f.z.update(lm.z, timestamp),
          visibility: lm.visibility,
        }
      })
    },
    reset: () => {
      filters.forEach((f) => {
        f.x = new OneEuroFilter(config.minCutoff, config.beta, config.dCutoff)
        f.y = new OneEuroFilter(config.minCutoff, config.beta, config.dCutoff)
        f.z = new OneEuroFilter(config.minCutoff, config.beta, config.dCutoff)
      })
    },
  }
}
