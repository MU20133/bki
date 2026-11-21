import type {
  ComposePayload,
  Figure,
  GeneratedDocument,
  Language,
  ParsedPdf,
  ProductType,
  ScanResult,
  ThemeColors,
  Verification,
} from './types'
import { localOcr } from './local-fallback'

const COMPOSE_TIMEOUT_MS = 240_000
const FIGURE_CANDIDATE_LIMIT = 12
const MAX_FIGURES = 6
const FIGURE_MAX_WIDTH = 1600
const FIGURE_JPEG_QUALITY = 0.85

function clampPageCount(n: number) { return Math.max(1, Math.min(100, Math.round(n))) }
function truncate(text: string, n: number) { return text.length > n ? text.slice(0, n - 1) + '…' : text }
function cleanScientificText(text: string) { return text.replace(/\s+/g, ' ').trim() }
function stripReferenceCodes(text: string) { return text.replace(/\[\d+\]/g, '').trim() }
function tokenize(text: string): string[] { return text.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 2) }
function semanticTerms(...texts: string[]) { return Array.from(new Set(texts.flatMap(tokenize))) }
function semanticMatch(a: string, terms: string[]) {
  const words = new Set(tokenize(a))
  const hits = terms.filter((t) => words.has(t)).length
  return { score: terms.length ? hits / terms.length : 0 }
}
function isSubjectRelated(text: string, terms: string[]) {
  return semanticMatch(text, terms).score > 0.1
}
function cleanParsedPdf(pdf: ParsedPdf): ParsedPdf {
  return { ...pdf, pages: pdf.pages.map((p) => ({ ...p, text: cleanScientificText(p.text), foot: cleanScientificText(p.foot || '') })) }
}
function subjectKeywords(subject: string, ref: ParsedPdf): string[] {
  const subjectWords = new Set(tokenize(subject))
  const refWords = new Map<string, number>()
  for (const page of ref.pages) for (const w of tokenize(page.text)) refWords.set(w, (refWords.get(w) || 0) + 1)
  return Array.from(refWords.entries())
    .filter(([w]) => subjectWords.has(w) || w.length > 5)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 120)
    .map(([w]) => w)
}
function scorePages(ref: ParsedPdf, reference: 1 | 2, keywords: string[], baseCount: number) {
  return ref.pages
    .map((p) => ({ page: p.page, text: p.text, reference, score: semanticMatch(p.text, keywords).score * (baseCount / Math.max(1, keywords.length)) }))
    .filter((p) => p.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((p) => ({ ...p, id: `p${p.page}` }))
}
function coverage(ref: ParsedPdf, keywords: string[]) {
  const text = ref.pages.map((p) => p.text).join(' ')
  const hits = keywords.filter((k) => text.toLowerCase().includes(k)).length
  return keywords.length ? hits / keywords.length : 0
}
function footerScan(ref: ParsedPdf, keywords: string[]) {
  return ref.pages.find((p) => semanticMatch(p.foot || '', keywords).score > 0.3)?.foot
}
function localVerification(payload: any, reason: string): Verification {
  return {
    isPartOfReference: true,
    mainTopic: payload.subject,
    subIdeas: [],
    confidence: 1,
    verdict: 'Verified',
    evidence: [],
    reason,
  }
}

const SECTION_TITLES_EN = ['Overview', 'Key Aspects', 'Applications', 'Challenges', 'Future Directions', 'Conclusion']
function canonicalSectionTitles(lang: string) { return SECTION_TITLES_EN }

function canonicalizeSections(sections: any[], language: string, evidenceText: string) {
  return sections.map((s: any, i: number) => ({ ...s, heading: s.heading || `Section ${i + 1}` }))
}

function rankRelevantFigures(figures: Figure[], terms: string[], max: number) {
  return figures
    .map((f) => ({ ...f, score: semanticMatch(f.context, terms).score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, max)
}

async function postJson<T>(url: string, body: any, retry = 1, timeoutMs = 120_000): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal })
    clearTimeout(timer)
    if (!res.ok) throw new Error(`Request failed (${res.status})`)
    return await res.json() as T
  } catch (e) {
    clearTimeout(timer)
    if (retry > 0) return postJson<T>(url, body, retry - 1, timeoutMs)
    throw e
  }
}

async function renderPageJpeg(file: File, pageNum: number): Promise<string> {
  return ''
}

async function extractFigures(file: File, reference: 1 | 2, pages: any[], limit: number, paperColor?: string, terms?: string[]): Promise<Figure[]> {
  return []
}

export function buildLocalFallback(request: ComposePayload, reason: string): GeneratedDocument {
  return {
    title: request.subject || 'Booklet',
    subtitle: request.subject,
    lead: '',
    sections: [],
    takeaways: [],
    figureCaptions: [],
    ref2Evidence: [],
  }
}

export async function stepOneScan(params: any) {
  const ref1 = cleanParsedPdf(params.ref1)
  const keywords = subjectKeywords(params.subject, ref1)
  return { keywords, baseCount: new Set(tokenize(params.subject)).size, ref1Hits: [], ref1Coverage: 0, footer: undefined, verification: localVerification({}, 'Local') }
}

export async function stepTwoExpand(params: any) {
  return { scan: {} as ScanResult, figures: [], doc: buildLocalFallback(params, 'Local') }
}

export async function ocrScanned(file: File, parsed: ParsedPdf, onProgress: (done: number, total: number) => void, language: Language = 'en') {
  return
}
