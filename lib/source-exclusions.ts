import type { ParsedPdf, PageText } from './types'

/**
 * Strict source-exclusion rules for the booklet pipeline.
 *
 * The spec models the source pack on `smpl.pdf`: a booklet may only use the
 * clinical pages of its references. YouTube material, AI model/agent
 * comparison pages and non-booklet apparatus (appendices, comparison tables)
 * must never reach the composer or the figure extractor, and the surviving
 * pages must be re-indexed so citations stay contiguous.
 *
 * Everything here is deterministic and pure: it never guesses at content it
 * cannot see, and it reports exactly which page was removed and why.
 */

export type ExcludedPageRange = { from: number; to: number }

export type SourceExclusionPolicy = {
  /** Inclusive 1-based page ranges that are apparatus, not booklet content. */
  excludedPageRanges: ExcludedPageRange[]
  excludeYoutube: boolean
  excludeAiModelComparisons: boolean
  excludeNonBookletSections: boolean
}

/**
 * Default policy: drop pages 16–22 of the reference pack (the comparison /
 * appendix block) plus any page whose text is YouTube or AI model/agent
 * material. Ranges beyond the document length are inert.
 */
export const BOOKLET_EXCLUSION_POLICY: SourceExclusionPolicy = {
  excludedPageRanges: [{ from: 16, to: 22 }],
  excludeYoutube: true,
  excludeAiModelComparisons: true,
  excludeNonBookletSections: true,
}

export type SourceExclusionReason =
  | 'page-range'
  | 'youtube'
  | 'ai-model-comparison'
  | 'non-booklet-section'

export type RemovedSourcePage = {
  /** Original 1-based page number in the supplied PDF. */
  page: number
  reason: SourceExclusionReason
  /** The text fragment that triggered the removal (never invented). */
  evidence: string
}

export type SourceExclusionReport = {
  referenceName: string
  originalPageCount: number
  keptPages: number
  removed: RemovedSourcePage[]
  /** True when at least one page was removed, so page numbers were remapped. */
  reindexed: boolean
}

const YOUTUBE_PATTERN =
  /(?:https?:\/\/)?(?:www\.)?(?:youtube\.com|youtu\.be)\/\S*|\bwatch\?v=[\w-]{6,}|\byoutube\b/i

/**
 * Only unambiguous AI model / agent discussion markers. A page that merely
 * says "artificial intelligence" in a clinical context is not excluded; the
 * spec targets comparisons of models/agents (Claude, ChatGPT, DeepSeek, …).
 */
const AI_COMPARISON_PATTERN =
  /\b(?:chat\s?gpt|open\s?ai|gpt-?[345](?:\.\d+)?|claude(?:\s+\d+(?:\.\d+)?)?|deep\s?seek|gemini\s+(?:pro|ultra|flash)|llama\s+\d|mistral|grok|copilot|perplexity)\b|\bai\s+(?:agent|model|assistant)s?\b|\b(?:multi[- ]?agent|prompt\s+engineering|large\s+language\s+model|llms?)\b/i

const NON_BOOKLET_PATTERN =
  /^\s*(?:appendix|appendices|annex|annexes)\b|\b(?:appendix|annex)\s+[a-z0-9]+\b|\bcomparison\s+(?:table|chart|matrix)\b/i

/** First sentence-sized fragment containing `pattern`, for the audit report. */
function evidenceFor(text: string, pattern: RegExp): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  const match = pattern.exec(clean)
  if (!match) return clean.slice(0, 120)
  const start = Math.max(0, match.index - 40)
  return clean.slice(start, Math.min(clean.length, match.index + match[0].length + 60)).trim()
}

export function pageInRanges(page: number, ranges: ExcludedPageRange[]): boolean {
  return ranges.some((range) => page >= range.from && page <= range.to)
}

/**
 * Decide whether one source page must be removed. Page-range exclusion wins
 * over content rules so the report names the most fundamental reason.
 */
export function exclusionReasonForPage(
  page: number,
  text: string,
  policy: SourceExclusionPolicy = BOOKLET_EXCLUSION_POLICY,
): RemovedSourcePage | null {
  if (pageInRanges(page, policy.excludedPageRanges)) {
    return { page, reason: 'page-range', evidence: `pages ${policy.excludedPageRanges.map((r) => `${r.from}–${r.to}`).join(', ')}` }
  }
  if (policy.excludeYoutube && YOUTUBE_PATTERN.test(text)) {
    return { page, reason: 'youtube', evidence: evidenceFor(text, YOUTUBE_PATTERN) }
  }
  if (policy.excludeAiModelComparisons && AI_COMPARISON_PATTERN.test(text)) {
    return { page, reason: 'ai-model-comparison', evidence: evidenceFor(text, AI_COMPARISON_PATTERN) }
  }
  if (policy.excludeNonBookletSections && NON_BOOKLET_PATTERN.test(text)) {
    return { page, reason: 'non-booklet-section', evidence: evidenceFor(text, NON_BOOKLET_PATTERN) }
  }
  return null
}

export type FilteredSource = { pdf: ParsedPdf; report: SourceExclusionReport }

/**
 * Remove excluded pages and re-index the survivors 1..n so downstream page
 * citations, figure provenance and the references list stay contiguous.
 * The original page number is preserved on `originalPage`.
 */
export function filterSourcePages(
  pdf: ParsedPdf,
  policy: SourceExclusionPolicy = BOOKLET_EXCLUSION_POLICY,
): FilteredSource {
  const removed: RemovedSourcePage[] = []
  const kept: PageText[] = []
  for (const page of pdf.pages) {
    const exclusion = exclusionReasonForPage(page.page, page.text, policy)
    if (exclusion) {
      removed.push(exclusion)
      continue
    }
    kept.push({ ...page, originalPage: page.originalPage ?? page.page, page: kept.length + 1 })
  }
  return {
    pdf: { ...pdf, pageCount: kept.length, pages: kept },
    report: {
      referenceName: pdf.name,
      originalPageCount: pdf.pages.length,
      keptPages: kept.length,
      removed,
      reindexed: removed.length > 0,
    },
  }
}

/**
 * The exact evidence caveat the spec requires. Appended only when a section
 * has no traceable numbered source, cites a page that was excluded, or itself
 * flags a contradiction between two cited references.
 */
export const EVIDENCE_LIMITED_MARKER = 'Evidence limited/conflicting'

export type EvidenceStatus = 'supported' | 'limited' | 'conflicting'

const CONFLICT_PATTERN = /\b(?:conflicting|contradict\w*|discrepan\w*|inconsistent|divergent)\b/i

export type EvidenceInput = {
  body: string
  sources: { reference: number; page: number }[]
  /** `R1:12` keys of pages that survived exclusion. Omit to skip reachability. */
  availablePages?: Set<string>
}

export function evidenceStatusFor(section: EvidenceInput): EvidenceStatus {
  const { body, sources, availablePages } = section
  const reachable = sources.filter(
    (source) => !availablePages || availablePages.has(`R${source.reference}:${source.page}`),
  )
  if (sources.length >= 2 && CONFLICT_PATTERN.test(body)) return 'conflicting'
  if (!sources.length) return 'limited'
  // A stub body cannot be "supported" even when the composer attached pages.
  if (body.replace(/\s+/g, ' ').trim().length < MIN_SOURCED_BODY_CHARS) return 'limited'
  if (availablePages && reachable.length === 0) return 'limited'
  return 'supported'
}

/**
 * A body shorter than this is a section stub (a canonical lead line with no
 * substantive prose). Such a section must not look sourced just because the
 * composer attached page numbers to it.
 */
export const MIN_SOURCED_BODY_CHARS = 80

const STATUS_REASON: Record<EvidenceStatus, string> = {
  supported: '',
  limited: 'no substantive claim here is backed by a numbered source page',
  conflicting: 'the cited references disagree; verify before clinical use',
}

/**
 * Append the required caveat to a section body, idempotently. The marker text
 * is the spec's exact English phrase even in translated booklets: it is a QA
 * tag, not prose.
 */
export function withEvidenceMarker(body: string, status: EvidenceStatus): string {
  if (status === 'supported') return body
  if (body.includes(EVIDENCE_LIMITED_MARKER)) return body
  const trimmed = body.trimEnd()
  return `${trimmed}\n\n${EVIDENCE_LIMITED_MARKER} — ${STATUS_REASON[status]}.`
}
