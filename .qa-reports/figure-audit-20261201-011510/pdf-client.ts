'use client'

import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist'
import { classifyPalette, extractSwatches, hexToRgb } from './color'
import { FIGURE_CANDIDATE_LIMIT } from './section-structure'
import { cleanPageText, isSubjectRelated, normalize } from './text'
import { DEFAULT_LAYOUT, MAX_SOURCE_BYTES, MAX_SOURCE_PAGES, type DesignLayout, type DesignSpec, type Figure, type ParsedPdf } from './types'

// pdfjs-dist v6 uses Map.getOrInsertComputed, which older browsers lack; the worker file carries the same shim.
type MapShim = { has(k: unknown): boolean; set(k: unknown, v: unknown): unknown; get(k: unknown): unknown; getOrInsert?: unknown; getOrInsertComputed?: unknown }
for (const C of [Map, WeakMap] as unknown as { prototype: MapShim }[]) {
  C.prototype.getOrInsertComputed ??= function (this: MapShim, k: unknown, f: (k: unknown) => unknown) {
    if (!this.has(k)) this.set(k, f(k))
    return this.get(k)
  }
  C.prototype.getOrInsert ??= function (this: MapShim, k: unknown, v: unknown) {
    if (!this.has(k)) this.set(k, v)
    return this.get(k)
  }
}

let pdfjsPromise: Promise<typeof import('pdfjs-dist')> | null = null

function getPdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import('pdfjs-dist').then((mod) => {
      mod.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
      return mod
    })
  }
  return pdfjsPromise
}

const docCache = new WeakMap<File, Promise<PDFDocumentProxy>>()

function openPdf(file: File) {
  if (file.size > MAX_SOURCE_BYTES) throw new Error(`Source file exceeds the ${Math.round(MAX_SOURCE_BYTES / 1024 / 1024)} MB limit`)
  let doc = docCache.get(file)
  if (!doc) {
    doc = (async () => {
      const pdfjs = await getPdfjs()
      const data = new Uint8Array(await file.arrayBuffer())
      return pdfjs.getDocument({ data, cMapUrl: '/cmaps/', cMapPacked: true, standardFontDataUrl: '/standard_fonts/' }).promise
    })()
    docCache.set(file, doc)
  }
  return doc
}

const IMAGE_OPS_KEYS = ['paintImageXObject', 'paintInlineImageXObject', 'paintImageXObjectRepeat', 'paintImageMaskXObject', 'paintXObject'] as const

export async function parsePdf(file: File, onProgress?: (done: number, total: number) => void): Promise<ParsedPdf> {
  const pdfjs = await getPdfjs()
  const doc = await openPdf(file)
  const imageOps = new Set(IMAGE_OPS_KEYS.map((k) => pdfjs.OPS[k]))
  const pages: ParsedPdf['pages'] = []
  const total = Math.min(doc.numPages, MAX_SOURCE_PAGES)
  for (let i = 1; i <= total; i++) {
    const page = await doc.getPage(i)
    const content = await page.getTextContent()
    const text = cleanPageText(
      content.items
        .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
        .join(''),
    )
    const ops = await page.getOperatorList()
    const vectorPaths = ops.fnArray.filter((fn) => fn === pdfjs.OPS.constructPath).length
    const hasRaster = ops.fnArray.some((fn) => imageOps.has(fn))
    const hasImages = hasRaster || vectorPaths >= 8
    const [, vy0, , vy1] = page.view
    const cut = vy0 + (vy1 - vy0) * 0.14
    const foot = cleanPageText(
      content.items
        .map((item) => ('str' in item && item.transform[5] < cut ? item.str : ''))
        .join(' '),
    )
    pages.push({ page: i, text, hasImages, foot })
    onProgress?.(i, total)
  }
  return { name: file.name, pageCount: total, pages }
}

function cleanFontName(name: string) {
  return name
    .replace(/^[A-Z]{6}\+/, '')
    .replace(/[-,](Bold|Italic|Regular|Medium|Light|Semibold|SemiBold|Black|Oblique|BoldItalic|MT|PS).*$/i, '')
    .replace(/(PSMT|MT)$/, '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .trim()
}

async function detectPdfFonts(doc: PDFDocumentProxy) {
  const page = await doc.getPage(1)
  const content = await page.getTextContent()
  await page.getOperatorList()
  const sizeByFont = new Map<string, number>()
  for (const item of content.items) {
    if (!('fontName' in item)) continue
    const size = Math.abs(item.transform[0]) || Math.abs(item.transform[3])
    sizeByFont.set(item.fontName, Math.max(sizeByFont.get(item.fontName) ?? 0, size))
  }
  const named: { name: string; size: number }[] = []
  for (const [loadedName, size] of sizeByFont) {
    let name = content.styles[loadedName]?.fontFamily ?? ''
    try {
      if (page.commonObjs.has(loadedName)) {
        const font = page.commonObjs.get(loadedName) as { name?: string }
        if (font?.name) name = font.name
      }
    } catch {
      // font object not resolved; keep the generic family
    }
    const clean = cleanFontName(name)
    if (clean && !/^(sans-serif|serif|monospace)$/i.test(clean)) named.push({ name: clean, size })
  }
  const unique = [...new Map(named.map((n) => [n.name, n])).values()].sort((a, b) => b.size - a.size)
  return unique.map((u) => u.name)
}

const clampRounded = (value: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, value)))

type TextItem = { str: string; x: number; y: number; width: number; size: number }

function textItems(content: Awaited<ReturnType<PDFPageProxy['getTextContent']>>): TextItem[] {
  const items: TextItem[] = []
  for (const item of content.items) {
    if (!('str' in item) || !item.str.trim()) continue
    items.push({
      str: item.str,
      x: item.transform[4],
      y: item.transform[5],
      width: (item as { width?: number }).width ?? item.str.length * 6,
      size: Math.abs(item.transform[0]) || Math.abs(item.transform[3]),
    })
  }
  return items
}

/** Read the type scale and page geometry from the sample itself instead of imposing a template. */
async function detectLayout(page: PDFPageProxy, headerText = '', tailText = ''): Promise<DesignLayout> {
  const items = textItems(await page.getTextContent())
  const [vx0, vy0, vx1, vy1] = page.view
  const height = vy1 - vy0
  const ptToMm = 25.4 / 72
  const ptToPx = 96 / 72
  if (items.length === 0) return DEFAULT_LAYOUT

  const topBand = vy1 - height * 0.12
  const bottomBand = vy0 + height * 0.14
  const inHeader = (item: TextItem) => Boolean(headerText.trim()) && item.y >= topBand
  const inFooter = (item: TextItem) => Boolean(tailText.trim()) && item.y <= bottomBand
  const body = items.filter((item) => !inHeader(item) && !inFooter(item))
  const bounds = body.length ? body : items

  const sizes = bounds.map((item) => item.size).filter((size) => size > 0).sort((a, b) => a - b)
  if (sizes.length === 0) return DEFAULT_LAYOUT
  const orderedY = [...new Set(items.map((item) => Math.round(item.y)))].sort((a, b) => b - a)
  const ascendingY = [...orderedY].reverse()
  const headerMm =
    orderedY.length > 1 && headerText.trim()
      ? clampRounded((orderedY[0] - (orderedY.find((y, i) => i > 0 && orderedY[0] - y > 24) ?? orderedY[1])) * ptToMm, 4, 48)
      : 0
  const footerMm =
    ascendingY.length > 1 && tailText.trim()
      ? clampRounded(((ascendingY.find((y, i) => i > 0 && y - ascendingY[0] > 24) ?? ascendingY[1]) - ascendingY[0]) * ptToMm, 4, 48)
      : 0

  return {
    headingFontPx: clampRounded(sizes[sizes.length - 1] * ptToPx, 8, 96),
    bodyFontPx: clampRounded(sizes[Math.floor(sizes.length / 2)] * ptToPx, 8, 96),
    captionFontPx: clampRounded(sizes[Math.floor(sizes.length / 6)] * ptToPx, 8, 96),
    marginTopMm: clampRounded((vy1 - Math.max(...bounds.map((i) => i.y))) * ptToMm, 0, 140),
    marginRightMm: clampRounded((vx1 - Math.max(...bounds.map((i) => i.x + i.width))) * ptToMm, 0, 140),
    marginBottomMm: clampRounded((Math.min(...bounds.map((i) => i.y)) - vy0) * ptToMm, 0, 140),
    marginLeftMm: clampRounded((Math.min(...bounds.map((i) => i.x)) - vx0) * ptToMm, 0, 140),
    headerMm,
    footerMm,
  }
}

/** Image-only sample: derive the sheet geometry from the ink bounding box instead of using defaults. */
function detectImageLayout(canvas: HTMLCanvasElement, swatches: string[]): DesignLayout {
  const ctx = canvas.getContext('2d')
  if (!ctx || swatches.length === 0) return DEFAULT_LAYOUT
  const [paperR, paperG, paperB] = hexToRgb(swatches[0])
  const { width, height } = canvas
  const data = ctx.getImageData(0, 0, width, height).data
  let minX = width, maxX = 0, minY = height, maxY = 0
  const rows = new Uint32Array(height)
  for (let y = 0; y < height; y += 2) {
    for (let x = 0; x < width; x += 2) {
      const k = (y * width + x) * 4
      if (Math.abs(data[k] - paperR) + Math.abs(data[k + 1] - paperG) + Math.abs(data[k + 2] - paperB) < 60) continue
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      rows[y]++
    }
  }
  if (maxX <= minX || maxY <= minY) return DEFAULT_LAYOUT
  const runs: number[] = []
  let start = -1
  for (let y = 0; y <= height; y++) {
    if (y < height && rows[y] >= 2) {
      if (start < 0) start = y
    } else if (start >= 0) {
      if (y - start >= 3) runs.push(y - start)
      start = -1
    }
  }
  runs.sort((a, b) => a - b)
  const toCssPx = (px: number) => Math.max(8, Math.round(px * (794 / width)))
  const typical = runs[Math.floor(runs.length / 2)] ?? 18
  return {
    headingFontPx: toCssPx((runs[runs.length - 1] ?? typical) * 0.9),
    bodyFontPx: toCssPx(typical * 0.85),
    captionFontPx: toCssPx((runs[0] ?? typical) * 0.8),
    marginTopMm: clampRounded((minY / height) * 297, 0, 140),
    marginRightMm: clampRounded(((width - maxX) / width) * 210, 0, 140),
    marginBottomMm: clampRounded(((height - maxY) / height) * 297, 0, 140),
    marginLeftMm: clampRounded((minX / width) * 210, 0, 140),
    headerMm: 0,
    footerMm: 0,
  }
}

async function renderPage(doc: PDFDocumentProxy, pageNumber: number, scale: number, recordImages = false) {
  const page = await doc.getPage(pageNumber)
  const viewport = page.getViewport({ scale })
  const canvas = document.createElement('canvas')
  canvas.width = Math.floor(viewport.width)
  canvas.height = Math.floor(viewport.height)
  await page.render({ canvas, viewport, recordImages }).promise
  return { canvas, page }
}

function pixelsFromImage(file: File) {
  return new Promise<{ data: Uint8ClampedArray; canvas: HTMLCanvasElement; img: HTMLImageElement }>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const scale = Math.min(1, 600 / Math.max(img.width, img.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.width * scale))
      canvas.height = Math.max(1, Math.round(img.height * scale))
      const ctx = canvas.getContext('2d')
      if (!ctx) return reject(new Error('Canvas unavailable'))
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(url)
      resolve({ data: ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas, img })
    }
    img.onerror = () => reject(new Error('Could not read the design image'))
    img.src = url
  })
}

export async function analyzeDesign(file: File): Promise<DesignSpec> {
  let data: Uint8ClampedArray
  let fonts: string[] = []
  let tail = ''
  let logo = ''
  let headerText = ''
  let layout: DesignLayout = DEFAULT_LAYOUT
  let imageCanvas: HTMLCanvasElement | null = null
  if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
    const doc = await openPdf(file)
    const { canvas, page } = await renderPage(doc, 1, 0.8)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas unavailable')
    data = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    fonts = await detectPdfFonts(doc)
    const content = await page.getTextContent()
    const [, vy0, , vy1] = page.view
    const cut = vy0 + (vy1 - vy0) * 0.14
    const topCut = vy0 + (vy1 - vy0) * 0.88
    tail = content.items.map((it) => ('str' in it && it.transform[5] < cut ? it.str.trim() : '')).filter(Boolean).join(' ')
    headerText = content.items.map((it) => ('str' in it && it.transform[5] > topCut ? it.str.trim() : '')).filter(Boolean).join(' ')
    layout = await detectLayout(page, headerText, tail)
    logo = await findLogo(canvas, 0.8, page, null).catch(() => '')
  } else {
    const px = await pixelsFromImage(file)
    data = px.data
    imageCanvas = px.canvas
    logo = await findLogo(px.canvas, 1, null, px.img).catch(() => '')
  }
  const owner = tail
    .split(/\s*[Ã‚Â·|Ã¢â‚¬Â¢]\s*/)
    .filter((s) => s && !/\bref/i.test(s) && !/^\d+$/.test(s))
    .join(' Ã‚Â· ')
  const swatches = extractSwatches(data)
  if (!swatches.length) throw new Error('Could not read the colors of the design sample')
  if (imageCanvas) layout = detectImageLayout(imageCanvas, swatches)
  return {
    footer: { logo, owner, detectedOwner: owner },
    sourceName: file.name,
    palette: classifyPalette(swatches),
    swatches,
    headingFont: fonts[0] ?? 'Georgia',
    bodyFont: fonts[1] ?? fonts[0] ?? 'Helvetica',
    detectedFonts: fonts,
    layout,
    headerText,
  }
}

type FigureRegion = { x: number; y: number; w: number; h: number }

function cropCanvas(source: HTMLCanvasElement, region: FigureRegion) {
  const crop = document.createElement('canvas')
  crop.width = region.w
  crop.height = region.h
  crop.getContext('2d')?.drawImage(source, region.x, region.y, region.w, region.h, 0, 0, region.w, region.h)
  return crop
}

function sameRegion(a: FigureRegion, b: FigureRegion) {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x))
  const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
  return (ix * iy) / Math.min(a.w * a.h, b.w * b.h) > 0.55
}

/** High-DPI canvas snapshots of image XObjects and vector drawings, trimmed to the drawn artwork. */
export async function extractFigures(
  file: File,
  reference: 1 | 2,
  pages: { page: number; text: string }[],
  max = 40,
  background = '#FFFFFF',
  subjectTerms: string[] = [],
): Promise<Figure[]> {
  void subjectTerms
  const doc = await openPdf(file)
  const pdfjs = await getPdfjs()
  const bg = /^#[0-9a-f]{6}$/i.test(background)
    ? [
        Number.parseInt(background.slice(1, 3), 16),
        Number.parseInt(background.slice(3, 5), 16),
        Number.parseInt(background.slice(5, 7), 16),
      ]
    : [255, 255, 255]
  const isInk = (r: number, g: number, b: number) =>
    Math.abs(r - bg[0]) + Math.abs(g - bg[1]) + Math.abs(b - bg[2]) > 60
  const figures: Figure[] = []

  for (const { page: pageNumber, text } of pages) {
    if (figures.length >= max) break
    if (pageNumber < 1 || pageNumber > doc.numPages) continue
    if (doc.numPages > 20 && pageNumber <= 12) continue

    const cleanTxt = cleanPageText(text)
    // Agent Rule 1: If OCR/digital text extracted substantial prose (>220 chars), it is a text page—do NOT insert as an image
    if (cleanTxt.length > 220) continue

    const pageObj = await doc.getPage(pageNumber)
    const scale = 2.2
    const { canvas } = await renderPage(doc, pageNumber, scale, false)
    const W = canvas.width
    const H = canvas.height

    const maskCanvas = document.createElement('canvas')
    maskCanvas.width = W
    maskCanvas.height = H
    const mctx = maskCanvas.getContext('2d')!
    mctx.drawImage(canvas, 0, 0)

    const viewport = pageObj.getViewport({ scale })
    const textContent = await pageObj.getTextContent()
    mctx.fillStyle = background
    for (const item of textContent.items) {
      if (!('str' in item) || !item.str.trim()) continue
      const m = pdfjs.Util.transform(viewport.transform, item.transform)
      const th = Math.abs(item.height || 10) * scale
      mctx.fillRect(m.at(4)! - 3, m.at(5)! - th - 3, item.width * scale + 6, th + 8)
    }

    const leftGuard = Math.floor(W * 0.07)
    const rightGuard = Math.floor(W * 0.93)
    const topGuard = Math.floor(H * 0.06)
    const bottomGuard = Math.floor(H * 0.92)
    const px = mctx.getImageData(0, 0, W, H).data

    // Detect text-heavy scanned pages (many thin horizontal text bands with low color variance)
    let thinTextRows = 0
    let chromaPixels = 0
    let minX = rightGuard, maxX = leftGuard, minY = bottomGuard, maxY = topGuard
    let totalInk = 0

    for (let y = topGuard; y < bottomGuard; y += 4) {
      let rowInk = 0
      let rowChroma = 0
      for (let x = leftGuard; x < rightGuard; x += 4) {
        const k = (y * W + x) * 4
        const r = px.at(k)!, g = px.at(k + 1)!, b = px.at(k + 2)!
        if (isInk(r, g, b)) {
          rowInk++
          totalInk++
          if (x < minX) minX = x
          if (x > maxX) maxX = x
          if (y < minY) minY = y
          if (y > maxY) maxY = y
          if (Math.max(r, g, b) - Math.min(r, g, b) > 32) {
            rowChroma++
            chromaPixels++
          }
        }
      }
      if (rowInk > 12 && rowChroma < 2) thinTextRows++
    }

    const sampledArea = Math.max(1, ((rightGuard - leftGuard) / 4) * ((bottomGuard - topGuard) / 4))
    const chromaRatio = chromaPixels / sampledArea
    // Reject monochrome scanned note pages where text rows dominate over clinical/anatomical illustration pixels
    if (textContent.items.length < 6 && chromaRatio < 0.045 && thinTextRows > 35) continue
    if (totalInk < 180 || maxX <= minX + 140 || maxY <= minY + 100) continue

    // Auto-Trim clean borders around the pure clinical/anatomical illustration
    const pad = 10
    const rx = Math.max(leftGuard, minX - pad)
    const ry = Math.max(topGuard, minY - pad)
    const rw = Math.min(rightGuard - rx, (maxX - minX) + pad * 2)
    const rh = Math.min(bottomGuard - ry, (maxY - minY) + pad * 2)

    const crop = cropCanvas(canvas, { x: rx, y: ry, w: rw, h: rh })
    const context = cleanTxt.slice(0, 1200) || `Clinical & Anatomical Visual — Reference ${reference}, Page ${pageNumber}`

    figures.push({
      id: `R${reference}-FIG-${String(figures.length + 1).padStart(3, '0')}-P${pageNumber}`,
      reference,
      page: pageNumber,
      dataUrl: crop.toDataURL('image/png'),
      width: crop.width,
      height: crop.height,
      context,
    })
  }

  return figures
}
export async function renderPageJpeg(file: File, pageNumber: number, scale = 2) {
  const doc = await openPdf(file)
  const { canvas } = await renderPage(doc, pageNumber, scale)
  return canvas.toDataURL('image/jpeg', 0.8)
}

/** Footer logo: the drawn (non-text) mark in the bottom 14% of the design sample, cropped at high resolution. */
async function findLogo(
  cv: HTMLCanvasElement,
  scale: number,
  page: PDFPageProxy | null,
  img: HTMLImageElement | null,
): Promise<string> {
  const W = cv.width
  const H = cv.height
  const y0 = Math.floor(H * 0.86)
  const h = H - y0
  if (h < 8) return ''
  const bp = cv.getContext('2d')!.getImageData(2, H - 3, 1, 1).data
  const an = document.createElement('canvas')
  an.width = W
  an.height = H
  const g = an.getContext('2d')!
  g.drawImage(cv, 0, 0)
  g.fillStyle = `rgb(${bp[0]},${bp[1]},${bp[2]})`
  if (page) {
    const pdfjs = await getPdfjs()
    const vp = page.getViewport({ scale })
    for (const it of (await page.getTextContent()).items) {
      if (!('str' in it)) continue
      const m = pdfjs.Util.transform(vp.transform, it.transform)
      const th = Math.abs(it.height || 10) * scale
      g.fillRect(m[4] - 2, m[5] - th - 2, it.width * scale + 4, th + 6)
    }
  }
  const d = g.getImageData(0, y0, W, h).data
  const ink = (x: number, y: number) => {
    const i = (y * W + x) * 4
    return Math.abs(d[i] - bp[0]) + Math.abs(d[i + 1] - bp[1]) + Math.abs(d[i + 2] - bp[2]) > 60
  }
  const col = new Array<number>(W).fill(0)
  for (let y = 0; y < h; y++) for (let x = 0; x < W; x++) if (ink(x, y)) col[x]++
  const groups: [number, number][] = []
  let s = -1
  let gap = 0
  for (let x = 0; x <= W; x++) {
    if (x < W && col[x] >= 5) {
      if (s < 0) s = x
      gap = 0
    } else if (s >= 0 && (++gap > 10 || x === W)) {
      groups.push([s, x - gap])
      s = -1
    }
  }
  const gr = groups.find(([a, b]) => b - a >= 14 && b - a <= W * 0.45)
  if (!gr) return ''
  const rows: boolean[] = []
  for (let y = 0; y < h; y++) {
    let n = 0
    for (let x = gr[0]; x <= gr[1]; x++) if (ink(x, y)) n++
    rows.push(n >= 2)
  }
  const runs: [number, number][] = []
  let rs = -1
  let rg = 0
  for (let y = 0; y <= h; y++) {
    if (y < h && rows[y]) {
      if (rs < 0) rs = y
      rg = 0
    } else if (rs >= 0 && (++rg > 1 || y === h)) {
      runs.push([rs, y - rg])
      rs = -1
    }
  }
  const keep = runs.filter((r) => r[1] - r[0] >= 4) // thin runs are divider rules, not the logo
  if (keep.length === 0) return ''
  const ya = keep[0][0]
  const yb = keep[keep.length - 1][1]
  if (yb - ya < (page ? 10 : Math.max(14, h * 0.5))) return ''
  const fx0 = Math.max(0, gr[0] - 1) / W
  const fx1 = Math.min(W, gr[1] + 2) / W
  const fy0 = Math.max(0, y0 + ya - 1) / H
  const fy1 = Math.min(H, y0 + yb + 2) / H
  let src: CanvasImageSource = cv
  let sw = W
  let sh = H
  if (page) {
    const hv = page.getViewport({ scale: 3 })
    const hc = document.createElement('canvas')
    hc.width = Math.floor(hv.width)
    hc.height = Math.floor(hv.height)
    await page.render({ canvas: hc, viewport: hv }).promise
    src = hc
    sw = hc.width
    sh = hc.height
  } else if (img) {
    src = img
    sw = img.naturalWidth
    sh = img.naturalHeight
  }
  const w = Math.round((fx1 - fx0) * sw)
  const hh = Math.round((fy1 - fy0) * sh)
  const out = document.createElement('canvas')
  out.width = w
  out.height = hh
  out.getContext('2d')!.drawImage(src, fx0 * sw, fy0 * sh, w, hh, 0, 0, w, hh)
  return out.toDataURL('image/png')
}

export function extractExactR1Citation(pages: { text: string }[]): string | undefined {
  for (const pg of pages) {
    const lines = pg.text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    for (const line of lines) {
      const m = line.match(/Reference:\s*(.+)$/i)
      if (m && m[1]) {
        const cleaned = m[1]
          .replace(/T\s*O\s*P\s*I\s*C[\s\S]*$/i, '')
          .replace(/@DRUG_EXPLORATION[\s\S]*$/i, '')
          .replace(/TELEGRAM[\s\S]*$/i, '')
          .replace(/\s+\d{1,3}\s*$/, '')
          .trim()
        if (cleaned.length >= 10 && !/\.pdf\b/i.test(cleaned)) {
          return cleaned
        }
      }
    }
  }
  return undefined
}

export async function extractR1FooterBarcode(file: File): Promise<string | undefined> {
  try {
    const doc = await openPdf(file)
    const maxCheck = Math.min(3, doc.numPages)
    for (let p = 1; p <= maxCheck; p++) {
      const { canvas } = await renderPage(doc, p, 2.2, false)
      const W = canvas.width
      const H = canvas.height
      // Scan bottom-right footer zone (x: 70%..98%, y: 85%..99%)
      const rx = Math.floor(W * 0.70)
      const ry = Math.floor(H * 0.85)
      const rw = Math.floor(W * 0.28)
      const rh = Math.floor(H * 0.14)
      const crop = cropCanvas(canvas, { x: rx, y: ry, w: rw, h: rh })
      const ctx = crop.getContext('2d')
      if (!ctx) continue
      const img = ctx.getImageData(0, 0, crop.width, crop.height).data

      // Find tight bounding box of green/dark QR pixels inside footer zone
      let minX = crop.width, minY = crop.height, maxX = 0, maxY = 0, inkPixels = 0
      for (let y = 0; y < crop.height; y++) {
        for (let x = 0; x < crop.width; x++) {
          const idx = (y * crop.width + x) * 4
          const r = img[idx], g = img[idx + 1], b = img[idx + 2], a = img[idx + 3]
          if (a > 128 && (r < 235 || g < 235 || b < 235)) {
            inkPixels++
            if (x < minX) minX = x
            if (y < minY) minY = y
            if (x > maxX) maxX = x
            if (y > maxY) maxY = y
          }
        }
      }

      if (inkPixels > 120 && maxX > minX + 20 && maxY > minY + 20) {
        const pad = 4
        const tight = cropCanvas(crop, {
          x: Math.max(0, minX - pad),
          y: Math.max(0, minY - pad),
          w: Math.min(crop.width - Math.max(0, minX - pad), maxX - minX + pad * 2),
          h: Math.min(crop.height - Math.max(0, minY - pad), maxY - minY + pad * 2),
        })
        return tight.toDataURL('image/png')
      }
    }
    return undefined
  } catch {
    return undefined
  }
}








