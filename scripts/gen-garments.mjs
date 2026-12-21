import { createWriteStream, mkdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { deflateRawSync } from 'node:zlib'

// node:zlib doesn't export crc32; compute manually below.
function crc32Buf(buf) {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]
    for (let j = 0; j < 8; j++) {
      crc = crc & 1 ? (0xedb88320 ^ (crc >>> 1)) : crc >>> 1
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function wrU32(buf, off, v) {
  buf[off] = (v >>> 24) & 0xff
  buf[off + 1] = (v >>> 16) & 0xff
  buf[off + 2] = (v >>> 8) & 0xff
  buf[off + 3] = v & 0xff
}

function chunk(type, data) {
  const len = data.length
  const b = Buffer.alloc(4 + len + 4 + 4)
  wrU32(b, 0, len)
  b.write(type, 4, 'ascii')
  data.copy(b, 8)
  const crcData = Buffer.concat([Buffer.from(type, 'ascii'), data])
  wrU32(b, 8 + len, crc32Buf(crcData))
  return b
}

function png(width, height, px) {
  // px: function(x, y) => [r,g,b,a]
  const stride = width * 4
  const rows = []
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + stride)
    row[0] = 0 // filter none
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = px(x, y)
      const o = 1 + x * 4
      row[o] = r
      row[o + 1] = g
      row[o + 2] = b
      row[o + 3] = a
    }
    rows.push(row)
  }
  const raw = Buffer.concat(rows)
  const idat = deflateRawSync(raw)

  const ihdr = Buffer.alloc(13)
  wrU32(ihdr, 0, width)
  wrU32(ihdr, 4, height)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const parts = [sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]
  return Buffer.concat(parts)
}

const outDir = join(process.cwd(), 'demo', 'garments')
mkdirSync(outDir, { recursive: true })

const W = 220
const H = 260
const cx = W / 2

const garments = {
  top: (x, y) => {
    // cropped t-shirt: torso + short sleeves, transparent above neck
    const inBody = Math.abs(x - cx) < 70 && y > 60 && y < 200
    const inSleeve = (x < cx - 40 || x > cx + 40) && y > 75 && y < 125
    if (inBody || inSleeve) return [255, 107, 107, 230] // coral
    return [0, 0, 0, 0]
  },
  tee: (x, y) => {
    const inBody = Math.abs(x - cx) < 75 && y > 50 && y < 220
    const inSleeve = (x < cx - 50 || x > cx + 50) && y > 70 && y < 130
    if (inBody || inSleeve) return [255, 183, 77, 235] // orange
    return [0, 0, 0, 0]
  },
  dress: (x, y) => {
    const inBody = Math.abs(x - cx) < 70 && y > 55 && y < 250
    const flare = Math.abs(x - cx) < 95 && y > 180 && y < 250
    if (inBody || flare) return [168, 85, 247, 225] // violet
    return [0, 0, 0, 0]
  },
  jeans: (x, y) => {
    const leftLeg = x > cx - 55 && x < cx - 5 && y > 110 && y < 255
    const rightLeg = x > cx + 5 && x < cx + 55 && y > 110 && y < 255
    const waist = Math.abs(x - cx) < 60 && y > 90 && y < 115
    if (leftLeg || rightLeg || waist) return [59, 130, 246, 220] // blue
    return [0, 0, 0, 0]
  },
  jacket: (x, y) => {
    const body = Math.abs(x - cx) < 80 && y > 55 && y < 210
    const sleeve = (x < cx - 55 || x > cx + 55) && y > 65 && y < 150
    if (body || sleeve) return [75, 85, 99, 225] // gray
    return [0, 0, 0, 0]
  },
}

for (const [name, px] of Object.entries(garments)) {
  const buf = png(W, H, px)
  createWriteStream(join(outDir, `${name}.png`)).end(buf)
  console.log('wrote demo/garments/' + name + '.png')
}
