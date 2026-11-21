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

const IMAGE_OPS_KEYS = ['paintImageXObject', 'paintInlineImageXObject', 'paintImageXObjectRepeat'] as const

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
    .split(/\s*[·|•]\s*/)
    .filter((s) => s && !/\bref/i.test(s) && !/^\d+$/.test(s))
    .join(' · ')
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
  max = FIGURE_CANDIDATE_LIMIT,
  background = '#FFFFFF',
  subjectTerms: string[] = [],
): Promise<Figure[]> {
  const doc = await openPdf(file)
  const pdfjs = await getPdfjs()
  const figures: Figure[] = []
  const regions = new Map<number, FigureRegion[]>()
  const signatures = new Set<string>()
  const paper = hexToRgb(background)
  const imageOps = new Set(IMAGE_OPS_KEYS.map((key) => pdfjs.OPS[key]))
  const isInk = (r: number, g: number, b: number) =>
    Math.abs(r - paper[0]) + Math.abs(g - paper[1]) + Math.abs(b - paper[2]) > 60

  const add = (pageNumber: number, context: string, canvas: HTMLCanvasElement, region: FigureRegion) => {
    if (region.w < 360 || region.h < 220 || region.x < 0 || region.y < 0) return
    if (region.x + region.w > canvas.width + 1 || region.y + region.h > canvas.height + 1) return
    // Running heads, footers, divider rules and full-page background scans are page furniture.
    if (region.y < canvas.height * 0.1 || region.y + region.h > canvas.height * 0.85) return
    if (region.w > canvas.width * 0.94 && region.h < canvas.height * 0.18) return
    if (region.w > canvas.width * 0.92 && region.h > canvas.height * 0.82) return
    if (subjectTerms.length > 0 && !isSubjectRelated(context, subjectTerms)) return
    const signature = `${normalize(context).slice(0, 120)}:${Math.round(region.w / 10)}x${Math.round(region.h / 10)}:${Math.round((region.y / canvas.height) * 20)}`
    if (signatures.has(signature)) return
    const existing = regions.get(pageNumber) ?? []
    if (existing.some((other) => sameRegion(other, region))) return
    existing.push(region)
    regions.set(pageNumber, existing)
    signatures.add(signature)
    const crop = cropCanvas(canvas, region)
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

  for (const { page: pageNumber, text } of pages) {
    if (figures.length >= max) break
    const context = text.slice(0, 500)
    if (subjectTerms.length > 0 && !isSubjectRelated(context, subjectTerms)) continue
    const ops = await (await doc.getPage(pageNumber)).getOperatorList()
    const hasRaster = ops.fnArray.some((fn) => imageOps.has(fn))
    const vectorPaths = ops.fnArray.filter((fn) => fn === pdfjs.OPS.constructPath).length
    if (!hasRaster && vectorPaths < 4) continue

    const scale = hasRaster ? 6 : 5
    const { canvas, page } = await renderPage(doc, pageNumber, scale, hasRaster)

    // Image XObjects: pdfjs records three normalised corners for every painted image.
    const coords = page.imageCoordinates as ArrayLike<number> | null
    if (coords && coords.length >= 6) {
      for (let i = 0; i + 5 < coords.length && figures.length < max; i += 6) {
        const xs = [coords[i], coords[i + 2], coords[i + 4]]
        const ys = [coords[i + 1], coords[i + 3], coords[i + 5]]
        const left = Math.floor(Math.max(0, Math.min(...xs)) * canvas.width)
        const top = Math.floor(Math.max(0, Math.min(...ys)) * canvas.height)
        const width = Math.round((Math.min(1, Math.max(...xs)) - Math.max(0, Math.min(...xs))) * canvas.width)
        const height = Math.round((Math.min(1, Math.max(...ys)) - Math.max(0, Math.min(...ys))) * canvas.height)
        add(pageNumber, context, canvas, { x: left, y: top, w: width, h: height })
      }
    }

    // Vector charts, tables and flowcharts: isolate every drawn band, then keep nearby text labels in the crop.
    if (vectorPaths >= 4 && figures.length < max) {
      const viewport = page.getViewport({ scale })
      const probe = document.createElement('canvas')
      probe.width = canvas.width
      probe.height = canvas.height
      const g = probe.getContext('2d')
      if (g) {
        g.drawImage(canvas, 0, 0)
        g.fillStyle = background
        const textBoxes: FigureRegion[] = []
        for (const item of (await page.getTextContent()).items) {
          if (!('str' in item)) continue
          const m = pdfjs.Util.transform(viewport.transform, item.transform)
          const th = Math.abs(item.height || 10) * scale
          const box = { x: m[4] - 3, y: m[5] - th - 3, w: item.width * scale + 6, h: th + 9 }
          textBoxes.push(box)
          g.fillRect(box.x, box.y, box.w, box.h)
        }
        const px = g.getImageData(0, 0, probe.width, probe.height).data
        const bandTop = Math.floor(probe.height * 0.1)
        const bandBottom = Math.floor(probe.height * 0.85)
        const rows = new Uint32Array(probe.height)
        for (let y = bandTop; y < bandBottom; y += 2) {
          for (let x = 0; x < probe.width; x += 2) {
            const k = (y * probe.width + x) * 4
            if (isInk(px[k], px[k + 1], px[k + 2])) rows[y]++
          }
        }
        const bands: { start: number; end: number }[] = []
        let runStart = -1
        for (let y = bandTop; y < bandBottom; y++) {
          if (rows[y] >= 2) {
            if (runStart < 0) runStart = y
          } else if (runStart >= 0) {
            if (y - runStart >= 120) bands.push({ start: runStart, end: y })
            runStart = -1
          }
        }
        if (runStart >= 0 && bandBottom - runStart >= 120) bands.push({ start: runStart, end: bandBottom })
        const pad = Math.max(16, Math.round(3.5 * scale))
        for (const band of bands) {
          if (figures.length >= max) break
          let y0 = Math.max(0, band.start - pad)
          let y1 = Math.min(probe.height, band.end + pad)
          let x0 = probe.width
          let x1 = 0
          for (let y = y0; y < y1; y += 2) {
            for (let x = 0; x < probe.width; x += 2) {
              const k = (y * probe.width + x) * 4
              if (!isInk(px[k], px[k + 1], px[k + 2])) continue
              if (x < x0) x0 = x
              if (x > x1) x1 = x
            }
          }
          if (x1 <= x0) continue
          for (let pass = 0; pass < 2; pass++) {
            for (const box of textBoxes) {
              const bx1 = box.x + box.w
              const by1 = box.y + box.h
              if (by1 < y0 - pad * 2 || box.y > y1 + pad * 2) continue
              if (bx1 < x0 - pad * 4 || box.x > x1 + pad * 4) continue
              y0 = Math.max(0, Math.min(y0, box.y - pad))
              y1 = Math.min(probe.height, Math.max(y1, by1 + pad))
              x0 = Math.max(0, Math.min(x0, box.x - pad))
              x1 = Math.min(probe.width, Math.max(x1, bx1 + pad))
            }
          }
          add(pageNumber, context, canvas, { x: x0, y: y0, w: x1 - x0, h: y1 - y0 })
        }
      }
    }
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
