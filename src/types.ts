export type FitMode = 'light' | 'dark'

export type GarmentCategory = 'top' | 'dress' | 'bottom' | 'outerwear'

export interface AnchorConfig {
  shoulderPad?: number   // px offset up from shoulders for collar (default 12)
  hemOffset?: number     // px offset down from hips for hem (default 0)
  widthScale?: number    // multiplier for shoulder/hip width (default 1.35)
}

// Per-product anchor definition, all values are fractions of the source image:
// shoulderY / hemY are fractions of image height, shoulderSpan is a fraction of
// image width. Used to scale & position the garment image relative to the
// detected shoulder line instead of the legacy shoulder-width heuristic.
export interface GarmentAnchors {
  shoulderY: number    // fraction of image height where the shoulder line sits (default 0.12)
  shoulderSpan: number // fraction of image width spanning the shoulders (default 0.9)
  hemY: number         // fraction of image height where the hem sits (default 1.0)
}

export const defaultAnchors: GarmentAnchors = {
  shoulderY: 0.12,
  shoulderSpan: 0.9,
  hemY: 1.0,
}

export const DEFAULT_FIT_FACTOR = 1.08

export interface GarmentColor {
  name: string
  hex: string
  imageUrl?: string      // optional recolored variant; if absent, tint base image
}

export interface Product {
  id: string
  name: string
  imageUrl: string       // transparent PNG cutout
  category: GarmentCategory
  thumbnailUrl?: string  // falls back to imageUrl
  colors?: GarmentColor[]
  sizes?: string[]
  anchor?: AnchorConfig
  anchors?: GarmentAnchors
}

export interface ThemeColors {
  primary: string
  primaryText: string
  accent: string
  neutralDark: string
  bg: string
  surface: string
  border: string
  text: string
  textMuted: string
  selected: string
  selectedBorder: string
  danger: string
}

export interface ThemeRadius {
  card: string
  control: string
  chip: string
}

export interface TryOnTheme {
  mode: FitMode
  colors: ThemeColors
  radius: ThemeRadius
  font: string
  shadow: string
}

export interface TryOnOptions {
  container: HTMLElement
  assetsBaseUrl: string    // base URL for MediaPipe wasm + model files
  products?: Product[]
  theme?: Partial<TryOnTheme>
  mode?: FitMode
  mirror?: boolean         // flip video + landmark x (default true for selfie camera)
  facingMode?: 'user' | 'environment'  // default 'user'
  showUI?: boolean         // show built-in product list / status bar (default true)
  maxFps?: number          // detection cap (default 30)
  occlusion?: boolean      // use segmentation mask for arm-over-garment (default false)
  debug?: boolean          // show debug skeleton overlay (default false)
  smoothing?: SmoothingConfig // one euro filter defaults (default below)
}

export interface SmoothingConfig {
  minCutoff: number
  beta: number
  dCutoff: number
}

export const defaultSmoothing: SmoothingConfig = {
  minCutoff: 1.0,
  beta: 0.5,
  dCutoff: 1.0,
}

export type TryOnEvent =
  | 'ready'
  | 'permissionDenied'
  | 'trackingLost'
  | 'trackingFound'
  | 'productChanged'
  | 'error'
  | 'fps'
  | 'themeChanged'

export interface FpsPayload {
  fps: number
  frameMs: number
}

export interface TryOnInstance {
  start: () => Promise<void>
  stop: () => void
  selectProduct: (idOrProduct: string | Product) => void
  setColor: (hex: string) => void
  setSize: (size: string) => void
  setFitFactor: (fitFactor: number) => void
  screenshot: () => Promise<Blob>
  setTheme: (theme: Partial<TryOnTheme>, mode?: FitMode) => void
  destroy: () => void
  on: (event: TryOnEvent, cb: (payload?: unknown) => void) => void
  off: (event: TryOnEvent, cb: (payload?: unknown) => void) => void
}

export const defaultTheme: TryOnTheme = {
  mode: 'light',
  colors: {
    primary: '#6D28D9',
    primaryText: '#FFFFFF',
    accent: '#2F6FE4',
    neutralDark: '#374151',
    bg: '#FFFFFF',
    surface: '#F8FAFC',
    border: '#D1D5DB',
    text: '#111827',
    textMuted: '#4B5563',
    selected: '#FDE68A',
    selectedBorder: '#F5C451',
    danger: '#DC143C',
  },
  radius: { card: '16px', control: '6px', chip: '4px' },
  font: "Inter, system-ui, 'Segoe UI', Arial, sans-serif",
  shadow: '0 1px 3px rgba(0,0,0,0.08)',
}

export function mergeTheme(
  base: TryOnTheme,
  overrides?: Partial<TryOnTheme>
): TryOnTheme {
  if (!overrides) return base
  return {
    mode: overrides.mode ?? base.mode,
    colors: { ...base.colors, ...overrides.colors },
    radius: { ...base.radius, ...overrides.radius },
    font: overrides.font ?? base.font,
    shadow: overrides.shadow ?? base.shadow,
  }
}

export function darkTheme(base: TryOnTheme): TryOnTheme {
  return {
    ...base,
    mode: 'dark',
    colors: {
      ...base.colors,
      bg: '#0F172A',
      surface: '#1E293B',
      border: '#475569',
      text: '#F8FAFC',
    textMuted: '#94A3B8',
    danger: '#DC143C',
  },
}
}
