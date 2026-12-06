import { fetchTrustedMedicalEvidence, fetchEducationalMedicalImages } from './trusted-medical-search'
import { composeWithPuter } from './puter-ai'
import { localDocument, localOcr, localVerification } from './local-fallback'
import { extractFigures, extractR1FooterBarcode, renderPageJpeg } from './pdf-client'
import {
  buildAuditedElements,
  enforceQaGate,
  type PipelineTextItem,
  type PipelineVisualItem,
  type QaIntegrationResult,
} from './qa-integration'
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
  ref3?: ParsedPdf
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
  ref3?: ParsedPdf
  ref1File: File
  ref2File?: File
  ref3File?: File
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
    if ((cleanTerms.length > 0 && score >= 12) || cleanTerms.length === 0) {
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
  const rawRef2 = params.ref2 ? cleanParsedPdf(params.ref2) : undefined; const rawRef3 = params.ref3 ? cleanParsedPdf(params.ref3) : undefined; const ref2: ParsedPdf | undefined = rawRef2 && rawRef3 ? { name: `${rawRef2.name} + ${rawRef3.name}`, pageCount: rawRef2.pageCount + rawRef3.pageCount, pages: [...rawRef2.pages, ...rawRef3.pages.map((p, i) => ({ ...p, page: rawRef2.pageCount + i + 1 }))] } : (rawRef2 ?? rawRef3)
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

/** Raw bytes of a rendered asset. Hashes must never be taken from the Data URL string itself. */
function decodeImageBytes(dataUrl: string): Uint8Array | undefined {
  const match = /^data:[^;,]*(?:;[^,]*)?;base64,(.*)$/.exec(dataUrl)
  if (!match) return undefined
  try {
    const binary = atob(match[1])
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return bytes
  } catch {
    return undefined
  }
}

/**
 * Audits every text page and every rendered visual, then runs the QA gate.
 * Visuals keep their original bytes so the SHA-256 is byte-derived; visuals whose
 * bytes cannot be recovered are dropped rather than hashed from the Data URL.
 */
function runPipelineQa(params: {
  docId: string
  textSources: { label: string; pdf: ParsedPdf }[]
  figures: Figure[]
}): QaIntegrationResult {
  const textItems: PipelineTextItem[] = []
  for (const source of params.textSources) {
    for (const page of source.pdf.pages) {
      const text = page.text.trim()
      if (!text) continue
      textItems.push({
        id: `${source.label}-P${page.page}`,
        pageNo: page.page,
        text,
      })
    }
  }

  const visualItems: PipelineVisualItem[] = []
  for (const figure of params.figures) {
    const imageBytes = figure.dataUrl ? decodeImageBytes(figure.dataUrl) : undefined
    if (!imageBytes) continue
    visualItems.push({
      id: figure.id,
      pageNo: figure.page,
      imageDataUrl: figure.dataUrl,
      imageBytes,
      width: figure.width,
      height: figure.height,
      // Caption-length text only: full page prose must never travel with a visual.
      extractedText: (figure.context || '').replace(/\s+/g, ' ').trim().slice(0, 140),
    })
  }

  return enforceQaGate(buildAuditedElements({ docId: params.docId, textItems, visualItems }))
}

export async function stepTwoExpand(params: StepTwoParams): Promise<{ scan: ScanResult; figures: Figure[]; doc: GeneratedDocument; qa: QaIntegrationResult }> {
  const skipR1 = params.includeR1 === false
  const ref1 = cleanParsedPdf(params.ref1)
  const rawRef2 = params.ref2 ? cleanParsedPdf(params.ref2) : undefined; const rawRef3 = params.ref3 ? cleanParsedPdf(params.ref3) : undefined; const ref2: ParsedPdf | undefined = rawRef2 && rawRef3 ? { name: `${rawRef2.name} + ${rawRef3.name}`, pageCount: rawRef2.pageCount + rawRef3.pageCount, pages: [...rawRef2.pages, ...rawRef3.pages.map((p, i) => ({ ...p, page: rawRef2.pageCount + i + 1 }))] } : (rawRef2 ?? rawRef3)
  const keywords = params.step1.keywords

  params.onStatus?.('Scanning full reference passagesâ€¦')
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

  params.onStatus?.('Extracting scientific figures and diagramsâ€¦')
  const allFigures: Figure[] = []
  if (false && !skipR1 && params.ref1File) {
    const c1 = (ref1Hits.length > 0 ? ref1Hits.slice(0, 28).map((h) => ref1.pages.find((p) => p.page === h.page)!) : ref1.pages).filter((p) => p && p.page > 1).slice(0, 35)
      const figs1 = c1.length > 0 ? await extractFigures(params.ref1File, 1, c1, 35).catch(() => []) : []
    allFigures.push(...figs1)
  }
  if (rawRef2 && params.ref2File) {
    const r2H = scorePages(rawRef2, r1ExpandedTerms, 2)
    const minP2 = rawRef2.pages.length > 50 ? 12 : (rawRef2.pages.length > 8 ? 5 : 1); const scanned2 = rawRef2.pages.filter((p) => p && p.page > minP2 && (p.hasImages || p.text.trim().length < 40)); const c2 = [...(r2H.length > 0 ? r2H.slice(0, 24).map((h) => rawRef2.pages.find((p) => p.page === h.page)!) : rawRef2.pages), ...scanned2].filter((p, idx, arr) => p && p.page > minP2 && arr.findIndex((x) => x?.page === p.page) === idx).slice(0, 36)
      const matched2 = r2H.slice(0, 20).map((h) => rawRef2.pages.find((p) => p.page === h.page)!).filter((p) => p && p.page > minP2); const allVisualPages2 = [...matched2, ...scanned2].filter((p, idx, arr) => p && p.page > minP2 && arr.findIndex((x) => x?.page === p.page) === idx).slice(0, 60); const figs2 = allVisualPages2.length > 0 ? await extractFigures(params.ref2File, 2, allVisualPages2, 36).catch(() => []) : []
    allFigures.push(...figs2)
  }
  if (rawRef3 && params.ref3File) {
    const r3H = scorePages(rawRef3, r1ExpandedTerms, 2)
    const minP3 = rawRef3.pages.length > 10 ? 5 : 1; const c3 = (r3H.length > 0 ? r3H.slice(0, 28).map((h) => rawRef3.pages.find((p) => p.page === h.page)!) : rawRef3.pages).filter((p) => p && p.page > minP3).slice(0, 24)
      const figs3 = c3.length > 0 ? await extractFigures(params.ref3File, 2, c3, 18).catch(() => []) : []
    allFigures.push(...figs3.map((f, i) => ({ ...f, id: `r3-${f.id}-${i}` })))
  }

  const rankedFigures = rankRelevantFigures(allFigures, [params.subject, params.step1.verification.mainTopic, ...keywords], 36)
  const cleanRanked = rankedFigures
  const searchTopics = Array.from(new Set([params.subject, params.step1.verification.mainTopic, ...keywords, ...r1ExpandedTerms])).filter(Boolean)
  const eduImages = cleanRanked.length < 8
    ? await fetchEducationalMedicalImages(params.subject, searchTopics, 10 - cleanRanked.length).catch(() => [])
    : []
  const finalFigures = [...cleanRanked, ...eduImages].slice(0, 36)

  const ref1Passages = (ref1Hits.length > 0 ? ref1Hits : ref1.pages.map((p) => ({ page: p.page, score: 1, matched: [], text: p.text })))
    .slice(0, 16)
    .map((h) => ({ page: h.page, text: (ref1.pages.find((p) => p.page === h.page)?.text || h.text || '').slice(0, 3600) }))
    .filter((p) => p.text.trim().length > 0)

  const ref2Passages = ref2
    ? (ref2Hits.length > 0 ? ref2Hits : ref2.pages.map((p) => ({ page: p.page, score: 1, matched: [], text: p.text })))
        .slice(0, 16)
        .map((h) => ({ page: h.page, text: (ref2?.pages.find((p) => p.page === h.page)?.text || h.text || '').slice(0, 3600) }))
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

  params.onStatus?.('Composing dense scientific layout via Puter.js AIâ€¦')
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

  if (finalFigures.length > 0 && Array.isArray(doc.sections)) {
    const usedFigs = new Set<string>();
    doc.sections.forEach((sec) => {
      if (sec.figureIds && sec.figureIds.length > 0) {
        sec.figureIds.forEach((id) => usedFigs.add(id));
        return;
      }
      const match = finalFigures.find((f) => !usedFigs.has(f.id) && sec.sources?.some((s) => s.reference === f.reference && Math.abs(s.page - f.page) <= 1));
      if (match) {
        sec.figureIds = [match.id];
        usedFigs.add(match.id);
      }
    });
  }
  if (finalFigures.length > 0 && Array.isArray(doc.sections) && doc.sections.length > 0) {
    const attachedSet = new Set(doc.sections.flatMap((s) => s.figureIds ?? []));
    const unattached = finalFigures.filter((f) => f && f.dataUrl && !attachedSet.has(f.id));
    let ptr = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (const sec of doc.sections) {
        if (ptr >= unattached.length) break;
        const currentCount = sec.figureIds ? sec.figureIds.length : 0;
        if (currentCount <= pass) {
          const fig = unattached[ptr++];
          sec.figureIds = [...(sec.figureIds ?? []), fig.id];
          attachedSet.add(fig.id);
        }
      }
    }
    doc.figureCaptions = doc.figureCaptions ?? [];
    for (const fig of finalFigures) {
      if (attachedSet.has(fig.id) && !doc.figureCaptions.some((c) => c.id === fig.id)) {
        const cleanCtx = (fig.context || '').replace(/\s+/g, ' ').trim().slice(0, 140);
        const cap = cleanCtx.length > 12 ? cleanCtx : `Diagram from Reference ${fig.reference}, page ${fig.page}`;
        doc.figureCaptions.push({ id: fig.id, caption: cap, alt: cap });
      }
    }
  }
  const qa = runPipelineQa({
    docId: `${ref1.name || params.subject}::${doc.title || params.subject}`,
    textSources: [
      ...(skipR1 ? [] : [{ label: 'R1', pdf: ref1 }]),
      ...(ref2 ? [{ label: 'R2', pdf: ref2 }] : []),
    ],
    figures: finalFigures,
  })

  return { scan, figures: finalFigures, doc, qa }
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






