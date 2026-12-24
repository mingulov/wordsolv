import { inflateSync } from 'node:zlib'
import type { Raster } from '../src/tiles'

/** Decodes the kind of PNG that a browser's screenshot is: 8 bits per channel, RGB or RGBA, not interlaced. */
export function decodePng(file: Buffer): Raster {
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20)
  const channels = { 2: 3, 6: 4 }[file[25]]
  if (file[24] !== 8 || !channels || file[28] !== 0) throw new Error('unsupported kind of PNG')
  const parts: Buffer[] = []
  for (let at = 8; at < file.length; ) {
    const size = file.readUInt32BE(at)
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + size))
    at += size + 12
  }
  const raw = inflateSync(Buffer.concat(parts)), line = width * channels
  const px = new Uint8Array(line * height), data = new Uint8ClampedArray(width * height * 4).fill(255)
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (line + 1)]
    for (let x = 0; x < line; x++) {
      const i = y * line + x
      const left = x >= channels ? px[i - channels] : 0, up = y ? px[i - line] : 0, corner = y && x >= channels ? px[i - line - channels] : 0
      const p = left + up - corner, [a, b, c] = [Math.abs(p - left), Math.abs(p - up), Math.abs(p - corner)]
      const guess = [0, left, up, (left + up) >> 1, a <= b && a <= c ? left : b <= c ? up : corner][filter]
      px[i] = raw[y * (line + 1) + 1 + x] + guess
    }
    for (let x = 0; x < width; x++) for (let k = 0; k < channels; k++) data[(y * width + x) * 4 + k] = px[y * line + x * channels + k]
  }
  return { width, height, data }
}
