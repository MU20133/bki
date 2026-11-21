// Minimal ISO 9660 (Level 2 names) image writer — burnable to CD/DVD with any burner,
// and mountable on Windows, macOS and Linux. Long/Unicode names are sanitised to A-Z 0-9 _
// (the original names are kept in SOURCES/manifest.json).

const SECTOR = 2048

export type IsoEntry = { path: string; data: Uint8Array }

type Dir = { id: string; dirs: Map<string, Dir>; files: { id: string; data: Uint8Array }[]; parent?: Dir; lba: number; size: number; num: number }

const newDir = (id: string, parent?: Dir): Dir => ({ id, dirs: new Map(), files: [], parent, lba: 0, size: 0, num: 0 })
const clean = (s: string, max: number) => s.toUpperCase().replace(/[^A-Z0-9_]/g, '_').slice(0, max) || '_'
const ascii = (s: string) => Uint8Array.from(Array.from(s, (c) => c.charCodeAt(0) & 0x7f))

function fileId(name: string, taken: Set<string>) {
  const dot = name.lastIndexOf('.')
  const base = clean(dot > 0 ? name.slice(0, dot) : name, 26)
  const ext = dot > 0 ? clean(name.slice(dot + 1), 4) : ''
  let id = ext ? `${base}.${ext}` : `${base}.`
  for (let n = 1; taken.has(id); n++) id = `${base.slice(0, 22)}_${n}${ext ? '.' + ext : '.'}`
  taken.add(id)
  return `${id};1`
}

function both32(v: DataView, o: number, n: number) {
  v.setUint32(o, n, true)
  v.setUint32(o + 4, n, false)
}
function both16(v: DataView, o: number, n: number) {
  v.setUint16(o, n, true)
  v.setUint16(o + 2, n, false)
}
function dateField(d: Date) {
  const p = (n: number, w = 2) => String(n).padStart(w, '0')
  return ascii(`${p(d.getUTCFullYear(), 4)}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}00`)
}

function dirRecord(lba: number, size: number, isDir: boolean, id: Uint8Array, now: Date) {
  const len = 33 + id.length + (id.length % 2 === 0 ? 1 : 0)
  const b = new Uint8Array(len)
  const v = new DataView(b.buffer)
  b[0] = len
  both32(v, 2, lba)
  both32(v, 10, size)
  b[18] = now.getUTCFullYear() - 1900
  b[19] = now.getUTCMonth() + 1
  b[20] = now.getUTCDate()
  b[21] = now.getUTCHours()
  b[22] = now.getUTCMinutes()
  b[23] = now.getUTCSeconds()
  b[25] = isDir ? 2 : 0
  both16(v, 28, 1)
  b[32] = id.length
  b.set(id, 33)
  return b
}

const sectors = (bytes: number) => Math.max(1, Math.ceil(bytes / SECTOR))

export function buildIso(entries: IsoEntry[], volumeLabel: string): Blob {
  const now = new Date()
  const root = newDir('\0')
  const taken = new Map<Dir, Set<string>>()

  for (const e of entries) {
    const parts = e.path.split('/').filter(Boolean)
    const file = parts.pop()!
    let dir = root
    for (const part of parts) {
      const id = clean(part, 31)
      let next = dir.dirs.get(id)
      if (!next) {
        next = newDir(id, dir)
        dir.dirs.set(id, next)
      }
      dir = next
    }
    if (!taken.has(dir)) taken.set(dir, new Set())
    dir.files.push({ id: fileId(file, taken.get(dir)!), data: e.data })
  }

  // Breadth-first order (path table requires level order, then alphabetical within parent).
  const order: Dir[] = [root]
  for (let i = 0; i < order.length; i++) order.push(...[...order[i].dirs.values()].sort((a, b) => (a.id < b.id ? -1 : 1)))
  order.forEach((d, i) => (d.num = i + 1))
  root.parent = root

  const childrenSorted = (d: Dir) => ({
    dirs: [...d.dirs.values()].sort((a, b) => (a.id < b.id ? -1 : 1)),
    files: [...d.files].sort((a, b) => (a.id < b.id ? -1 : 1)),
  })

  // Sizes
  const dirSize = (d: Dir) => {
    const { dirs, files } = childrenSorted(d)
    const lens = [34, 34, ...dirs.map((x) => 33 + ascii(x.id).length + (ascii(x.id).length % 2 === 0 ? 1 : 0)), ...files.map((f) => 33 + f.id.length + (f.id.length % 2 === 0 ? 1 : 0))]
    let sectorsUsed = 1
    let fill = 0
    for (const l of lens) {
      if (fill + l > SECTOR) {
        sectorsUsed++
        fill = 0
      }
      fill += l
    }
    return sectorsUsed * SECTOR
  }
  order.forEach((d) => (d.size = dirSize(d)))

  const ptRecords = (be: boolean) => {
    const out: number[] = []
    for (const d of order) {
      const id = d === root ? Uint8Array.of(0) : ascii(d.id)
      const rec = new Uint8Array(8 + id.length + (id.length % 2))
      const v = new DataView(rec.buffer)
      rec[0] = id.length
      v.setUint32(2, d.lba, !be)
      v.setUint16(6, d.parent!.num, !be)
      rec.set(id, 8)
      out.push(...rec)
    }
    return Uint8Array.from(out)
  }
  const ptSize = ptRecords(false).length
  const ptSectors = sectors(ptSize)

  // Layout
  let cursor = 16 + 2 // PVD + terminator
  const lPath = cursor
  cursor += ptSectors
  const mPath = cursor
  cursor += ptSectors
  for (const d of order) {
    d.lba = cursor
    cursor += d.size / SECTOR
  }
  const fileLba = new Map<Uint8Array, number>()
  for (const d of order)
    for (const f of d.files) {
      fileLba.set(f.data, cursor)
      cursor += f.data.length === 0 ? 0 : sectors(f.data.length)
    }
  const totalSectors = cursor
  const image = new Uint8Array(totalSectors * SECTOR)
  const view = new DataView(image.buffer)

  // Primary volume descriptor
  const pvd = 16 * SECTOR
  image[pvd] = 1
  image.set(ascii('CD001'), pvd + 1)
  image[pvd + 6] = 1
  // Text fields are space-padded; reserved/unused ranges must stay zero.
  for (const [from, to] of [[8, 72], [190, 813]]) image.fill(0x20, pvd + from, pvd + to)
  image.set(ascii('BKI'), pvd + 8)
  image.set(ascii(clean(volumeLabel, 32)), pvd + 40)
  both32(view, pvd + 80, totalSectors)
  both16(view, pvd + 120, 1)
  both16(view, pvd + 124, 1)
  both16(view, pvd + 128, SECTOR)
  both32(view, pvd + 132, ptSize)
  view.setUint32(pvd + 140, lPath, true)
  view.setUint32(pvd + 148, mPath, false)
  image.set(dirRecord(root.lba, root.size, true, Uint8Array.of(0), now), pvd + 156)
  image.set(ascii('BKI'), pvd + 318)
  for (const off of [813, 830]) {
    image.set(dateField(now), pvd + off)
    image[pvd + off + 16] = 0
  }
  for (const off of [847, 864]) {
    image.set(ascii('0000000000000000'), pvd + off)
    image[pvd + off + 16] = 0
  }
  image[pvd + 881] = 1
  // Terminator
  image[17 * SECTOR] = 255
  image.set(ascii('CD001'), 17 * SECTOR + 1)
  image[17 * SECTOR + 6] = 1

  image.set(ptRecords(false), lPath * SECTOR)
  image.set(ptRecords(true), mPath * SECTOR)

  // Directories and files
  for (const d of order) {
    const { dirs, files } = childrenSorted(d)
    const records = [
      dirRecord(d.lba, d.size, true, Uint8Array.of(0), now),
      dirRecord(d.parent!.lba, d.parent!.size, true, Uint8Array.of(1), now),
      ...dirs.map((x) => dirRecord(x.lba, x.size, true, ascii(x.id), now)),
      ...files.map((f) => dirRecord(fileLba.get(f.data) ?? 0, f.data.length, false, ascii(f.id), now)),
    ]
    let pos = d.lba * SECTOR
    let fill = 0
    for (const r of records) {
      if (fill + r.length > SECTOR) {
        pos += SECTOR - fill
        fill = 0
      }
      image.set(r, pos)
      pos += r.length
      fill += r.length
    }
    for (const f of files) if (f.data.length) image.set(f.data, fileLba.get(f.data)! * SECTOR)
  }

  return new Blob([image], { type: 'application/x-iso9660-image' })
}
