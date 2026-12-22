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

function buildLandmarks(entries) {
  const landmarks = Array(33).fill(lm(0, 0, 0))
  for (const [idx, x, y, vis] of entries) {
    landmarks[idx] = lm(x, y, vis)
  }
  return landmarks
}

let pass = 0
function assert(cond, msg) {
  if (!cond) throw new Error('FAIL: ' + msg)
  pass++
}

// Test 1: upright shoulders, person facing camera (11 at larger x than 12).
// rotation should be ~ 0, not ~ 180 (upside down).
{
  const landmarks = buildLandmarks([
    [11, 200, 100, 1], // left shoulder (larger image x)
    [12, 100, 100, 1], // right shoulder (smaller image x)
  ])
  const p = computePlacement(landmarks, 'top', anchor, size)
  assert(p !== null, 'top placement should not be null')
  assert(Math.abs(p.width - 135) < 1, `width expected 135 got ${p.width}`)
  assert(Math.abs(p.rotation) < 0.01, `rotation expected ~0 got ${p.rotation}`)
  assert(Math.abs(p.x - 82.5) < 1, `x expected 82.5 got ${p.x}`)
  // Legacy fallback centers the image on the shoulder midpoint:
  // y = pivotY - height/2 = 100 - 152/2 = 24.
  assert(Math.abs(p.y - 24) < 1, `y expected 24 got ${p.y}`)
  assert(p.estimated === true, `top without hips should be estimated`)
  console.log('Test 1 (upright shoulders, 11 at larger x) PASS')
}

// Test 2: swapped landmark order yields same rotation (~ 0)
{
  const landmarks = buildLandmarks([
    [11, 100, 100, 1], // left shoulder (smaller image x)
    [12, 200, 100, 1], // right shoulder (larger image x)
  ])
  const p = computePlacement(landmarks, 'top', anchor, size)
  assert(p !== null, 'placement should not be null')
  assert(Math.abs(p.rotation) < 0.01, `rotation expected ~0 got ${p.rotation}`)
  console.log('Test 2 (swapped order, still upright) PASS')
}

// Test 3: tilted shoulder line (~ 45 degrees)
{
  const landmarks = buildLandmarks([
    [11, 200, 200, 1], // left shoulder, lower right
    [12, 100, 100, 1], // right shoulder, upper left
  ])
  const p = computePlacement(landmarks, 'top', anchor, size)
  assert(p !== null, 'tilted placement should not be null')
  const expected = Math.PI / 4
  assert(Math.abs(p.rotation - expected) < 0.01, `tilted rotation expected ${expected} got ${p.rotation}`)
  assert(Math.abs(p.rotation) <= Math.PI / 2, `rotation ${p.rotation} exceeds 90 deg`)
  console.log('Test 3 (tilted line ~45 deg) PASS')
}

// Test 4: normal poses never exceed 90 degrees
{
  const cases = [
    [[11, 200, 100, 1], [12, 100, 100, 1]], // level
    [[11, 200, 150, 1], [12, 100, 100, 1]], // slight tilt
    [[11, 300, 200, 1], [12, 100, 100, 1]], // steeper tilt (~37 deg)
    [[11, 200, 300, 1], [12, 100, 100, 1]], // steep tilt (~63 deg)
  ]
  for (const entries of cases) {
    const landmarks = buildLandmarks(entries)
    const p = computePlacement(landmarks, 'top', anchor, size)
    assert(p !== null, 'placement should not be null')
    assert(Math.abs(p.rotation) <= Math.PI / 2, `rotation ${p.rotation} exceeds 90 deg for ${JSON.stringify(entries)}`)
  }
  console.log('Test 4 (rotation never exceeds 90 deg) PASS')
}

// Test 5: dress to knees
{
  const landmarks = buildLandmarks([
    [11, 200, 100, 1],
    [12, 100, 100, 1],
    [25, 100, 400, 1], // left knee
    [26, 200, 400, 1], // right knee
  ])
  const pd = computePlacement(landmarks, 'dress', anchor, size)
  assert(pd !== null, 'dress placement should not be null')
  assert(pd.height > 200, `dress height expected >200 got ${pd.height}`)
  assert(pd.estimated === false, 'dress with knees should not be estimated')
  console.log('Test 5 (dress to knees) PASS')
}

// Test 6: bottom requires hips -> null without hips
{
  const landmarks = buildLandmarks([
    [11, 200, 100, 1],
    [12, 100, 100, 1],
  ])
  const pb = computePlacement(landmarks, 'bottom', anchor, size)
  assert(pb === null, `bottom without hips should be null, got ${JSON.stringify(pb)}`)
  console.log('Test 6 (bottom requires hips) PASS')
}

// Test 7: low visibility shoulders -> opacity 0
{
  const landmarks = buildLandmarks([
    [11, 200, 100, 0.4],
    [12, 100, 100, 0.4],
  ])
  const plow = computePlacement(landmarks, 'top', anchor, size)
  assert(plow !== null, 'low-vis placement should not be null')
  assert(plow.opacity === 0, `low visibility opacity expected 0 got ${plow.opacity}`)
  console.log('Test 7 (low visibility opacity 0) PASS')
}

// Test 8: below detect threshold -> null
{
  const landmarks = buildLandmarks([
    [11, 200, 100, 0.2],
    [12, 100, 100, 0.2],
  ])
  const pnone = computePlacement(landmarks, 'top', anchor, size)
  assert(pnone === null, `undetectable shoulders should be null, got ${JSON.stringify(pnone)}`)
  console.log('Test 8 (undetectable -> null) PASS')
}

rmSync(dir, { recursive: true })
console.log(`\nAll ${pass} assertions across 8 computePlacement tests passed.`)
