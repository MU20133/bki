import { fetchTrustedMedicalEvidence } from './trusted-medical-search'
import { composeWithPuter } from './puter-ai'
import { localDocument, localOcr, localVerification } from './local-fallback'
import { extractFigures, extractR1FooterBarcode, renderPageJpeg } from './pdf-client'
import { extractReferenceSources } from './reference-sources'

import { cleanPageText, rankRelevantFigures, semanticTerms, tokenize } from './text'
import {
  MAX_SOURCE_PAGES,
  type Figure,
  type GeneratedDocument,
  type Language,
    type ParsedPdf,
  type ProductType,
  type ScanResult,
  type ThemeColors,
  type Verification,
} from './types'

export type StepOneParams = {
  subject: string
  productType: ProductType
  language: Language
  ref1: ParsedPdf
  ref2?: ParsedPdf
  includeR1?: boolean
}

export type StepOneResult = {
  keywords: string[]
  baseCount: number
  ref1Hits: ScanResult['ref1Hits'][number][]
  ref1Coverage: number
  footer: { pages: number[]; list: boolean } | undefined
  verification: Verification
}

export type StepTwoParams = {
  subject: string
  productType: ProductType
  language: Language
  targetPages: number
  theme: ThemeColors
  ref1: ParsedPdf
  ref2?: ParsedPdf
  ref1File: File
  ref2File?: File
  includeR1?: boolean
  step1: StepOneResult
  onStatus?: (text: string) => void
  [key: string]: unknown
}

function cleanParsedPdf(pdf: ParsedPdf): ParsedPdf {
  return {
    ...pdf,
    pages: pdf.pages.slice(0, MAX_SOURCE_PAGES).map((p) => ({
      ...p,
      text: cleanPageText(p.text),
    })),
  }
}

function scorePages(pdf: ParsedPdf, terms: string[], reference: 1 | 2 = 1): ScanResult['ref1Hits'][number][] {
  const cleanTerms = terms.map((t) => t.toLowerCase()).filter((t) => t.length >= 2)
  const hits: ScanResult['ref1Hits'][number][] = []
  for (const p of pdf.pages) {
    const lower = p.text.toLowerCase()
    if (!lower.trim()) continue
    const matched = cleanTerms.filter((t) => lower.includes(t))
    let score = matched.length * 10
    for (const term of matched) {
      let idx = 0
      while ((idx = lower.indexOf(term, idx)) !== -1) {
        score += 2
        idx += term.length
      }
    }
    if (score > 0 || cleanTerms.length === 0) {
      hits.push({
        reference,
        page: p.page,
        score: Math.max(1, score),
        text: p.text.slice(0, 320),
      })
    }
  }
  return hits.sort((a, b) => b.score - a.score)
}

export async function stepOneScan(params: StepOneParams): Promise<StepOneResult> {
  const skipR1 = params.includeR1 === false
  const ref1 = cleanParsedPdf(params.ref1)
  const ref2 = params.ref2 ? cleanParsedPdf(params.ref2) : undefined
  const activePdf = skipR1 && ref2 ? ref2 : ref1
  const terms = semanticTerms(params.subject)
  const keywords = terms.length > 0 ? terms : tokenize(params.subject)
  const baseCount = Math.max(1, new Set(tokenize(params.subject)).size)

  const ref1Hits = skipR1 ? [] : scorePages(ref1, keywords)
  const activeHits = skipR1 && ref2 ? scorePages(ref2, keywords, 2) : ref1Hits
  const totalPages = Math.max(1, activePdf.pages.length)
  const ref1Coverage = Math.min(1, activeHits.length / totalPages)

  const topPassages = (activeHits.length > 0 ? activeHits : activePdf.pages.map((p) => ({ page: p.page, score: 1, matched: [], text: p.text })))
    .slice(0, 14)
    .map((h) => {
      const fullPage = activePdf.pages.find((p) => p.page === h.page)
      return { page: h.page, text: (fullPage?.text || h.text || '').slice(0, 3800) }
    })
    .filter((p) => p.text.trim().length > 0)

  const fallbackInput = {
    subject: params.subject,
    language: params.language,
    referenceName: activePdf.name,
    keywords,
    coverage: ref1Coverage,
    passages: topPassages,
  }

  let verification: Verification
  try {
    const res = await fetch('/api/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: params.subject,
        productType: params.productType,
        language: params.language,
        referenceName: activePdf.name,
        keywords,
        coverage: ref1Coverage,
        passages: topPassages,
        includeR1: !skipR1,
      }),
    })
    if (res.ok) {
      const data = await res.json()
      verification = data.verification ?? data
    } else {
      verification = localVerification(fallbackInput, 'Local verification engine')
    }
  } catch {
    verification = localVerification(fallbackInput, 'Local verification engine')
  }

  return {
    keywords,
    baseCount,
    ref1Hits,
    ref1Coverage,
    footer: undefined,
    verification,
  }
}

export async function stepTwoExpand(params: StepTwoParams): Promise<{ scan: ScanResult; figures: Figure[]; doc: GeneratedDocument }> {
  const skipR1 = params.includeR1 === false
  const ref1 = cleanParsedPdf(params.ref1)
  const ref2 = params.ref2 ? cleanParsedPdf(params.ref2) : undefined
  const keywords = params.step1.keywords

  params.onStatus?.('Scanning full reference passages…')
  const ref1Hits = skipR1 ? [] : (params.step1.ref1Hits.length ? params.step1.ref1Hits : scorePages(ref1, keywords))
  const r1ExpandedTerms = ref1Hits.length > 0
    ? Array.from(new Set([...keywords, ...semanticTerms(ref1Hits.slice(0, 5).map((h) => h.text).join(' '))])).slice(0, 18)
    : keywords
  const ref2Hits = ref2 ? scorePages(ref2, r1ExpandedTerms, 2) : []

  const scan: ScanResult = {
    keywords,
    ref1Hits,
    ref2Hits,
    ref1Coverage: params.step1.ref1Coverage,
    ref2Coverage: ref2 ? Math.min(1, ref2Hits.length / Math.max(1, ref2.pages.length)) : 0,
    footer: params.step1.footer,
  }

  params.onStatus?.('Extracting scientific figures and diagrams…')
  const allFigures: Figure[] = []
  if (!skipR1 && params.ref1File) {
    const candidatePages1 = (ref1Hits.length > 0 ? ref1Hits.slice(0, 120).map((h) => ref1.pages.find((p) => p.page === h.page)!) : ref1.pages.slice(0, 120)).filter(Boolean)
    const figs1 = await extractFigures(params.ref1File, 1, candidatePages1, 45).catch(() => [])
    allFigures.push(...figs1)
  }
  if (ref2 && params.ref2File) {
    const candidatePages2 = (ref2Hits.length > 0 ? ref2Hits.slice(0, 120).map((h) => ref2.pages.find((p) => p.page === h.page)!) : ref2.pages.slice(0, 120)).filter(Boolean)
    const figs2 = await extractFigures(params.ref2File, 2, candidatePages2, 45).catch(() => [])
    allFigures.push(...figs2)
  }

  const rankedFigures = rankRelevantFigures(allFigures, [params.subject, params.step1.verification.mainTopic, ...keywords])
  const rankedIds = new Set(rankedFigures.map((f) => f.id)); const finalFigures = [...rankedFigures, ...allFigures.filter((f) => !rankedIds.has(f.id))]

  const ref1Passages = (ref1Hits.length > 0 ? ref1Hits : ref1.pages.map((p) => ({ page: p.page, score: 1, matched: [], text: p.text })))
    .slice(0, 24)
    .map((h) => ({ page: h.page, text: (ref1.pages.find((p) => p.page === h.page)?.text || h.text || '').slice(0, 5500) }))
    .filter((p) => p.text.trim().length > 0)

  const ref2Passages = ref2
    ? (ref2Hits.length > 0 ? ref2Hits : ref2.pages.map((p) => ({ page: p.page, score: 1, matched: [], text: p.text })))
        .slice(0, 24)
        .map((h) => ({ page: h.page, text: (ref2.pages.find((p) => p.page === h.page)?.text || h.text || '').slice(0, 5500) }))
        .filter((p) => p.text.trim().length > 0)
    : []

  const composeInput = {
    subject: params.subject,
    productType: params.productType,
    language: params.language,
    targetPages: params.targetPages,
    pageCount: params.targetPages,
    theme: params.theme,
    includeR1: !skipR1,
    mainTopic: params.step1.verification.mainTopic || params.subject,
    subIdeas: params.step1.verification.subIdeas ?? [],
    ref1Name: ref1.name,
    ref1Sources: skipR1 ? [] : extractReferenceSources(ref1),
    ref2Sources: ref2 ? extractReferenceSources(ref2) : [],
    ...(ref2 ? { ref2Name: ref2.name } : {}),
    ref1Passages: skipR1 ? [] : ref1Passages,
    ref2Passages,
    figures: finalFigures.map((f) => ({ id: f.id, reference: f.reference, page: f.page, context: f.context.slice(0, 400) })),
  }

  params.onStatus?.('Composing dense scientific layout via Puter.js AI…')
  let doc: GeneratedDocument
  
  try {
    const res = await fetch('/api/compose', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(composeInput),
    })
    if (res.ok) {
      const data = await res.json()
      doc = data.doc ?? data
    } else {
      doc = localDocument(composeInput, 'Local dense composer')
    }
  } catch {
    doc = localDocument(composeInput, 'Local dense composer')
  }

  
  // Guarantee relevant figures are attached to doc.sections so Figures attached never stays 0/N
  const totalAttached = doc.sections.reduce((acc, s) => acc + (s.figureIds ? s.figureIds.length : 0), 0);
  if (totalAttached === 0 && finalFigures.length > 0 && doc.sections.length > 0) {
    const r2First = finalFigures.filter((f) => f.reference === 2);
    const pool = r2First.length > 0 ? r2First.concat(finalFigures.filter((f) => f.reference !== 2)) : finalFigures;
    const maxAttach = Math.min(pool.length, doc.sections.length);
    for (let i = 0; i < maxAttach; i++) {
      const fig = pool.at(i);
      const sec = doc.sections.at(i % doc.sections.length);
      if (fig && sec) {
        sec.figureIds = Array.from(new Set([...(sec.figureIds ?? []), fig.id]));
      }
    }
  }

  return { scan, figures: finalFigures, doc }
}

export async function ocrScanned(
  file: File,
  parsed: ParsedPdf,
  onProgress: (done: number, total: number) => void,
  language: Language = 'en',
) {
  const total = parsed.pages.length
  const pageImages: { page: number; image: string }[] = []
  for (let i = 0; i < total; i++) {
    const p = parsed.pages[i]
    if (p.text.replace(/\s+/g, '').length < 40) {
      const image = await renderPageJpeg(file, p.page, 1.5).catch(() => '')
      if (image) pageImages.push({ page: p.page, image })
    }
    onProgress(i + 1, total)
  }
  if (!pageImages.length) return
  try {
    const res = await fetch('/api/ocr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pages: pageImages, language, referenceName: parsed.name }),
    })
    const data = res.ok ? await res.json() : localOcr({ pages: pageImages, language, referenceName: parsed.name })
    for (const out of data.pages ?? []) {
      const target = parsed.pages.find((p) => p.page === out.page)
      if (target && out.text) target.text = cleanPageText(out.text)
    }
  } catch {
    const fallback = localOcr({ pages: pageImages, language, referenceName: parsed.name })
    for (const out of fallback.pages) {
      const target = parsed.pages.find((p) => p.page === out.page)
      if (target) target.text = cleanPageText(out.text)
    }
  }
}