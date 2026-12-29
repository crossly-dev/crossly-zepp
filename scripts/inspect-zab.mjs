// Lists what `zeus build` produced in dist/, so CI proves the package is real. Zero dependencies.
// A .zab is a ZIP archive; this reads its central directory and prints every entry with its size.

import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'

function entries(buffer) {
  // End of central directory record: signature 0x06054b50, searched from the end.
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
    const size = buffer.readUInt32LE(offset + 24)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    list.push({ name: buffer.toString('utf8', offset + 46, offset + 46 + nameLength), size })
    offset += 46 + nameLength + extraLength + commentLength
  }
  return list
}

const dist = 'dist'
const packages = readdirSync(dist).filter((name) => name.endsWith('.zab'))
if (packages.length === 0) {
  console.error('zeus build produced no .zab file in dist/')
  process.exit(1)
}
for (const name of packages) {
  const path = join(dist, name)
  const list = entries(readFileSync(path))
  console.log(name + '  ' + statSync(path).size + ' bytes, ' + list.length + ' entries')
  for (const entry of list) console.log('  ' + String(entry.size).padStart(8) + '  ' + entry.name)
  if (list.length === 0) {
    console.error(name + ' is empty')
    process.exit(1)
  }
}
