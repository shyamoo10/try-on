// Setup script for MediaPipe assets.
// Copies the wasm loader + binary from node_modules into public/mediapipe/,
// and downloads pose_landmarker_lite.task from Google's official storage if missing.
// Run: node scripts/setup-mediapipe.mjs (also runs automatically on npm install via postinstall)

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')
const NODE_MODULES = path.resolve(ROOT, 'node_modules')
const PUBLIC = path.resolve(ROOT, 'public', 'mediapipe')

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task'

const WASM_FILES = [
  'vision_wasm_module_internal.js',
  'vision_wasm_module_internal.wasm',
]

async function download(url, dest) {
  const res = await fetch(url)
  if (!res.ok) {
    throw new Error(`Failed to download ${url}: ${res.status} ${res.statusText}`)
  }
  const buf = Buffer.from(await res.arrayBuffer())
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, buf)
  console.log(`Downloaded ${url} -> ${dest} (${(buf.length / 1024).toFixed(1)} KB)`)
}

async function main() {
  fs.mkdirSync(PUBLIC, { recursive: true })

  // Copy wasm files from node_modules
  for (const file of WASM_FILES) {
    const src = path.resolve(NODE_MODULES, '@mediapipe', 'tasks-vision', 'wasm', file)
    const dest = path.resolve(PUBLIC, file)
    if (!fs.existsSync(src)) {
      console.error(`Missing source file: ${src}`)
      process.exit(1)
    }
    fs.copyFileSync(src, dest)
    console.log(`Copied ${src} -> ${dest} (${(fs.statSync(dest).size / 1024).toFixed(1)} KB)`)
  }

  // Download model if missing
  const modelDest = path.resolve(PUBLIC, 'pose_landmarker_lite.task')
  if (!fs.existsSync(modelDest)) {
    console.log('Model not found, downloading from Google storage...')
    await download(MODEL_URL, modelDest)
  } else {
    console.log(`Model already present: ${modelDest} (${(fs.statSync(modelDest).size / 1024).toFixed(1)} KB)`)
  }

  console.log('\nMediaPipe assets ready in public/mediapipe/')
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
