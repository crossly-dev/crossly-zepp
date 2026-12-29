// A minimal ZIP reader (central directory, stored and deflated entries). Zero dependencies.

import { inflateRawSync } from 'node:zlib'

/** The entries of a ZIP archive held in a buffer: [{ name, size, read() }]. */
export function unzip(buffer) {
  let end = -1
  for (let i = buffer.length - 22; i >= 0 && i >= buffer.length - 65557; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      end = i
      break
    }
  }
  if (end === -1) throw new Error('not a ZIP archive')
  const count = buffer.readUInt16LE(end + 10)
  let offset = buffer.readUInt32LE(end + 16)
  const list = []
  for (let i = 0; i < count; i++) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) throw new Error('bad ZIP directory entry')
    const method = buffer.readUInt16LE(offset + 10)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const size = buffer.readUInt32LE(offset + 24)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.toString('utf8', offset + 46, offset + 46 + nameLength)
    list.push({
      name,
      size,
      read() {
        const start = localOffset + 30 + buffer.readUInt16LE(localOffset + 26) + buffer.readUInt16LE(localOffset + 28)
        const data = buffer.subarray(start, start + compressedSize)
        if (method === 0) return data
        if (method === 8) return inflateRawSync(data)
        throw new Error('unsupported ZIP compression method ' + method + ' for ' + name)
      },
    })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return list
}

export function isZip(buffer) {
  return buffer.length > 4 && buffer.readUInt32LE(0) === 0x04034b50
}

/** One file out of an archive inside an archive, as text; null when it is not there. */
export function innerText(outerBuffer, archiveName, fileName) {
  const archive = unzip(outerBuffer).find((entry) => entry.name === archiveName)
  const file = archive ? unzip(archive.read()).find((entry) => entry.name === fileName) : null
  return file ? file.read().toString('utf8') : null
}
