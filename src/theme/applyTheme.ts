import type { TryOnTheme } from '../types'

const COLOR_VAR_MAP: Record<string, string> = {
  primary: '--tf-primary',
  primaryText: '--tf-primary-text',
  accent: '--tf-accent',
  bg: '--tf-bg',
  surface: '--tf-surface',
  border: '--tf-border',
  text: '--tf-text',
  textMuted: '--tf-text-muted',
  selected: '--tf-selected',
  selectedBorder: '--tf-selected-border',
}

const RADIUS_VAR_MAP: Record<string, string> = {
  card: '--tf-radius-card',
  control: '--tf-radius-control',
  chip: '--tf-radius-chip',
}

const CSS = `
.tf-container {
  position: relative;
  width: 100%;
  height: 100%;
  border-radius: var(--tf-radius-card);
  border: 1px solid var(--tf-border);
  background: var(--tf-surface);
  color: var(--tf-text);
  font-family: var(--tf-font);
  overflow: hidden;
  box-shadow: var(--tf-shadow);
  display: block;
}

.tf-video {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  background: var(--tf-bg);
}

.tf-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.tf-privacy {
  position: absolute;
  bottom: var(--tf-space);
  left: 50%;
  transform: translateX(-50%);
  padding: calc(var(--tf-space) * 0.5) var(--tf-space);
  border-radius: var(--tf-radius-control);
  background: var(--tf-neutralDark);
  color: var(--tf-primaryText);
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  z-index: 10;
}

.tf-ui {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  padding: var(--tf-space);
  display: flex;
  flex-direction: column;
  gap: var(--tf-space);
  background: var(--tf-surface);
  border-top: 1px solid var(--tf-border);
  z-index: 20;
  box-sizing: border-box;
}

.tf-control-group {
  display: flex;
  align-items: center;
  gap: var(--tf-space);
  flex-wrap: wrap;
}

.tf-control-label {
  font: inherit;
  font-size: 12px;
  color: var(--tf-text-muted);
  white-space: nowrap;
}

.tf-chip {
  border-radius: var(--tf-radius-chip);
  border: 1px solid var(--tf-border);
  background: var(--tf-surface);
  color: var(--tf-text);
  padding: calc(var(--tf-space) * 0.5) var(--tf-space);
  font: inherit;
  font-weight: 600;
  font-size: 12px;
  cursor: pointer;
  min-height: 44px;
  min-width: 44px;
  text-align: center;
}

.tf-chip.is-selected {
  background: var(--tf-selected);
  border-color: var(--tf-selected-border);
  color: var(--tf-neutralDark);
}

.tf-chip:focus-visible {
  outline: 2px solid var(--tf-primary);
  outline-offset: 2px;
}

.tf-product-card {
  border-radius: var(--tf-radius-card);
  border: 1px solid var(--tf-border);
  background: var(--tf-surface);
  width: 80px;
  height: 100px;
  overflow: hidden;
  cursor: pointer;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
}

.tf-product-card.is-selected {
  border-color: var(--tf-selected-border);
  box-shadow: 0 0 0 2px var(--tf-selected);
}

.tf-product-card:focus-visible {
  outline: 2px solid var(--tf-primary);
  outline-offset: 2px;
}

.tf-product-thumb {
  width: 100%;
  height: 72px;
  object-fit: cover;
  background: var(--tf-surfaceAlt);
  display: block;
}

.tf-product-thumb-wrap {
  width: 100%;
  height: 72px;
  position: relative;
  overflow: hidden;
}

.tf-product-fallback {
  position: absolute;
  inset: 0;
  display: none;
  align-items: center;
  justify-content: center;
  color: var(--tf-primaryText);
  font: inherit;
  font-weight: 700;
  font-size: 16px;
}

.tf-product-name {
  font: inherit;
  font-size: 11px;
  color: var(--tf-text);
  padding: calc(var(--tf-space) * 0.5);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tf-status {
  font: inherit;
  font-size: 12px;
  color: var(--tf-text-muted);
  padding: calc(var(--tf-space) * 0.5);
}

.tf-hint {
  position: absolute;
  top: var(--tf-space);
  left: 50%;
  transform: translateX(-50%);
  padding: calc(var(--tf-space) * 0.5) var(--tf-space);
  border-radius: var(--tf-radius-control);
  background: var(--tf-neutralDark);
  color: #fff;
  font: inherit;
  font-size: 12px;
  font-weight: 600;
  white-space: nowrap;
  z-index: 10;
  display: none;
}

.tf-button {
  border-radius: var(--tf-radius-control);
  border: none;
  padding: calc(var(--tf-space) * 0.5) var(--tf-space);
  font: inherit;
  font-weight: 600;
  font-size: 12px;
  cursor: pointer;
  min-height: 44px;
  min-width: 80px;
}

.tf-button-primary {
  background: var(--tf-primary);
  color: var(--tf-primaryText);
}

.tf-button-secondary {
  background: var(--tf-neutralDark);
  color: var(--tf-primaryText);
}

.tf-button:focus-visible {
  outline: 2px solid var(--tf-primary);
  outline-offset: 2px;
}

.tf-button:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.tf-surface-alt {
  background-color: var(--tf-surface-alt);
}
`

let stylesInjected = false

export function injectStyles(): void {
  if (stylesInjected) return
  const el = document.createElement('style')
  el.textContent = CSS
  document.head.appendChild(el)
  stylesInjected = true
}

export function applyTheme(container: HTMLElement, theme: TryOnTheme): void {
  const style = container.style
  const { colors, radius } = theme

  for (const [key, varName] of Object.entries(COLOR_VAR_MAP)) {
    style.setProperty(varName, colors[key as keyof typeof colors])
  }
  for (const [key, varName] of Object.entries(RADIUS_VAR_MAP)) {
    style.setProperty(varName, radius[key as keyof typeof radius])
  }
  style.setProperty('--tf-font', theme.font)
  style.setProperty('--tf-shadow', theme.shadow)
  style.setProperty('--tf-space', '8px')
}
