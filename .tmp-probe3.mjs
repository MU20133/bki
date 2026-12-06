import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { Path2D } from '@napi-rs/canvas'
globalThis.Path2D = Path2D
import { createCanvas } from '@napi-rs/canvas'
import fs from 'node:fs'

const data = new Uint8Array(fs.readFileSync(process.argv[2]))
console.log('loading')
const doc = await pdfjs.getDocument({ data, useSystemFonts: true, disableFontFace: true }).promise
console.log('loaded', doc.numPages)
const page = await doc.getPage(1)
const vp = page.getViewport({ scale: 0.2 })
const canvas = createCanvas(Math.ceil(vp.width), Math.ceil(vp.height))
const ctx = canvas.getContext('2d')
console.log('rendering', canvas.width, canvas.height)
const task = page.render({ canvasContext: ctx, viewport: vp })
await task.promise
console.log('rendered')
