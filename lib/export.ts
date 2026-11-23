'use client'

import JSZip from 'jszip'
import { buildIso } from './iso'
import { MAX_FIGURES } from './section-structure'
import { backgroundForPages, renderDocumentHtml, type RenderOptions } from './render-document'
import { cleanReferenceLine, isHandbookCitation, PRIMARY_ACADEMIC_REFERENCE } from './reference-sources'
import { clampPageCount, type ScanResult, type TestResult, type Verification } from './types'

export type ExportInput = RenderOptions & {
  subject: string
  verification: Verification
  scan: ScanResult
  tests: TestResult[]
  ref1File: File
  ref2File?: File
  designFile: File
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'publication'

// Disc-internal names stay ASCII (A-Z, 0-9, _) so every link survives burning to a DVD.
const discSafe = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 20) || 'file'

const dataUrlToBase64 = (url: string) => url.slice(url.indexOf(',') + 1)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/** A4 at 96 dpi; every sheet is captured at four times this density (384 dpi). */
const SHEET_PX = { width: 794, height: 1123 }
const CAPTURE_SCALE = 4
const A4_INCHES = { width: 8.2677165354, height: 11.6929133858 }

function complianceHtml(tests: TestResult[], title: string) {
  const counts = { pass: 0, warn: 0, fail: 0, na: 0 }
  tests.forEach((t) => counts[t.status]++)
  const rows = tests
    .map((t) => `<tr class="${t.status}"><td>${t.id}</td><td>${esc(t.category)}</td><td>${esc(t.name)}</td><td>${t.status.toUpperCase()}</td><td>${esc(t.detail)}</td></tr>`)
    .join('')
  return `<!doctype html><html><head><meta charset="utf-8"/><title>Compliance report</title><style>body{font-family:system-ui,sans-serif;margin:32px;color:#111}table{border-collapse:collapse;width:100%;font-size:14px}td,th{border:1px solid #ccc;padding:6px 8px;text-align:start}tr.pass td:nth-child(4){color:#0a7a3d}tr.warn td:nth-child(4){color:#a36100}tr.fail td:nth-child(4){color:#b3261e}tr.na td:nth-child(4){color:#777}</style></head><body><h1>Compliance report</h1><p>${esc(title)}</p><p>${tests.length} tests · ${counts.pass} pass · ${counts.warn} warn · ${counts.fail} fail · ${counts.na} n/a</p><table><thead><tr><th>ID</th><th>Category</th><th>Test</th><th>Result</th><th>Detail</th></tr></thead><tbody>${rows}</tbody></table></body></html>`
}

export async function buildDiscPackage(input: ExportInput) {
  const zip = new JSZip()
  const disc = zip.folder('DISC')!
  const slug = slugify(input.doc.title)
  const diskSlug = discSafe(input.doc.title)
  const figureName = (id: string) => `${discSafe(id)}.png`

  disc.file('AUTORUN.INF', `[autorun]\r\nopen=INDEX.HTML\r\nlabel=${input.doc.title.slice(0, 32)}\r\n`)

  const figuresFolder = disc.folder('FIGURES')!
  const includeR1 = input.includeR1 !== false
  const usedFigureIds = new Set(input.doc.sections.flatMap((section) => section.figureIds))
  const figures = input.figures
    .filter((figure) => usedFigureIds.has(figure.id) && (includeR1 || figure.reference === 2))
    .slice(0, MAX_FIGURES)
  for (const f of figures) figuresFolder.file(figureName(f.id), dataUrlToBase64(f.dataUrl), { base64: true })

  const pub = disc.folder('PUBLICATION')!
  pub.file('publication.html', renderDocumentHtml({ ...input, figures, figureSrc: (f) => `../FIGURES/${figureName(f.id)}` }))
  pub.file('standalone.html', renderDocumentHtml({ ...input, figures }))

  const report = disc.folder('REPORT')!
  report.file('compliance.html', complianceHtml(input.tests, input.doc.title))
  report.file('compliance.json', JSON.stringify(input.tests, null, 2))
  report.file('verification.json', JSON.stringify({ step1: input.verification, scan: { ...input.scan, ref1Hits: includeR1 ? input.scan.ref1Hits.map((h) => ({ page: h.page, score: h.score })) : [], ref2Hits: input.scan.ref2Hits.map((h) => ({ page: h.page, score: h.score })) }, step2Evidence: input.doc.ref2Evidence }, null, 2))

  const sources = disc.folder('SOURCES')!
  if (includeR1) sources.file('reference1.pdf', await input.ref1File.arrayBuffer())
  if (input.ref2File) sources.file('reference2.pdf', await input.ref2File.arrayBuffer())
  const canonicalCitation = (sources?: string[]) =>
    cleanReferenceLine(sources ?? []).replace(/^Reference:\s*/i, '').trim()
  const references: { reference: 1 | 2; citation: string; uploadedFile: string; storedAs: string; role: string }[] = includeR1
    ? [{ reference: 1, citation: canonicalCitation(input.ref1Sources) || PRIMARY_ACADEMIC_REFERENCE, uploadedFile: input.ref1Name, storedAs: 'SOURCES/reference1.pdf', role: 'Main topic' }]
    : []
  if (!includeR1 && input.ref2File && input.ref2Name) {
    const citation = canonicalCitation(input.ref2Sources)
    if (citation && !isHandbookCitation(citation)) {
      references.push({ reference: 2, citation, uploadedFile: input.ref2Name, storedAs: 'SOURCES/reference2.pdf', role: 'Expansion' })
    }
  }
  sources.file(
    'manifest.json',
    JSON.stringify(
      {
        subject: input.subject,
        productType: input.productType,
        language: input.language,
        targetPages: input.targetPages,
        includeR1,
        references,
        designSample: input.designFile.name,
        figures: figures.map((f) => ({ id: f.id, reference: f.reference, page: f.page, file: `FIGURES/${figureName(f.id)}`, caption: input.doc.figureCaptions.find((c) => c.id === f.id)?.caption ?? null })),
        generatedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
  )

  const design = disc.folder('DESIGN')!
  design.file(`sample.${(input.designFile.name.split('.').pop() ?? 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4) || 'bin'}`, await input.designFile.arrayBuffer())
  design.file('style.json', JSON.stringify({ ...input.design, theme: input.theme }, null, 2))

  const pass = input.tests.filter((t) => t.status === 'pass').length
  const primary = input.theme?.primary ?? input.design.palette.primary
  const secondary1 = input.theme?.secondary1 ?? input.design.palette.accent
  const secondary2 = input.theme?.secondary2 ?? input.design.palette.muted
  disc.file(
    'INDEX.HTML',
    `<!doctype html><html><head><meta charset="utf-8"/><title>${esc(input.doc.title)}</title><style>body{font-family:system-ui,sans-serif;max-width:640px;margin:48px auto;padding:0 20px;color:${input.design.palette.text};background:${input.design.palette.background}}h1{color:${primary}}a{color:${secondary1}}h1{border-bottom:3px solid ${primary}}li{margin:8px 0;border-inline-start:3px solid ${secondary2};padding-inline-start:8px}</style></head><body><h1>${esc(input.doc.title)}</h1><p>${esc(input.doc.subtitle)}</p><ul><li><a href="PUBLICATION/publication.html">Open publication</a></li><li><a href="PUBLICATION/standalone.html">Standalone (single file) edition</a></li><li><a href="REPORT/compliance.html">Compliance report (${pass}/${input.tests.length} passed)</a></li><li><a href="SOURCES/manifest.json">Sources manifest</a></li><li><a href="DESIGN/style.json">Style contract</a></li></ul></body></html>`,
  )

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
  const entries = await Promise.all(
    Object.values(zip.files)
      .filter((f) => !f.dir)
      .map(async (f) => ({ path: f.name.replace(/^DISC\//, ''), data: await f.async('uint8array') })),
  )
  const iso = buildIso(entries, `BKI_${diskSlug}`)
  return { blob, filename: `${slug}-DISC.zip`, iso, isoFilename: `${slug}-DVD.iso` }
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

export function printHtml(html: string) {
  const iframe = document.createElement('iframe')
  iframe.style.position = 'fixed'
  iframe.style.width = '0'
  iframe.style.height = '0'
  iframe.style.border = '0'
  iframe.setAttribute('aria-hidden', 'true')
  iframe.srcdoc = html
  iframe.onload = () => {
    const win = iframe.contentWindow
    if (!win) return
    const images = Array.from(win.document.images)
    Promise.all(images.map((img) => (img.complete ? Promise.resolve() : new Promise((r) => (img.onload = img.onerror = r))))).then(() => {
      win.focus()
      win.print()
      setTimeout(() => iframe.remove(), 60000)
    })
  }
  document.body.appendChild(iframe)
}

/** Captures every fixed A4 sheet as a lossless high-DPI PNG, in document order. */
async function captureSheets(html: string, pageCount: number, background: string): Promise<string[]> {
  const [{ default: html2canvas }] = await Promise.all([import('html2canvas')])
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = `position:fixed;left:-12000px;top:0;width:${SHEET_PX.width}px;height:${pageCount * SHEET_PX.height}px;border:0;opacity:0`
  const loaded = new Promise<void>((resolve, reject) => {
    frame.onload = () => resolve()
    frame.onerror = () => reject(new Error('Could not prepare the PDF layout.'))
  })
  frame.srcdoc = html
  document.body.appendChild(frame)

  try {
    await loaded
    const frameDoc = frame.contentDocument
    const win = frame.contentWindow
    if (!frameDoc?.body || !win) throw new Error('Could not prepare the print layout.')

    const waitForImages = Promise.allSettled(
      Array.from(frameDoc.images).map(async (img) => {
        if (!img.complete) {
          await new Promise<void>((resolve) => {
            const timer = setTimeout(resolve, 4000)
            img.onload = () => { clearTimeout(timer); resolve() }
            img.onerror = () => { clearTimeout(timer); resolve() }
          })
        }
        if (img.naturalWidth > 0 && typeof img.decode === 'function') {
          try { await img.decode() } catch {}
        }
      }),
    )
    await Promise.all([waitForImages, win.document.fonts.ready])

    await new Promise<void>((resolve) => win.requestAnimationFrame(() => win.requestAnimationFrame(() => resolve())))

    const sheets = Array.from(frameDoc.querySelectorAll<HTMLElement>('.page, .bento-sheet'))
    if (sheets.length !== pageCount) throw new Error(`Expected ${pageCount} fixed A4 sheets, found ${sheets.length}.`)

    const images: string[] = []
    for (const sheet of sheets) {
      const canvas = await html2canvas(sheet, {
        backgroundColor: background,
        scale: CAPTURE_SCALE,
        useCORS: true,
        logging: false,
        windowWidth: SHEET_PX.width,
        windowHeight: SHEET_PX.height,
        width: SHEET_PX.width,
        height: SHEET_PX.height,
        scrollX: 0,
        scrollY: 0,
      })
      images.push(canvas.toDataURL('image/png'))
    }
    return images
  } finally {
    frame.remove()
  }
}

/** Captures each fixed A4 sheet separately at high DPI so the PDF has exactly targetPages pages. */
export async function buildPdf(input: RenderOptions, html: string) {
  const [{ jsPDF }] = await Promise.all([import('jspdf')])
  const pageCount = clampPageCount(input.targetPages)
  const images = await captureSheets(html, pageCount, backgroundForPages(pageCount, input.design.palette.background))
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4', compress: true })
  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()

  images.forEach((image, i) => {
    if (i > 0) pdf.addPage()
    pdf.addImage(image, 'PNG', 0, 0, pageWidth, pageHeight, undefined, 'FAST')
  })

  return { blob: pdf.output('blob'), filename: `${slugify(input.doc.title)}-publication.pdf` }
}

/** Slides are high-DPI images of the exact same fixed A4 sheets, so page count and typography cannot drift. */
export async function buildPptx(input: RenderOptions, html: string) {
  const { default: PptxGenJSClass } = await import('pptxgenjs')
  const pageCount = clampPageCount(input.targetPages)
  const images = await captureSheets(html, pageCount, backgroundForPages(pageCount, input.design.palette.background))
  const pptx = new PptxGenJSClass()
  const hex = (value: string) => (value.replace('#', '').slice(0, 6).toUpperCase() || 'FFFFFF')

  pptx.defineLayout({ name: 'BKI_A4_PORTRAIT', width: A4_INCHES.width, height: A4_INCHES.height })
  pptx.layout = 'BKI_A4_PORTRAIT'
  pptx.rtlMode = input.language === 'ar'
  pptx.author = input.design.footer?.owner || 'bki'
  pptx.company = input.design.footer?.owner || 'bki'
  pptx.title = input.doc.title
  pptx.subject = input.doc.subtitle

  images.forEach((image) => {
    const slide = pptx.addSlide()
    slide.background = { color: hex(backgroundForPages(pageCount, input.design.palette.background)) }
    slide.addImage({ data: image.replace(/^data:/, ''), x: 0, y: 0, w: A4_INCHES.width, h: A4_INCHES.height })
  })

  const output = await pptx.write({ outputType: 'blob', compression: true })
  return { blob: output as Blob, filename: `${slugify(input.doc.title)}-slides.pptx` }
}
