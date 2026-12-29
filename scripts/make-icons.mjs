// Derives every icon the app needs from the Crossly brand mark. Zero dependencies: plain Node (zlib only).
//
//   node scripts/make-icons.mjs            write the icons
//   node scripts/make-icons.mjs --check    render again and fail if the committed files differ (CI runs this)
//
// Source: brand/crossly-icon-512.png (a copy of https://crossly.net/icon-512.png).
//
// Zepp OS rules (docs.zepp.com/docs/guides/faq/icon-faq and /docs/designs/visual/icons):
//   - the icon on the watch is 248 x 248: a 240 px circle with a 4 px transparent safe zone on every side
//   - the icon for the App Store is 240 x 240: the same circle with no margin
//   - a perfect circle, no transparent areas inside it, and no black or near black background plate
// The Crossly mark is a dark rounded square, so it is placed on a white circle, fully inside it.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deflateSync, inflateSync } from 'node:zlib'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE = join(root, 'brand', 'crossly-icon-512.png')

/** Output files: size of the square image, margin around the circle. */
const OUTPUTS = [
  { path: 'assets/common.r/icon.png', size: 248, margin: 4 },
  { path: 'assets/common.s/icon.png', size: 248, margin: 4 },
  { path: 'store/icon-240.png', size: 240, margin: 0 },
]

/** The mark's width as a share of the circle's diameter. Its corners then stay inside the circle. */
const MARK_SCALE = 0.66
const PLATE = [255, 255, 255]
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

// ---- PNG decode (8 bit, not interlaced; grey, RGB, palette, grey+alpha, RGBA) ----

function paeth(a, b, c) {
  const p = a + b - c
  const pa = Math.abs(p - a)
  const pb = Math.abs(p - b)
  const pc = Math.abs(p - c)
  if (pa <= pb && pa <= pc) return a
  return pb <= pc ? b : c
}

export function decodePng(file) {
  if (!file.subarray(0, 8).equals(SIGNATURE)) throw new Error('not a PNG file')
  let offset = 8
  let header = null
  let palette = null
  let transparency = null
  const data = []
  while (offset < file.length) {
    const length = file.readUInt32BE(offset)
    const type = file.toString('latin1', offset + 4, offset + 8)
    const body = file.subarray(offset + 8, offset + 8 + length)
    if (type === 'IHDR') {
      header = {
        width: body.readUInt32BE(0),
        height: body.readUInt32BE(4),
        depth: body[8],
        colorType: body[9],
        interlace: body[12],
      }
    } else if (type === 'PLTE') palette = body
    else if (type === 'tRNS') transparency = body
    else if (type === 'IDAT') data.push(body)
    else if (type === 'IEND') break
    offset += 12 + length
  }
  if (!header) throw new Error('PNG without a header')
  if (header.depth !== 8 || header.interlace !== 0) throw new Error('only 8 bit, non interlaced PNG is supported')
  const channels = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[header.colorType]
  if (!channels) throw new Error('unsupported PNG color type ' + header.colorType)

  const { width, height } = header
  const stride = width * channels
  const raw = inflateSync(Buffer.concat(data))
  const pixels = Buffer.alloc(height * stride)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const line = y * (stride + 1) + 1
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? pixels[y * stride + x - channels] : 0
      const up = y > 0 ? pixels[(y - 1) * stride + x] : 0
      const upLeft = y > 0 && x >= channels ? pixels[(y - 1) * stride + x - channels] : 0
      let value = raw[line + x]
      if (filter === 1) value += left
      else if (filter === 2) value += up
      else if (filter === 3) value += (left + up) >> 1
      else if (filter === 4) value += paeth(left, up, upLeft)
      pixels[y * stride + x] = value & 0xff
    }
  }

  const rgba = Buffer.alloc(width * height * 4)
  for (let i = 0; i < width * height; i++) {
    let r
    let g
    let b
    let a = 255
    if (header.colorType === 0) {
      r = g = b = pixels[i]
    } else if (header.colorType === 2) {
      r = pixels[i * 3]
      g = pixels[i * 3 + 1]
      b = pixels[i * 3 + 2]
    } else if (header.colorType === 3) {
      const index = pixels[i]
      r = palette[index * 3]
      g = palette[index * 3 + 1]
      b = palette[index * 3 + 2]
      if (transparency && index < transparency.length) a = transparency[index]
    } else if (header.colorType === 4) {
      r = g = b = pixels[i * 2]
      a = pixels[i * 2 + 1]
    } else {
      r = pixels[i * 4]
      g = pixels[i * 4 + 1]
      b = pixels[i * 4 + 2]
      a = pixels[i * 4 + 3]
    }
    rgba[i * 4] = r
    rgba[i * 4 + 1] = g
    rgba[i * 4 + 2] = b
    rgba[i * 4 + 3] = a
  }
  return { width, height, rgba }
}

// ---- PNG encode (RGBA, filter 0) ----

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buffer) {
  let c = 0xffffffff
  for (let i = 0; i < buffer.length; i++) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, body) {
  const out = Buffer.alloc(12 + body.length)
  out.writeUInt32BE(body.length, 0)
  out.write(type, 4, 'latin1')
  body.copy(out, 8)
  out.writeUInt32BE(crc32(out.subarray(4, 8 + body.length)), 8 + body.length)
  return out
}

export function encodePng(image) {
  const { width, height, rgba } = image
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8
  header[9] = 6
  const raw = Buffer.alloc(height * (width * 4 + 1))
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    SIGNATURE,
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// ---- drawing ----

/** The box around the mark: every pixel that is neither transparent nor (nearly) white. */
function markBounds(image) {
  let left = image.width
  let top = image.height
  let right = -1
  let bottom = -1
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const i = (y * image.width + x) * 4
      const visible = image.rgba[i + 3] > 128
      const white = image.rgba[i] > 235 && image.rgba[i + 1] > 235 && image.rgba[i + 2] > 235
      if (!visible || white) continue
      if (x < left) left = x
      if (x > right) right = x
      if (y < top) top = y
      if (y > bottom) bottom = y
    }
  }
  if (right < left) throw new Error('the source image has no mark')
  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

/** The average color of a source rectangle (premultiplied), as [r, g, b, a] in 0..255. */
function sampleArea(image, x0, y0, x1, y1) {
  let r = 0
  let g = 0
  let b = 0
  let a = 0
  let weight = 0
  const startY = Math.max(0, Math.floor(y0))
  const endY = Math.min(image.height, Math.ceil(y1))
  const startX = Math.max(0, Math.floor(x0))
  const endX = Math.min(image.width, Math.ceil(x1))
  for (let y = startY; y < endY; y++) {
    const wy = Math.min(y + 1, y1) - Math.max(y, y0)
    if (wy <= 0) continue
    for (let x = startX; x < endX; x++) {
      const wx = Math.min(x + 1, x1) - Math.max(x, x0)
      if (wx <= 0) continue
      const i = (y * image.width + x) * 4
      const w = wx * wy
      const alpha = image.rgba[i + 3] / 255
      r += image.rgba[i] * alpha * w
      g += image.rgba[i + 1] * alpha * w
      b += image.rgba[i + 2] * alpha * w
      a += alpha * w
      weight += w
    }
  }
  if (weight === 0 || a === 0) return [0, 0, 0, 0]
  return [r / a, g / a, b / a, (a / weight) * 255]
}

/** How much of the pixel at (x, y) lies inside the circle, 0..1, from a 4 x 4 grid of samples. */
function circleCoverage(x, y, center, radius) {
  let inside = 0
  for (let sy = 0; sy < 4; sy++) {
    for (let sx = 0; sx < 4; sx++) {
      const dx = x + (sx + 0.5) / 4 - center
      const dy = y + (sy + 0.5) / 4 - center
      if (dx * dx + dy * dy <= radius * radius) inside++
    }
  }
  return inside / 16
}

export function renderIcon(source, size, margin) {
  const bounds = markBounds(source)
  const diameter = size - margin * 2
  const center = size / 2
  const radius = diameter / 2
  const markSize = diameter * MARK_SCALE
  const scale = Math.max(bounds.width, bounds.height) / markSize
  const markLeft = center - bounds.width / scale / 2
  const markTop = center - bounds.height / scale / 2

  const rgba = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const coverage = circleCoverage(x, y, center, radius)
      if (coverage === 0) continue
      let [r, g, b] = PLATE
      const sx0 = bounds.left + (x - markLeft) * scale
      const sy0 = bounds.top + (y - markTop) * scale
      const inMark =
        sx0 + scale > bounds.left &&
        sy0 + scale > bounds.top &&
        sx0 < bounds.left + bounds.width &&
        sy0 < bounds.top + bounds.height
      if (inMark) {
        const sample = sampleArea(
          source,
          Math.max(sx0, bounds.left),
          Math.max(sy0, bounds.top),
          Math.min(sx0 + scale, bounds.left + bounds.width),
          Math.min(sy0 + scale, bounds.top + bounds.height),
        )
        const alpha = sample[3] / 255
        r = sample[0] * alpha + r * (1 - alpha)
        g = sample[1] * alpha + g * (1 - alpha)
        b = sample[2] * alpha + b * (1 - alpha)
      }
      const i = (y * size + x) * 4
      rgba[i] = Math.round(r)
      rgba[i + 1] = Math.round(g)
      rgba[i + 2] = Math.round(b)
      rgba[i + 3] = Math.round(coverage * 255)
    }
  }
  return { width: size, height: size, rgba }
}

// ---- command line ----

function main() {
  const check = process.argv.includes('--check')
  const source = decodePng(readFileSync(SOURCE))
  let failed = false
  for (const output of OUTPUTS) {
    const image = renderIcon(source, output.size, output.margin)
    const target = join(root, output.path)
    if (check) {
      let committed
      try {
        committed = decodePng(readFileSync(target))
      } catch (e) {
        console.error('missing or unreadable: ' + output.path)
        failed = true
        continue
      }
      const same =
        committed.width === image.width && committed.height === image.height && committed.rgba.equals(image.rgba)
      console.log((same ? 'ok       ' : 'DIFFERENT ') + output.path + ' ' + committed.width + 'x' + committed.height)
      if (!same) failed = true
    } else {
      mkdirSync(dirname(target), { recursive: true })
      writeFileSync(target, encodePng(image))
      console.log('wrote ' + output.path + ' ' + image.width + 'x' + image.height)
    }
  }
  if (failed) {
    console.error('Icons are out of date. Run: node scripts/make-icons.mjs')
    process.exit(1)
  }
}

if (process.argv[1] && process.argv[1].split('\\').join('/').endsWith('scripts/make-icons.mjs')) main()
