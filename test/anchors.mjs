import { buildSync } from 'esbuild'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'tryon-anchor-test-'))
const entry = join(dir, 'entry.mjs')
writeFileSync(
  entry,
  `export { computePlacement } from '${join(process.cwd(), 'src/overlay/garmentPlacement.ts').replace(/\\/g, '/')}'\n`
)

const out = buildSync({
  entryPoints: [entry],
  write: false,
  format: 'esm',
  bundle: true,
  target: 'node18',
  logLevel: 'silent',
})
const file = join(dir, 'placement.mjs')
writeFileSync(file, out.outputFiles[0].text)
const mod = await import('file://' + file)
const { computePlacement } = mod

const W = 640
const H = 480
const videoSize = { width: W, height: H }
const imageSize = { width: 220, height: 260 }
const anchor = {}
const anchors = { shoulderY: 0.12, shoulderSpan: 0.9, hemY: 1.0 }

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

// Test 1: upright shoulders, default anchors.
// l11 at x=200, l12 at x=100 (person facing camera), y=100 both.
// pivot=(150,100), shoulderW=100, rotation=0.
// scale=(100*1.08)/(0.9*220)=108/198=0.54545...
// width=220*scale=120, height=260*scale=141.818
// shoulderOx=60, shoulderOy=0.12*260*scale=17.018
// x=150-60=90, y=100-17.018=82.982
// clipY=null (no hips)
{
  const landmarks = buildLandmarks([
    [11, 200, 100, 1],
    [12, 100, 100, 1],
  ])
  const p = computePlacement(landmarks, 'top', anchor, videoSize, imageSize, anchors, 1.08)
  assert(p !== null, 'placement should not be null')
  assert(Math.abs(p.rotation) < 0.01, `rotation expected 0 got ${p.rotation}`)
  assert(Math.abs(p.width - 120) < 1, `width expected 120 got ${p.width}`)
  assert(Math.abs(p.height - 141.818) < 0.5, `height expected ~141.8 got ${p.height}`)
  assert(Math.abs(p.x - 90) < 1, `x expected 90 got ${p.x}`)
  assert(Math.abs(p.y - 82.982) < 0.5, `y expected ~83 got ${p.y}`)
  assert(Math.abs(p.pivotX - 150) < 1, `pivotX expected 150 got ${p.pivotX}`)
  assert(Math.abs(p.pivotY - 100) < 1, `pivotY expected 100 got ${p.pivotY}`)
  assert(Math.abs(p.shoulderOx - 60) < 1, `shoulderOx expected 60 got ${p.shoulderOx}`)
  assert(Math.abs(p.shoulderOy - 17.018) < 0.5, `shoulderOy expected ~17 got ${p.shoulderOy}`)
  assert(p.clipY === null, `clipY expected null got ${p.clipY}`)
  assert(p.estimated === false, 'anchor placement should not be estimated')
  console.log('Test 1 (upright, default anchors) PASS')
}

// Test 2: tilted shoulders -> rotation ~ 45 deg.
// l11 (200,200), l12 (100,100): smaller x is l12 at (100,100), larger x is l11 at (200,200).
// rotation = atan2(200-100, 200-100) = pi/4
{
  const landmarks = buildLandmarks([
    [11, 200, 200, 1],
    [12, 100, 100, 1],
  ])
  const p = computePlacement(landmarks, 'top', anchor, videoSize, imageSize, anchors, 1.08)
  assert(p !== null, 'placement should not be null')
  const expected = Math.PI / 4
  assert(Math.abs(p.rotation - expected) < 0.01, `rotation expected ${expected} got ${p.rotation}`)
  assert(p.pivotX === 150, `pivotX expected 150 got ${p.pivotX}`)
  assert(p.pivotY === 150, `pivotY expected 150 got ${p.pivotY}`)
  console.log('Test 2 (tilted ~45 deg) PASS')
}

// Test 3: clipping when hem below hip line + hemOffset.
// hips at y=150 (hipMidY=150), hemOffset=0 -> hipLine=150.
// hemScreenY = 100 + (1.0-0.12)*260*0.5454 = 100+124.8 = 224.8 > 150 -> clipY=150.
{
  const landmarks = buildLandmarks([
    [11, 200, 100, 1],
    [12, 100, 100, 1],
    [23, 100, 150, 1],
    [24, 200, 150, 1],
  ])
  const p = computePlacement(landmarks, 'top', anchor, videoSize, imageSize, anchors, 1.08)
  assert(p !== null, 'placement should not be null')
  assert(p.clipY !== null, 'clipY should be set when hem below hip line')
  assert(Math.abs(p.clipY - 150) < 1, `clipY expected 150 got ${p.clipY}`)
  console.log('Test 3 (clip at hip line) PASS')
}

// Test 4: no clipping when hem above hip line.
// hips at y=400 -> hipLine=400, hemScreenY=224.8 < 400 -> clipY=null.
{
  const landmarks = buildLandmarks([
    [11, 200, 100, 1],
    [12, 100, 100, 1],
    [23, 100, 400, 1],
    [24, 200, 400, 1],
  ])
  const p = computePlacement(landmarks, 'top', anchor, videoSize, imageSize, anchors, 1.08)
  assert(p !== null, 'placement should not be null')
  assert(p.clipY === null, `clipY expected null when hem above hip line, got ${p.clipY}`)
  console.log('Test 4 (no clip) PASS')
}

// Test 5: fit factor changes width.
// fitFactor=1.0 -> width = 100/0.9 = 111.11
{
  const landmarks = buildLandmarks([
    [11, 200, 100, 1],
    [12, 100, 100, 1],
  ])
  const p = computePlacement(landmarks, 'top', anchor, videoSize, imageSize, anchors, 1.0)
  assert(p !== null, 'placement should not be null')
  assert(Math.abs(p.width - 111.11) < 0.5, `width expected ~111.1 for fit=1.0 got ${p.width}`)
  const p2 = computePlacement(landmarks, 'top', anchor, videoSize, imageSize, anchors, 1.08)
  assert(p2.width > p.width, 'higher fit factor should give wider garment')
  console.log('Test 5 (fit factor scales width) PASS')
}

// Test 6: defaults applied when anchors undefined.
{
  const landmarks = buildLandmarks([
    [11, 200, 100, 1],
    [12, 100, 100, 1],
  ])
  const p = computePlacement(landmarks, 'top', anchor, videoSize, imageSize)
  assert(p !== null, 'placement should not be null with default anchors')
  assert(Math.abs(p.width - 120) < 1, `width expected 120 with defaults got ${p.width}`)
  console.log('Test 6 (default anchors when undefined) PASS')
}

rmSync(dir, { recursive: true })
console.log(`\nAll ${pass} anchor math assertions across 6 tests passed.`)
