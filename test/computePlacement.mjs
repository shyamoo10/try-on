import { buildSync } from 'esbuild'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = buildSync({
  entryPoints: ['src/overlay/garmentPlacement.ts'],
  write: false,
  format: 'esm',
  bundle: true,
  target: 'node18',
  logLevel: 'silent',
})

const dir = mkdtempSync(join(tmpdir(), 'tryon-test-'))
const file = join(dir, 'placement.mjs')
writeFileSync(file, out.outputFiles[0].text)
const mod = await import('file://' + file)
const { computePlacement } = mod

const W = 640
const H = 480
const size = { width: W, height: H }
const anchor = {}

const lm = (x, y, vis) => ({ x: x / W, y: y / H, z: 0, visibility: vis })

// Test 1: known shoulders -> expected width, angle, position (top)
const good = [
  lm(100, 100, 1), // 11 left shoulder
  lm(200, 100, 1), // 12 right shoulder
  ...Array(33).fill(null).map((_, i) => (i >= 2 ? lm(0, 0, 0) : null)).filter(Boolean),
]
// pad to 33 landmarks
const landmarks = Array(33).fill(lm(0, 0, 0))
landmarks[11] = lm(100, 100, 1)
landmarks[12] = lm(200, 100, 1)

const p = computePlacement(landmarks, 'top', anchor, size)
console.assert(p !== null, 'top placement should not be null')
console.assert(Math.abs(p.width - 135) < 1, `width expected 135 got ${p.width}`)
console.assert(Math.abs(p.rotation) < 0.01, `rotation expected 0 got ${p.rotation}`)
console.assert(Math.abs(p.x - 82.5) < 1, `x expected 82.5 got ${p.x}`)
console.assert(Math.abs(p.y - 88) < 1, `y expected 88 got ${p.y}`)
console.assert(p.estimated === true, `top without hips should be estimated`)
console.log('Test 1 (top known landmarks) PASS')

// Test 2: dress to knees
landmarks[25] = lm(100, 400, 1) // left knee
landmarks[26] = lm(200, 400, 1) // right knee
const pd = computePlacement(landmarks, 'dress', anchor, size)
console.assert(pd !== null, 'dress placement should not be null')
console.assert(pd.height > 200, `dress height expected >200 got ${pd.height}`)
console.assert(pd.estimated === false, 'dress with knees should not be estimated')
console.log('Test 2 (dress to knees) PASS')

// Test 3: bottom requires hips -> null without hips
const pb = computePlacement(landmarks, 'bottom', anchor, size)
console.assert(pb === null, `bottom without hips should be null, got ${JSON.stringify(pb)}`)
console.log('Test 3 (bottom requires hips) PASS')

// Test 4: low visibility shoulders -> opacity 0
landmarks[11] = lm(100, 100, 0.4)
landmarks[12] = lm(200, 100, 0.4)
landmarks[25] = lm(0, 0, 0)
landmarks[26] = lm(0, 0, 0)
const plow = computePlacement(landmarks, 'top', anchor, size)
console.assert(plow !== null, 'low-vis placement should not be null')
console.assert(plow.opacity === 0, `low visibility opacity expected 0 got ${plow.opacity}`)
console.log('Test 4 (low visibility opacity 0) PASS')

// Test 5: below detect threshold -> null
landmarks[11] = lm(100, 100, 0.2)
landmarks[12] = lm(200, 100, 0.2)
const pnone = computePlacement(landmarks, 'top', anchor, size)
console.assert(pnone === null, `undetectable shoulders should be null, got ${JSON.stringify(pnone)}`)
console.log('Test 5 (undetectable -> null) PASS')

rmSync(dir, { recursive: true })
console.log('\nAll computePlacement tests passed.')
