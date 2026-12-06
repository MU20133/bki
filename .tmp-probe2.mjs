import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { createCanvas, DOMMatrix, Path2D } from '@napi-rs/canvas'
import fs from 'node:fs'

globalThis.DOMMatrix = DOMMatrix
globalThis.Path2D = Path2D

const data = new Uint8Array(fs.readFileSync(process.argv[2]))
const doc = await pdfjs.getDocument({ data, useSystemFonts: true, disableFontFace: true }).promise
const page = await doc.getPage(1)
const ops = await page.getOperatorList()
const vp = page.getViewport({ scale: 0.2 })
const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height))
await page.render({ canvas, viewport: vp }).promise
console.log('render ok', canvas.width, canvas.height)
for (const [id, obj] of page.objs) {
  if (obj && typeof obj === 'object' && 'width' in obj) console.log('obj', id, obj.width, obj.height, obj.kind, obj.data?.length)
}
console.log('commonObjs')
for (const [id, obj] of page.commonObjs) if (obj && typeof obj === 'object' && 'width' in obj) console.log('common', id, obj.width, obj.height, obj.kind)
console.log('text sample')
const tc = await page.getTextContent()
console.log(tc.items.slice(0,3))
// inspect constructPath raw
for (let i=0;i<ops.fnArray.length;i++) if (ops.fnArray[i]===pdfjs.OPS.constructPath) { console.log('cp', ops.argsArray[i]); break }
