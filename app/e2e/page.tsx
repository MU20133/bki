'use client'

import { useEffect, useState } from 'react'
import { analyzeDesign, parsePdf } from '@/lib/pdf-client'
import { prepareUpload } from '@/lib/normalize-upload'
import { buildPdf } from '@/lib/export'
import { stepOneScan, stepTwoExpand } from '@/lib/pipeline'
import { figureToCandidate, purifyImages } from '@/lib/image-purification'
import { renderDocumentHtml } from '@/lib/render-document'
import { tokenize } from '@/lib/text'
import { DEFAULT_LAYOUT, DEFAULT_THEME, themeFromDesign, type DesignSpec, type Figure } from '@/lib/types'

// The harness audits the figures the pipeline actually returns. These three
// readers describe the real `Figure` shape; they used to live in `lib/types`
// for a richer figure model that this pipeline does not produce.
const figureImageSrc = (figure: Figure) => figure.dataUrl
const figurePage = (figure: Figure) => figure.page
const figureReference = (figure: Figure) => figure.reference

let started = false

async function auditImages(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  let broken = 0
  let images = 0
  const failures: string[] = []
  for (const img of Array.from(doc.images)) {
    images++
    const raw = img.getAttribute('src') ?? ''
    if (!raw.trim()) {
      broken++
      failures.push('img without src')
      continue
    }
    const ok = await new Promise<boolean>((resolve) => {
      const probe = new Image()
      const timer = setTimeout(() => resolve(false), 10000)
      probe.onload = () => { clearTimeout(timer); resolve(probe.naturalWidth > 0) }
      probe.onerror = () => { clearTimeout(timer); resolve(false) }
      probe.src = raw
    })
    if (!ok) {
      broken++
      failures.push(raw.slice(0, 40))
    }
  }
  const svgs = doc.querySelectorAll('figure svg')
  for (const svg of Array.from(svgs)) {
    images++
    if (svg.childElementCount === 0) {
      broken++
      failures.push('empty inline svg')
    }
  }
  return { images, broken, failures }
}

async function auditPdf(blob: Blob) {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
  const data = new Uint8Array(await blob.arrayBuffer())
  const bytes = data.byteLength
  const doc = await pdfjs.getDocument({ data, cMapUrl: '/cmaps/', cMapPacked: true, standardFontDataUrl: '/standard_fonts/' }).promise
  const ink: number[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i)
    const viewport = page.getViewport({ scale: 0.35 })
    const canvas = document.createElement('canvas')
    canvas.width = Math.floor(viewport.width)
    canvas.height = Math.floor(viewport.height)
    await page.render({ canvas, viewport }).promise
    const px = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data
    let painted = 0
    for (let p = 0; p < px.length; p += 16) if (px[p] < 245 || px[p + 1] < 245 || px[p + 2] < 245) painted++
    ink.push(Number((painted / (px.length / 16)).toFixed(3)))
  }
  return { bytes, numPages: doc.numPages, ink }
}

export default function E2EPage() {
  const [status, setStatus] = useState('starting')

  useEffect(() => {
    if (started) return
    started = true
    const params = new URLSearchParams(window.location.search)
    const pdfPath = params.get('pdf') ?? 'Antiarrhythmic_Booklet.pdf'
    const targetPages = Number(params.get('pages') ?? 15)
    const subject = params.get('subject') ?? 'Antiarrhythmic drugs'
    ;(async () => {
      try {
        const res = await fetch('/api/read-local', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: pdfPath }),
        })
        if (!res.ok) throw new Error(`read-local ${res.status}`)
        const meta = (await res.json()) as { name: string; base64: string; type: string }
        const binary = atob(meta.base64)
        const bytes = new Uint8Array(binary.length)
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
        const ready = await prepareUpload(new File([bytes], meta.name, { type: meta.type || 'application/pdf' }))
        const parsed = await parsePdf(ready.pdf)
        setStatus('parsed')

        let design: DesignSpec
        try {
          design = await analyzeDesign(ready.pdf)
        } catch {
          design = {
            sourceName: ready.pdf.name,
            palette: { background: '#FFFFFF', text: '#111111', primary: DEFAULT_THEME.primary, accent: DEFAULT_THEME.secondary1, muted: DEFAULT_THEME.secondary2 },
            swatches: [], headingFont: 'Georgia', bodyFont: 'Helvetica', detectedFonts: [], layout: DEFAULT_LAYOUT, headerText: '',
            footer: { logo: '', owner: '', detectedOwner: '' },
          }
        }
        const theme = themeFromDesign(design.palette)
        setStatus('step 1')
        const step1 = await stepOneScan({ subject, productType: 'brochure', language: 'en', ref1: parsed, includeR1: true })
        setStatus('step 2')
        const s2 = await stepTwoExpand({
          subject, productType: 'brochure', language: 'en', targetPages, theme,
          ref1: parsed, ref1File: ready.pdf, includeR1: true, step1,
          onStatus: (t: string) => setStatus(t),
        })
        setStatus('rendering')
        const html = renderDocumentHtml({ doc: s2.doc, design, figures: s2.figures, productType: 'brochure', language: 'en', ref1Name: parsed.name, includeR1: true, subject, targetPages, theme })
        // Gate diagnostics for the audit harness: why each extracted figure was
        // accepted or refused, computed from the exact same inputs the pipeline used.
        const gateTopic = step1.verification.mainTopic || subject
        const gate = purifyImages(
          gateTopic,
          s2.doc.sections.map((section, index) => ({ sectionId: 'sec-' + String(index + 1).padStart(2, '0'), heading: section.heading, body: section.body })),
          s2.figures.map(figureToCandidate),
          { maxImages: 10, maxPerSection: 2 },
        )
        const imageGate = {
          topic: gateTopic,
          candidates: gate.diagnostics.candidates,
          valid: gate.diagnostics.valid,
          assigned: gate.assignments.length,
          slots: gate.diagnostics.paragraphSlots,
          paragraphs: gate.needs.length,
          slotReasons: gate.needs.reduce((acc, need) => { acc[need.reason] = (acc[need.reason] ?? 0) + 1; return acc }, {} as Record<string, number>),
          needsSample: gate.needs.slice(0, 8).map((need) => ({ id: need.paragraphId, reason: need.reason, terms: need.distinctiveTerms.slice(0, 5), chars: need.text.length })),
          rejected: gate.rejected.map((item) => ({ id: item.figureId, reasons: item.reasons, detail: item.detail.slice(0, 160) })),
        }
        const imageAudit = await auditImages(html)
        setStatus('building pdf')
        const { blob, filename } = await buildPdf({ doc: s2.doc, design, figures: s2.figures, productType: 'brochure', language: 'en', ref1Name: parsed.name, includeR1: true, subject, targetPages, theme }, html)
        const pdfAudit = await auditPdf(blob)

        const result = {
          input: { pdfPath, pages: parsed.pageCount, subject, targetPages },
          figures: s2.figures.map((f) => {
            const caption = s2.doc.figureCaptions.find((c) => c.id === f.id)
            const section = s2.doc.sections.find((s) => s.figureIds.includes(f.id))
            const sectionTerms = new Set(tokenize(`${section?.heading ?? ''} ${section?.body ?? ''}`).map((t) => t.toLowerCase()))
            const overlap = tokenize(`${f.context} ${caption?.caption ?? ''}`).map((t) => t.toLowerCase()).filter((t) => t.length > 3).filter((t) => sectionTerms.has(t)).length
            return {
              id: f.id, listed: Boolean(section), duplicates: s2.figures.filter((other) => other.dataUrl === f.dataUrl).length,
              ref: figureReference(f) ?? null, page: figurePage(f) ?? null, overlap, caption: (caption?.caption ?? f.context).slice(0, 90),
              width: f.width, height: f.height,
              src: figureReference(f) === 1 ? figureImageSrc(f) : '',
            }
          }),
          sections: s2.doc.sections.map((s, index) => ({ id: `sec-${String(index + 1).padStart(2, '0')}`, heading: s.heading.slice(0, 50), figures: (s.figureIds ?? []).length, bodyChars: s.body.length })),
          imageAudit, imageGate,
          exclusions: (step1.exclusions ?? []).map((report) => ({
            name: report.referenceName,
            originalPages: report.originalPageCount,
            keptPages: report.keptPages,
            removed: report.removed.map((entry) => `page ${entry.page}: ${entry.reason}`),
          })),
          pdfAudit: { filename, ...pdfAudit },
          artifacts: { html, pdf: blob },
        }
        ;(window as unknown as { __E2E: unknown }).__E2E = { status: 'done', result: { ...result, artifacts: { html: result.artifacts.html } } }
        ;(window as unknown as { __E2E_FILE: unknown }).__E2E_FILE = { html, pdf: blob }
        setStatus('done')
      } catch (error) {
        const message = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error)
        setStatus(`error: ${message}`)
        ;(window as unknown as { __E2E: unknown }).__E2E = { status: 'error', error: message }
      }
    })()
  }, [])

  return <pre id="e2e-status">{status}</pre>
}
