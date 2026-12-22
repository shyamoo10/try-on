import { buildSync } from 'esbuild'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'tryon-mirror-test-'))

// Single entry that re-exports both canvas classes from one bundle.
const toPosix = (p) => p.replace(/\\/g, '/')
const entry = join(dir, 'entry.mjs')
writeFileSync(
  entry,
  `export { DebugOverlay } from '${toPosix(join(process.cwd(), 'src/overlay/debugOverlay.ts'))}'\n` +
    `export { GarmentRenderer } from '${toPosix(join(process.cwd(), 'src/overlay/renderer.ts'))}'\n`
)

const out = buildSync({
  entryPoints: [entry],
  write: false,
  format: 'esm',
  bundle: true,
  target: 'node18',
  logLevel: 'silent',
})
const file = join(dir, 'overlay.mjs')
writeFileSync(file, out.outputFiles[0].text)
const mod = await import('file://' + file)
const { DebugOverlay } = mod
const { GarmentRenderer } = mod

// ---------------------------------------------------------------------------
// Minimal fake DOM + CanvasRenderingContext2D
// ---------------------------------------------------------------------------
let lastTransform = ''
const fakeStyle = {
  get transform() { return lastTransform },
  set transform(v) { lastTransform = v },
}
const fakeCanvas = {
  className: '',
  style: fakeStyle,
  width: 0,
  height: 0,
  getContext: () => fakeCtx,
}
const fakeContainer = { appendChild: () => {}, removeChild: () => {} }

const calls = []
const fakeCtx = {
  save: () => calls.push(['save']),
  restore: () => calls.push(['restore']),
  clearRect: (...a) => calls.push(['clearRect', ...a]),
  scale: (...a) => calls.push(['scale', ...a]),
  translate: (...a) => calls.push(['translate', ...a]),
  rotate: (...a) => calls.push(['rotate', ...a]),
  drawImage: (...a) => calls.push(['drawImage', ...a]),
  fillRect: (...a) => calls.push(['fillRect', ...a]),
  beginPath: () => calls.push(['beginPath']),
  arc: (...a) => calls.push(['arc', ...a]),
  fill: () => calls.push(['fill']),
  moveTo: (...a) => calls.push(['moveTo', ...a]),
  lineTo: (...a) => calls.push(['lineTo', ...a]),
  stroke: () => calls.push(['stroke']),
  fillText: (...a) => calls.push(['fillText', ...a]),
  set transform(v) { lastTransform = v },
  get transform() { return lastTransform },
  set fillStyle(v) { calls.push(['fillStyle', v]) },
  set font(v) { calls.push(['font', v]) },
  set textBaseline(v) { calls.push(['textBaseline', v]) },
  set lineWidth(v) { calls.push(['lineWidth', v]) },
  set strokeStyle(v) { calls.push(['strokeStyle', v]) },
  set globalAlpha(v) { calls.push(['globalAlpha', v]) },
}

globalThis.document = {
  createElement: () => fakeCanvas,
}

let pass = 0
function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg)
  pass++
}

const W = 640
const H = 480

for (const mirror of [true, false]) {
  calls.length = 0
  lastTransform = ''

  const debug = new DebugOverlay(fakeContainer, { width: W, height: H, mirror })
  const garment = new GarmentRenderer(fakeContainer)
  garment.setMirror(mirror)
  garment.setSize(W, H)
  garment.setDPR(1)

  // 1) Neither canvas may use a CSS transform (mirroring lives in draw()).
  assert(fakeCanvas.style.transform === '', `mirror=${mirror}: canvas must not have CSS transform, got '${fakeCanvas.style.transform}'`)

  // 2) Skeleton flips identically to the mirrored video: x = width - nx*width.
  const lms = Array(33).fill(null)
  lms[11] = { x: 0.3, y: 0.5, z: 0, visibility: 1 }
  debug.draw(null, lms, 30, 'found')
  const arcCall = calls.find((c) => c[0] === 'arc')
  assert(arcCall !== undefined, `mirror=${mirror}: debug draw should call arc`)
  const expectedX = mirror ? W - 0.3 * W : 0.3 * W
  assert(Math.abs(arcCall[1] - expectedX) < 1e-6,
    `mirror=${mirror}: skeleton x should be ${expectedX}, got ${arcCall[1]}`)

  // 3) Garment flips identically: translate moves to the (mirrored) pivot.
  garment.draw(
    {
      x: 100,
      y: 100,
      width: 50,
      height: 100,
      rotation: 0,
      opacity: 1,
      estimated: false,
      pivotX: 150,
      pivotY: 100,
      shoulderOx: 25,
      shoulderOy: 50,
      clipY: null,
    },
    { width: 50, height: 50 }
  )
  const translateCall = calls.find((c) => c[0] === 'translate')
  assert(translateCall !== undefined, `mirror=${mirror}: garment draw should call translate`)
  const expectedPx = mirror ? W - 150 : 150
  assert(
    Math.abs(translateCall[1] - expectedPx) < 1e-6,
    `mirror=${mirror}: garment translate x should be ${expectedPx}, got ${translateCall[1]}`
  )
  assert(
    Math.abs(translateCall[2] - 100) < 1e-6,
    `mirror=${mirror}: garment translate y should be 100, got ${translateCall[2]}`
  )

  console.log(`mirror=${mirror}: PASS`)
}

rmSync(dir, { recursive: true })
console.log(`\nAll ${pass} mirroring consistency assertions passed.`)
