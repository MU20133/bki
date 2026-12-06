import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import fs from 'node:fs'

const file = process.argv[2]
const data = new Uint8Array(fs.readFileSync(file))
const doc = await pdfjs.getDocument({ data, useSystemFonts: true }).promise
console.log('pages', doc.numPages)
const page = await doc.getPage(1)
const ops = await page.getOperatorList()
console.log('OPS keys sample', Object.keys(pdfjs.OPS).slice(0, 5))
const counts = new Map()
for (const fn of ops.fnArray) counts.set(fn, (counts.get(fn) ?? 0) + 1)
const nameOf = (n) => Object.entries(pdfjs.OPS).filter(([, v]) => v === n).map(([k]) => k).join('|')
for (const [fn, n] of [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(nameOf(fn), n)
for (let i = 0; i < ops.fnArray.length; i++) {
  const fn = ops.fnArray[i]
  const name = nameOf(fn)
  if (/paintImage|constructPath|transform|save|restore/.test(name)) {
    const a = ops.argsArray[i]
    console.log('op', i, name, Array.isArray(a) ? a.map((x) => Array.isArray(x) ? `[${x.length}]` : typeof x === 'object' ? (x && x.constructor?.name) : String(x).slice(0, 40)) : a)
    if (/paintImage/.test(name)) {
      const objId = a?.[0]
      if (typeof objId === 'string') {
        try {
          const img = page.objs.get(objId)
          console.log('  image obj', objId, img && Object.keys(img), img?.width, img?.height, img?.kind, img?.data?.length)
        } catch (e) { console.log('  objs.get error', e.message) }
      }
    }
  }
}
const tc = await page.getTextContent()
console.log('text items', tc.items.length)
for (const it of tc.items.slice(0, 12)) {
  console.log(JSON.stringify({ str: it.str, transform: it.transform, width: it.width, height: it.height }))
}
