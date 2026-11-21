import { stripSecondaryReferenceAttribution } from './reference-sources'
import type { FooterScan, Passage, ParsedPdf } from './types'

const STOPWORDS = new Set(
  `a an the and or of to in on for with by from as at is are was were be been being this that these those it its into over under about between through during without within than then so such can could may might will would should must not no nor only also very more most less least other another each any all some many much few both either neither which who whom whose what when where why how there here their they them his her our your my we you he she i me us
  في من على إلى الى عن مع هذا هذه ذلك تلك التي الذي الذين هو هي هم كان كانت يكون ان أن إن او أو ثم قد لا لم لن ما كل بين بعد قبل عند حتى اذا إذا
  le la les des un une et ou de du dans pour par sur avec est sont ce cette ces qui que`.split(/\s+/),
)

export function normalize(text: string) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function tokenize(text: string) {
  return normalize(text)
    .split(' ')
    .filter((w) => w.length > 2 && !STOPWORDS.has(w))
}

function stem(word: string) {
  return word.replace(/(ations?|ings?|ies|es|s|ed|ly)$/u, '')
}

const FIGURE_GENERIC = new Set(
  `figure figures image images diagram diagrams table tables chart charts graph graphs illustration illustrations photo photos picture pictures panel panels sample samples overview introduction background method methods result results data source sources reference references page pages study studies note notes label labels title caption fig drawing drawings visual visuals`.split(/\s+/),
)

/** Subject-only vocabulary used to decide whether a figure really belongs to the publication. */
export function semanticTerms(subject: string, mainTopic = '', subIdeas: string[] = []): string[] {
  const terms = new Set<string>()
  for (const word of [...tokenize(subject), ...tokenize(mainTopic), ...subIdeas.flatMap(tokenize)]) {
    const term = stem(word)
    if (term.length >= 4 && !FIGURE_GENERIC.has(term)) terms.add(term)
  }
  return [...terms]
}

/** How much of the subject's focused vocabulary appears in the text around a figure. */
export function semanticMatch(context: string, terms: string[]) {
  if (terms.length === 0) return { hits: [] as string[], score: 0 }
  const words = new Set(tokenize(context).map(stem))
  const hits = terms.filter((term) => words.has(term))
  return { hits, score: hits.length / Math.min(8, terms.length) }
}

/** Strict gate: a figure is kept only when its surrounding text directly names the subject. */
export function isSubjectRelated(context: string, terms: string[]): boolean {
  const focus = Math.min(8, terms.length)
  if (focus === 0) return false
  const { hits, score } = semanticMatch(context, terms)
  return hits.length >= Math.min(2, focus) && score >= 0.34
}

export function subjectKeywords(subject: string, ref?: ParsedPdf) {
  const base = Array.from(new Set(tokenize(subject)))
  if (!ref) return base
  const subjectStems = new Set(base.map(stem))
  const cooccur = new Map<string, number>()
  for (const page of ref.pages) {
    const tokens = tokenize(page.text)
    const hit = tokens.some((t) => subjectStems.has(stem(t)))
    if (!hit) continue
    for (const t of tokens) {
      if (subjectStems.has(stem(t)) || /^\d+$/.test(t)) continue
      cooccur.set(t, (cooccur.get(t) ?? 0) + 1)
    }
  }
  const related = [...cooccur.entries()]
    .filter(([, n]) => n >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, Math.max(0, 10 - base.length))
    .map(([w]) => w)
  return [...base, ...related]
}

export function scorePages(ref: ParsedPdf, reference: 1 | 2, keywords: string[], weightCount: number) {
  const stems = keywords.map(stem)
  const passages: Passage[] = []
  for (const page of ref.pages) {
    const tokens = tokenize(page.text).map(stem)
    if (tokens.length === 0) continue
    let score = 0
    stems.forEach((s, i) => {
      const weight = i < weightCount ? 3 : 1
      const count = tokens.filter((t) => t === s).length
      if (count > 0) score += weight * (1 + Math.log(count))
    })
    if (score > 0) passages.push({ reference, page: page.page, score, text: page.text })
  }
  return passages.sort((a, b) => b.score - a.score)
}

export function coverage(ref: ParsedPdf, keywords: string[]) {
  if (keywords.length === 0) return 0
  const all = new Set(ref.pages.flatMap((p) => tokenize(p.text).map(stem)))
  return keywords.filter((k) => all.has(stem(k))).length / keywords.length
}

export function containsQuote(ref: ParsedPdf, quote: string) {
  const q = normalize(quote)
  if (q.length < 8) return false
  const full = normalize(ref.pages.map((p) => p.text).join(' '))
  if (full.includes(q)) return true
  const words = q.split(' ')
  if (words.length < 6) return false
  const window = Math.min(8, words.length)
  let matched = 0
  let total = 0
  for (let i = 0; i + window <= words.length; i += window) {
    total++
    if (full.includes(words.slice(i, i + window).join(' '))) matched++
  }
  return total > 0 && matched / total >= 0.6
}

export function sentences(text: string) {
  return text
    .split(/(?<=[.!?؟。])\s+/u)
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
}

export function wordCount(text: string) {
  return text.split(/\s+/).filter(Boolean).length
}

const CASE_SENSITIVE_MEDICAL_TOKENS = [
  'CYP3A4', 'CYP2D6', 'CYP2C19', 'CYP2C9', 'CYP1A2',
  'Na+', 'K+', 'Ca2+', 'Ca++', 'Mg2+', 'Cl-', 'HCO3-', 'PO4-',
  'ECG', 'EEG', 'EMG', 'ABG', 'VBG', 'CBC', 'CRP', 'ESR', 'LFT',
  'SpO2', 'PaO2', 'PaCO2', 'FiO2', 'HbA1c', 'eGFR', 'G6PD',
  'AF', 'VT', 'VF', 'SVT', 'MI', 'TIA', 'CVA', 'IV', 'IM', 'PO', 'SC', 'SL',
  'INR', 'APTT', 'NSAID', 'ACE', 'ARB', 'SSRI', 'SNRI', 'MAOI', 'PPI',
].sort((a, b) => b.length - a.length)

const MEDICAL_TOKEN_PATTERN = new RegExp(
  `(?<![\\p{L}\\p{N}])(?:${CASE_SENSITIVE_MEDICAL_TOKENS.map((token) => token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?![\\p{L}\\p{N}])`,
  'giu',
)

/** Collapses layout whitespace without ever changing case or scientific notation. */
export function normalizeTypography(value: string): string {
  if (!value) return ''
  const tokens: string[] = []
  const guarded = value.replace(MEDICAL_TOKEN_PATTERN, (token) => {
    tokens.push(token)
    return `\uE000${tokens.length - 1}\uE001`
  })
  const clean = guarded
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return clean.replace(/\uE000(\d+)\uE001/g, (_, index: string) => tokens[Number(index)] ?? '')
}

export function truncate(text: string, max: number) {
  return text.length > max ? `${text.slice(0, max)}…` : text
}

const FURNITURE_PATTERN = String.raw`@\s*D\s*R\s*U\s*G[\s_-]*E\s*X\s*P\s*L\s*O\s*R\s*A\s*T\s*I\s*O\s*N|T\s*E\s*L\s*E\s*G\s*R\s*A\s*M|PHARMACOLOGY\b[^\n]{0,180}?\b(?:REFERENCE\s*:|KATZUNG|GOODMAN|RANG|BRUNTON)|(?:^|[\s·|])REFERENCE\s*:|\bpp?\.\s*\d+(?:\s*[-–]\s*\d+)?\b|\bPAGE\s+\d+\s*(?:OF|/)\s*\d+\b`
const FURNITURE_LINE = new RegExp(`^(?:${FURNITURE_PATTERN})`, 'i')
const FURNITURE_ANYWHERE = new RegExp(FURNITURE_PATTERN, 'gi')
const TOPIC_TAG = /\bT\s*O\s*P\s*I\s*C\b(?=\s*(?:[·|•:]|@|\bT\s*E\s*L\s*E\s*G\s*R\s*A\s*M\b))/gi

function pageLines(raw: string) {
  return raw
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0 && !FURNITURE_LINE.test(line))
}

export function cleanPageText(raw: string): string {
  return pageLines(raw)
    .join(' ')
    .replace(FURNITURE_ANYWHERE, ' ')
    .replace(TOPIC_TAG, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const FRONT_MATTER_LINE_PATTERNS: RegExp[] = [
  /^(?:contents?|table of contents|index|abbreviations?|list of abbreviations|contributors?|list of contributors|preface|foreword|acknowledg?ements|dedication|about the (?:authors?|editors?)|series editors?|editorial board)\b[\s.:]*$/i,
  /\.{4,}\s*\d{1,4}\s*$/,
]

const FRONT_MATTER_FRAGMENT_PATTERNS: RegExp[] = [
  /\b(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth|eleventh|twelfth|revised|updated|new|international|\d+(?:st|nd|rd|th))\s+edition\b/i,
  /\b\d+(?:st|nd|rd|th)\s+ed\.?\b/i,
  /\b(?:oxford|cambridge|elsevier|wiley|lippincott|springer|mcgraw[\s-]?hill|saunders|churchill livingstone|wolters kluwer|pearson|karger|blackwell|palgrave|doody|jaypee)\b[\s\S]{0,60}\b(?:university press|press|publishers?|publishing|house|ltd|inc)\b/i,
  /\b(?:copyright|copyrighted|isbn|issn|all rights reserved|first published|published by|printed in|reprinted|republish|library of congress|cataloging in publication|no part of this publication)\b[\s\S]{0,80}/i,
  /\b[A-Z][\p{L}'’-]{1,20}(?:\s+[A-Z]\.){1,3}(?:\s+[A-Z][\p{L}'’-]{2,20})?/u,
  /\b(?:professor|dr\.?|md|phd|frcp|facp|mrcp)\b[\s\S]{0,30}/i,
  /\b(?:handbook|textbook|compendium|encyclopedia|pocket book|reference book)\b[\s\S]{0,80}\b(?:medicine|clinical|pharmacology|surgery|pediatrics|psychiatry|pathology)\b/i,
  /\b(?:OXFORD|CAMBRIDGE|ELSEVIER|WILEY|LIPPINCOTT|SPRINGER|SAUNDERS|PERGAMON|BLACKWELL|CHURCHILL)\b/g,
]

function stripFrontMatterFragments(value: string): string {
  return FRONT_MATTER_FRAGMENT_PATTERNS.reduce((clean, pattern) => clean.replace(pattern, ' '), value)
    .replace(/\s+/g, ' ')
    .replace(/^[\s.,;:·|–—-]+|[\s.,;:·|–—-]+$/g, '')
    .trim()
}

/** True for raw cover/title-page furniture that must never reach the scientific overview. */
export function isFrontMatterLine(line: string): boolean {
  const value = line.replace(/\s+/g, ' ').trim()
  if (!value) return true
  if (FRONT_MATTER_LINE_PATTERNS.some((pattern) => pattern.test(value))) return true
  if (!FRONT_MATTER_FRAGMENT_PATTERNS.some((pattern) => pattern.test(value))) return false
  return stripFrontMatterFragments(value).length < 15
}

/** Clean passage text with title pages, author lines, edition statements and early tables of contents removed. */
export function cleanScientificText(raw: string): string {
  const lines = pageLines(raw)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line && !isFrontMatterLine(line))
    .map(stripFrontMatterFragments)
    .filter((line) => line.length >= 3)
  return stripSecondaryReferenceAttribution(cleanPageText(lines.join('\n')))
}

/** Substantial scientific sentences only; front matter and very short fragments are discarded. */
export function scientificSentences(raw: string): string[] {
  return sentences(cleanScientificText(raw)).filter((sentence) => sentence.length >= 40)
}

export function cleanParsedPdf(pdf: ParsedPdf): ParsedPdf {
  const lines = pdf.pages.map((page) => pageLines(page.text ?? ''))
  const counts = new Map<string, number>()
  for (const pageLinesOfPage of lines) {
    for (const key of new Set(pageLinesOfPage.map((line) => normalize(line)))) {
      if (!key) continue
      counts.set(key, (counts.get(key) ?? 0) + 1)
    }
  }
  const threshold = Math.max(3, Math.ceil(pdf.pages.length * 0.5))
  const repeated = new Set([...counts.entries()].filter(([, n]) => pdf.pages.length >= 3 && n >= threshold).map(([key]) => key))
  return {
    ...pdf,
    pages: pdf.pages.map((page, index) => ({
      ...page,
      text: cleanPageText(lines[index].filter((line) => !repeated.has(normalize(line))).join('\n')),
      foot: cleanPageText(page.foot ?? ''),
    })),
  }
}

export function footerScan(ref: ParsedPdf, keywords: string[]): FooterScan {
  const stems = new Set(keywords.map(stem))
  const has = (t: string) => tokenize(t).map(stem).some((w) => stems.has(w))
  const pages = ref.pages.filter((p) => p.foot && has(p.foot)).map((p) => p.page)
  let list = false
  for (let i = ref.pages.length - 1; i >= 0; i--) {
    const m = ref.pages[i].text.match(/(references|bibliography|works cited|المراجع|المصادر)/i)
    if (m) {
      list = ref.pages.slice(i).some((p, k) => has(k === 0 ? p.text.slice(m.index ?? 0) : p.text))
      break
    }
  }
  return { pages, list }
}

/** Hard limits for illustrations: 3-6 subject-specific images, never a decorative gallery. */
export const MIN_FIGURES = 3
export const MAX_FIGURES = 6

export type RankableFigure = {
  id: string
  context: string
  reference?: number
  page?: number
  dataUrl?: string
  width?: number
  height?: number
}

const figureTokens = (value: string) => new Set(tokenize(value).map(stem))

function contextOverlap(a: string, b: string) {
  const first = figureTokens(a)
  const second = figureTokens(b)
  if (first.size === 0 || second.size === 0) return 0
  let shared = 0
  first.forEach((word) => {
    if (second.has(word)) shared++
  })
  return shared / Math.min(first.size, second.size)
}

/**
 * Semantic relevance ranking: only images whose own caption/nearby text directly
 * names the subject survive, near-duplicates are dropped, and at most six remain.
 */
export function rankRelevantFigures<T extends RankableFigure>(figures: T[], terms: string[], max = MAX_FIGURES): T[] {
  const limit = Math.max(0, Math.min(MAX_FIGURES, Math.floor(max)))
  if (limit === 0 || !Array.isArray(figures) || terms.length === 0) return []
  const ranked = figures
    .filter((figure): figure is T => Boolean(figure) && typeof figure.id === 'string' && figure.id.length > 0 && typeof figure.context === 'string')
    .map((figure) => {
      const context = cleanScientificText(figure.context)
      return {
        figure,
        context,
        match: semanticMatch(context, terms),
        evidence: scientificSentences(context).length,
        key: normalize(context).slice(0, 200),
      }
    })
    .filter((entry) => entry.context.length >= 20 && !isFrontMatterLine(entry.context) && isSubjectRelated(entry.context, terms))
    .sort(
      (a, b) =>
        b.match.score - a.match.score ||
        b.match.hits.length - a.match.hits.length ||
        b.evidence - a.evidence ||
        (a.figure.page ?? 0) - (b.figure.page ?? 0),
    )

  const selected: typeof ranked = []
  for (const entry of ranked) {
    if (selected.length >= limit) break
    if (selected.some((item) => item.key === entry.key || contextOverlap(item.context, entry.context) > 0.82)) continue
    if (entry.figure.dataUrl && selected.some((item) => item.figure.dataUrl === entry.figure.dataUrl)) continue
    if (selected.some((item) => item.figure.id === entry.figure.id)) continue
    selected.push(entry)
  }

  const references = [...new Set(ranked.map((entry) => entry.figure.reference).filter((value): value is number => typeof value === 'number'))].sort()
  if (references.length > 1 && selected.length > 1 && new Set(selected.map((entry) => entry.figure.reference)).size === 1) {
    const dominant = selected[0].figure.reference
    const minority = references.find((reference) => reference !== dominant)!
    const replacement = ranked.find((entry) => entry.figure.reference === minority && !selected.includes(entry))
    const replaceAt = selected.findIndex((entry) => entry.figure.reference === dominant)
    if (replacement && replaceAt >= 0) selected[replaceAt] = replacement
  }

  return selected.map((entry) => entry.figure)
}
