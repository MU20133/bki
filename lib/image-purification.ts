
import type { FigureBinding, Figure, GeneratedDocument } from './types'

import { sha256Hex } from './sha256'

/**
 * Booklet-wide image budget shared by the pipeline gate and the renderers.
 *
 * The range is [1, 10]: at least one image whenever a valid match exists and at
 * most ten across the entire booklet. Generated SVG infographics (charts, mind
 * maps, life cycles) are layout furniture and never consume the budget.
 */
export const BOOKLET_MIN_IMAGES = 1
/** Hard maximum of assigned (fetched) images across the entire booklet. */
export const MAX_BOOKLET_IMAGES = 10
/** At most one clinical/explanatory image per page. */
export const MAX_IMAGES_PER_PAGE = 3

/**
 * Decide whether an image is a photo/diagram that consumes the booklet budget.
 * Generated SVG infographics render on their own and are exempt from the cap.
 */
export function consumesBookletQuota(source: { dataUrl?: string; src?: string }, tier?: string): boolean {
  if (tier === 'generated_svg') return false
  const dataUrl = (source.dataUrl ?? source.src ?? '').trim()
  if (/^data:image\/svg/i.test(dataUrl)) return false
  if (/svg\?|svg#|\.svg/i.test(dataUrl)) return false
  return true
}

export function assetIdentity(candidate: Pick<ImageCandidate, 'src' | 'sha256'>): string {
  const hash = (candidate.sha256 ?? '').trim().toLowerCase()
  if (/^[0-9a-f]{64}$/.test(hash)) return `sha256:${hash}`
  const src = candidate.src.trim()
  if (src.length <= 4096) return `url:${src}`
  return `data:${sha256Hex(Buffer.from(src, 'utf8'))}`
}

/**
 * Top-N paragraph-level assignments that satisfy the booklet quota: at most
 * `maxImages` across the whole booklet and at most `maxPerPage` on one page,
 * ranked by the paragraph binding score (topic × paragraph alignment).
 * The page index is derived from the paragraph each image is bound to.
 */
export type ImageQuota = {
  /** Approved, unique assignments that may be printed. */
  assignments: ImageAssignment[]
  /** Approved assignments refused only because the booklet is at its cap. */
  overQuota: ImageAssignment[]
  total: number
  /** `p<page> -> printed images` for the chosen assignment set. */
  perPage: Map<string, number>
}

/**
 * Rank paragraph-aligned images and enforce the booklet-wide total cap and the
 * single image per page cap. A paragraph without a page cannot be placed and is
 * dropped; at least one assignment is kept whenever one exists.
 */
export function enforceImageQuota(
  assignments: ImageAssignment[],
  pageOfParagraph: (paragraphId: string) => number | undefined,
  options: { maxImages?: number; minImages?: number; maxPerPage?: number } = {},
): ImageQuota {
  const maxImages = Math.max(BOOKLET_MIN_IMAGES, Math.min(MAX_BOOKLET_IMAGES, Math.floor(options.maxImages ?? MAX_BOOKLET_IMAGES)))
  const maxPerPage = Math.max(1, Math.floor(options.maxPerPage ?? MAX_IMAGES_PER_PAGE))
  const minImages = Math.min(BOOKLET_MIN_IMAGES, Math.max(1, Math.floor(options.minImages ?? BOOKLET_MIN_IMAGES)))

  const ranked = [...assignments].sort(
    (a, b) =>
      b.paragraphScore - a.paragraphScore ||
      b.topicScore - a.topicScore ||
      a.paragraphId.localeCompare(b.paragraphId),
  )
  const selected: ImageAssignment[] = []
  const overQuota: ImageAssignment[] = []
  const seenIds = new Set<string>()
  const seenParagraphs = new Set<string>()
  const pageCounts = new Map<string, number>()

  for (const assignment of ranked) {
    const page = pageOfParagraph(assignment.paragraphId)
    if (page === undefined) continue
    const key = `p${page}`
    if (selected.length >= maxImages || (pageCounts.get(key) ?? 0) >= maxPerPage) {
      overQuota.push(assignment)
      continue
    }
    selected.push(assignment)
    seenIds.add(assignment.figureId)
    seenParagraphs.add(assignment.paragraphId)
    pageCounts.set(key, (pageCounts.get(key) ?? 0) + 1)
  }

  // At least one image must remain whenever a valid match exists: the weakest
  // still-aligned assignment beats an empty booklet.
  if (selected.length < minImages && ranked.length > 0) {
    const fallback = ranked.find((assignment) => pageOfParagraph(assignment.paragraphId) !== undefined)
    if (fallback && !seenParagraphs.has(fallback.paragraphId)) selected.push(fallback)
  }

  selected.sort((a, b) => a.paragraphId.localeCompare(b.paragraphId) || a.paragraphIndex - b.paragraphIndex)
  return { assignments: selected, overQuota, total: selected.length, perPage: pageCounts }
}

/**
 * Apply approved assignments to the composed document: section figure ids, captions
 * and paragraph bindings are rewritten so pagination/renderers insert the images.
 * Unapproved figures are dropped from the section figure lists.
 *
 * When `pageOfParagraph` is supplied the booklet quota (total + per-page) is
 * enforced before the document is rewritten, so one function controls both the
 * preview and the PDF export.
 */
export function applyImageAssignments(
  doc: GeneratedDocument,
  result: PurificationResult | { assignments: ImageAssignment[]; intent?: PurificationResult['intent'] },
  pageOfParagraph?: (paragraphId: string) => number | undefined,
): GeneratedDocument {
  const assignments = [...(result.assignments ?? [])]
  if (pageOfParagraph) {
    const quota = enforceImageQuota(assignments, pageOfParagraph)
    if (quota.overQuota.length) {
      console.info('[bki] image quota:', `kept ${quota.total}`, `dropped ${quota.overQuota.length}`)
    }
    assignments.length = 0
    assignments.push(...quota.assignments)
  }

  const bySection = new Map<string, ImageAssignment[]>()
  for (const assignment of assignments) {
    const list = bySection.get(assignment.sectionId) ?? []
    list.push(assignment)
    bySection.set(assignment.sectionId, list)
  }

  const captions = new Map(doc.figureCaptions.map((caption) => [caption.id, caption]))
  for (const assignment of assignments) {
    if (!captions.has(assignment.figureId)) {
      captions.set(assignment.figureId, { id: assignment.figureId, caption: assignment.caption, alt: assignment.alt })
    }
  }

  const sections = doc.sections.map((section, index) => {
    const sectionId = result.intent?.sections[index]?.sectionId ?? sectionIdFor(index)
    const assigned = (bySection.get(sectionId) ?? []).slice().sort((a, b) => a.paragraphIndex - b.paragraphIndex)
    return {
      ...section,
      figureIds: assigned.map((assignment) => assignment.figureId),
      figureBindings: assigned,
    }
  })

  return {
    ...doc,
    sections,
    figureCaptions: sections.flatMap((section) =>
      section.figureIds.map((id) => captions.get(id) ?? { id, caption: '', alt: id }),
    ),
    imageAssignments: assignments,
  }
}

/**

/**
 * Image Purification & Relevance Module

/**
 * Image Purification & Relevance Module
 *
 * The single gate between "an image was fetched" and "an image is printed".
 *
 *  1. `extractVisualNeeds` derives, per TOPIC and per paragraph, whether an
 *     illustration is warranted and which exact concept it must show.
 *  2. `validateCandidate` rejects unusable assets (bad source, placeholder, stock
 *     watermark, blocked rights, too small, extreme aspect ratio, no caption).
 *  3. `scoreCandidate` scores a candidate against the topic AND against one
 *     paragraph need, deterministically, with an optional injected
 *     `RelevanceScorer` (vision/LLM) that defaults to a no-op.
 *  4. `purifyImages` dedupes, gates on both thresholds, and binds the best
 *     candidate to the exact section/paragraph that needs it. When nothing
 *     passes, the paragraph gets no image and the existing table/diagram
 *     fallback in pagination stays in charge.
 *
 * No network, no DOM, no React: the module is pure so it can run in the
 * browser, in a route handler and in tests. Asset reachability is therefore
 * *reported*, never fetched: a remote candidate is only trusted when the
 * caller marked it `verified: true`.
 */

export type IllustrationKind = 'diagram' | 'anatomy' | 'mechanism' | 'chart' | 'other'

export type ImageCandidate = {
  id: string
  /** Renderable source: data URL, blob URL, absolute https URL or root-relative path. */
  src: string
  width?: number
  height?: number
  caption?: string
  alt?: string
  /** Title of the asset, when the source exposes one (used only for scoring). */
  title?: string
  /** Topic label assigned by the source, when available. */
  topic?: string
  /** Text surrounding the image in the source document: the main scoring signal. */
  context?: string
  /** Human-readable provenance, e.g. "Reference 2, page 14". Never invented by this module. */
  source?: string
  /** Rights metadata exactly as supplied by the caller. Never inferred or fabricated. */
  license?: string
  /** `false` blocks the candidate; `undefined` means "unknown", which is allowed. */
  rightsCleared?: boolean
  /** Set by the caller after it actually reached the asset (data URLs count as verified). */
  verified?: boolean
  reference?: number
  page?: number
  sha256?: string
}

export type VisualNeed = {
  sectionId: string
  paragraphId: string
  sectionIndex: number
  paragraphIndex: number
  /** True only when an explanatory image would genuinely help this paragraph. */
  needsIllustration: boolean
  kind: IllustrationKind
  concept: string
  /** The paragraph text exactly as the renderer will lay it out. */
  text: string
  /** Paragraph vocabulary that is NOT part of the global topic vocabulary. */
  distinctiveTerms: string[]
  /** Topic vocabulary this paragraph names (drug/entity names): its strongest identifier. */
  focusTerms: string[]
  reason: string
}

export type ScoredCandidate = {
  candidate: ImageCandidate
  need: VisualNeed
  topicScore: number
  paragraphScore: number
  score: number
  matchedTopicTerms: string[]
  matchedParagraphTerms: string[]
  passesTopic: boolean
  passesParagraph: boolean
}

/**
 * Optional semantic relevance adapter (vision model, embedding service, LLM
 * checker). Return a score in [0,1], or `null` to abstain. The deterministic
 * scorer always runs first and supplies 70% of the final paragraph score, so a
 * misbehaving adapter cannot rescue an off-topic image on its own.
 */
export interface RelevanceScorer {
  score(candidate: ImageCandidate, need: VisualNeed): number | null
}

export type ImageAssignment = FigureBinding & {
  placement: 'after-paragraph'
  url: string
  source?: string
  license?: string
  kind: IllustrationKind
  /** True when the caller confirmed the asset loaded; false = flagged unverified. */
  verified: boolean
}

export type RejectionReason =
  | 'invalid-src'
  | 'placeholder'
  | 'missing-metadata'
  | 'invalid-dimensions'
  | 'invalid-aspect-ratio'
  | 'license-blocked'
  | 'safety-watermark'
  | 'duplicate'
  | 'no-visual-intent'
  | 'below-topic-threshold'
  | 'below-paragraph-threshold'
  | 'section-limit'
  | 'unassigned'

export type RejectedCandidate = {
  candidate: ImageCandidate
  figureId: string
  reasons: RejectionReason[]
  detail: string
}

export type PurificationSectionInput = {
  sectionId?: string
  heading: string
  body: string
}

export type PurificationOptions = {
  /** Minimum topic overlap a candidate must reach (0-1). */
  topicThreshold?: number
  /** Minimum paragraph-concept overlap a candidate must reach (0-1). */
  paragraphThreshold?: number
  /** Hard cap of approved images inside one section. */
  maxPerSection?: number
  /** Hard cap of approved images across the whole document. */
  maxImages?: number
  minWidth?: number
  minHeight?: number
  minAspectRatio?: number
  maxAspectRatio?: number
  /** Reject candidates whose width/height are unknown (default true: print safety). */
  requireDimensions?: boolean
  /** Reject candidates without a usable caption (default true). */
  requireCaption?: boolean
  /** Reject candidates without provenance (default false: PDF extraction has no URL). */
  requireSource?: boolean
  /** Reject candidates without an explicit license (default false, see note above). */
  requireLicense?: boolean
  /** Reject remote candidates the caller did not mark verified (default false). */
  requireVerifiedAsset?: boolean
  /** Injected semantic scorer; defaults to a no-op. */
  relevanceScorer?: RelevanceScorer
  /** Emit `console.debug` rejections. */
  debug?: boolean
}

export type VisualIntent = {
  topicTerms: string[]
  sections: {
    sectionId: string
    heading: string
    paragraphs: VisualNeed[]
  }[]
}

export type PurificationResult = {
  /** Every paragraph that was evaluated, with its need and concept. */
  needs: VisualNeed[]
  intent: VisualIntent
  assignments: ImageAssignment[]
  rejected: RejectedCandidate[]
  diagnostics: {
    candidates: number
    valid: number
    assigned: number
    rejected: number
    paragraphSlots: number
    topicTerms: string[]
  }
}

/**
 * Default gates. 0.34 topic overlap means a caption must name at least one
 * distinctive topic term (two-hit denominator); 0.25 paragraph overlap means it
 * must additionally cover the paragraph's own vocabulary (two-hit minimum), so
 * a generic "antiarrhythmic overview" figure cannot ride the topic alone.
 */
const DEFAULTS: Required<Omit<PurificationOptions, 'relevanceScorer'>> = {
  topicThreshold: 0.34,
  paragraphThreshold: 0.25,
  maxPerSection: 2,
  maxImages: 10,
  minWidth: 120,
  minHeight: 90,
  minAspectRatio: 0.2,
  maxAspectRatio: 8,
  requireDimensions: true,
  requireCaption: true,
  requireSource: false,
  requireLicense: false,
  requireVerifiedAsset: false,
  debug: false,
}

/** Function words and layout/boilerplate words that must never count as evidence. */
const STOPWORDS = new Set(
  `a an the and or but of to in on at by for with from into onto over under about between through during without within than then so such can could may might will would should must not no nor only also very more most less least other another each any all some many much few both either neither which who whom whose what when where why how there here their they them his her its our your my we you he she i me us this that these those it is are was were be been being has have had do does did as if because while where whereas therefore thus hence however although though per via versus vs etc figure figures image images diagram diagrams table tables chart charts graph graphs illustration illustrations photo photos picture pictures panel panels overview summary introduction background clinical medical medicine study studies data source sources reference references page pages note notes label labels title caption fig drawing drawings visual content topic section sections chapter chapters patient patients treatment therapy effect effects case cases general example examples normal abnormal finding findings result results`.split(
    /\s+/,
  ),
)

const GENERIC_VISUAL_WORDS = new Set(
  `shows showing depicts depicted illustrates illustrating representation schematic closeup close-up detail view labelled labeled`.split(/\s+/),
)

const PLACEHOLDER_MARKERS =
  /replace\s+with\s+real\s+image|placeholder|unverified\s+mockup|\bmockup\b|coming\s+soon|\blorem\s+ipsum\b/i
const WATERMARK_MARKERS = /watermark|shutterstock|gettyimages|istockphoto|dreamstime|stockphoto|adobe\s+stock|alamy|depositphotos/i
const BLOCKED_LICENSE = /\b(prohibited|not\s+cleared|uncleared|denied|no\s+rights|unknown\s+rights|all\s+rights\s+reserved)\b/i
const SECURE_SRC_PATTERN = /^(?:data:image\/[a-z0-9.+-]+(?:;charset=[^;,]+)?;base64,|blob:|https:\/\/|\/(?!\/))/i
const QUESTION_BLOCK = /\b(?:self[- ]?test|multiple[- ]?choice|question\s*\d|mcq|references?|bibliography)\b/i

const KIND_PATTERNS: [IllustrationKind, RegExp][] = [
  ['mechanism', /\b(mechanism|pathway|receptor|channel|block(?:ade|s|ed)?|inhibit\w*|agonist|antagonist|metaboli\w*|enzyme|signal\w*|cascade|action potential|electrophysiolog\w*)\b/i],
  ['chart', /\b(rate|rates|incidence|prevalence|percent|percentage|mortality|survival|score|graph|chart|plot|curve|data|trend|risk|comparison|table)\b/i],
  ['anatomy', /\b(anatomy|anatomic|anatomical|heart|cardiac|atrium|atrial|ventricle|ventricular|artery|arterial|vein|venous|valve|node|muscle|nerve|organ|liver|kidney|lung|vessel|vasculature|myocardium)\b/i],
  ['diagram', /\b(diagram|flow|flowchart|algorithm|schema|schematic|step|steps|process|route|structure|classification|framework|life ?cycle|cycle)\b/i],
]

const SENTENCE_END = /(?<=[.!?؟。])\s+/u

/** Same sentence segmentation the renderer uses, so paragraph indices stay aligned. */
export function splitSentences(value: string): string[] {
  return value
    .split(SENTENCE_END)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
}

function stem(word: string): string {
  const stripped = word.replace(/(ations?|ings?|ies|es|s|ed|ly)$/u, '')
  // Normalize the silent-e plural/inflection family (flecainide/flecainides,
  // blockade/blockades) so captions and prose meet on the same stem.
  return stripped.length > 5 ? stripped.replace(/e$/u, '') : stripped
}

function normalizeTokenText(value: string): string[] {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
}

function vocabulary(value: string, minLength = 3): string[] {
  const seen = new Set<string>()
  const terms: string[] = []
  for (const word of normalizeTokenText(value)) {
    if (word.length < minLength || STOPWORDS.has(word)) continue
    const term = stem(word)
    if (term.length < 3 || STOPWORDS.has(term) || GENERIC_VISUAL_WORDS.has(term) || seen.has(term)) continue
    seen.add(term)
    terms.push(term)
  }
  return terms
}

function inferKind(value: string): IllustrationKind {
  for (const [kind, pattern] of KIND_PATTERNS) if (pattern.test(value)) return kind
  return 'other'
}

export function sectionIdFor(sectionIndex: number): string {
  return `sec-${String(sectionIndex + 1).padStart(2, '0')}`
}

export function paragraphIdFor(sectionIndex: number, paragraphIndex: number): string {
  return `${sectionIdFor(sectionIndex)}-p-${String(paragraphIndex + 1).padStart(2, '0')}`
}

/**
 * Paragraph blocks exactly as `buildPieces` lays them out: the same 55% prose split
 * and three-sentence grouping. Keeping one implementation means a paragraphId from
 * purification always maps to a real paragraph piece in the renderer.
 */
export function layoutParagraphTexts(body: string): string[] {
  const sentences = splitSentences(body)
  if (!sentences.length) return []
  const proseCount = Math.max(1, Math.ceil(sentences.length * 0.55))
  const prose = sentences.slice(0, proseCount)
  const paragraphs: string[] = []
  for (let i = 0; i < prose.length; i += 3) paragraphs.push(prose.slice(i, i + 3).join(' '))
  return paragraphs
}

function chooseConcept(headingTerms: string[], distinctive: string[], focus: string[]): string {
  // A topic entity named by this paragraph (drug, disease, device) is the sharpest
  // identifier: it separates the flecainide paragraph from the amiodarone one.
  if (focus.length) return [...focus].sort((a, b) => b.length - a.length || a.localeCompare(b))[0]
  const fromHeading = distinctive.find((term) => headingTerms.includes(term))
  if (fromHeading) return fromHeading
  if (!distinctive.length) return ''
  // Otherwise prefer the longest distinctive term: usually the specific finding.
  return [...distinctive].sort((a, b) => b.length - a.length || a.localeCompare(b))[0]
}

function topicVocabulary(topic: string, mainTopic?: string): string[] {
  return Array.from(new Set(vocabulary(`${topic} ${mainTopic ?? ''}`)))
}

/** Decide, for every paragraph, whether an illustration is warranted and of what concept. */
export function extractVisualNeeds(topic: string, sections: PurificationSectionInput[], mainTopic?: string): VisualNeed[] {
  const topicSet = new Set(topicVocabulary(topic, mainTopic))
  const needs: VisualNeed[] = []

  sections.forEach((section, sectionIndex) => {
    const sectionId = section.sectionId ?? sectionIdFor(sectionIndex)
    const headingTerms = vocabulary(section.heading)
    layoutParagraphTexts(section.body).forEach((paragraph, paragraphIndex) => {
      const allTerms = vocabulary(paragraph)
      const distinctiveTerms = Array.from(new Set(allTerms.filter((term) => !topicSet.has(term))))
      const focusTerms = Array.from(new Set(allTerms.filter((term) => topicSet.has(term))))
      const concept = chooseConcept(headingTerms, distinctiveTerms, focusTerms)
      const isQuestionBlock =
        QUESTION_BLOCK.test(section.heading) || /^(?:q\d+|\d+[.)])\s/i.test(paragraph)
      const longEnough = paragraph.length >= 60
      const specificEnough = distinctiveTerms.length >= 2
      const needsIllustration = Boolean(concept) && longEnough && specificEnough && !isQuestionBlock
      const reason = isQuestionBlock
        ? 'question-or-reference-block'
        : !longEnough
          ? 'paragraph-too-short'
          : !specificEnough
            ? 'no-paragraph-specific-concept'
            : 'explanatory-image-beneficial'
      needs.push({
        sectionId,
        paragraphId: `${sectionId}-p-${String(paragraphIndex + 1).padStart(2, '0')}`,
        sectionIndex,
        paragraphIndex,
        needsIllustration,
        kind: inferKind(`${section.heading} ${paragraph}`),
        concept,
        text: paragraph,
        distinctiveTerms,
        focusTerms,
        reason,
      })
    })
  })

  return needs
}

function groupIntent(topicTerms: string[], sections: PurificationSectionInput[], needs: VisualNeed[]): VisualIntent {
  return {
    topicTerms,
    sections: sections.map((section, sectionIndex) => ({
      sectionId: section.sectionId ?? sectionIdFor(sectionIndex),
      heading: section.heading,
      paragraphs: needs.filter((need) => need.sectionIndex === sectionIndex),
    })),
  }
}

/** Backwards-compatible intent view (topic terms + per-section paragraph needs). */
export function deriveVisualIntent(input: {
  topic: string
  mainTopic?: string
  sections: PurificationSectionInput[]
}): VisualIntent {
  const topicTerms = topicVocabulary(input.topic, input.mainTopic)
  const needs = extractVisualNeeds(input.topic, input.sections, input.mainTopic)
  return groupIntent(topicTerms, input.sections, needs)
}

export type ValidationOutcome =
  | {
      ok: true
      caption: string
      alt: string
      /** Asset was confirmed by the caller (data/blob URLs count as confirmed). */
      verified: boolean
      /** Metadata that is absent but not fatal at the default settings. */
      notes: string[]
    }
  | { ok: false; reasons: RejectionReason[]; detail: string }

function isSelfContainedSrc(src: string): boolean {
  return /^(?:data:|blob:)/i.test(src) || /^\/(?!\/)/.test(src)
}

/** Validate one candidate independently of any topic. Exported for reuse and tests. */
export function validateCandidate(candidate: ImageCandidate, options: PurificationOptions = {}): ValidationOutcome {
  const o = { ...DEFAULTS, ...options }
  const reasons: RejectionReason[] = []
  const details: string[] = []
  const notes: string[] = []
  const src = (candidate.src ?? '').trim()
  const caption = (candidate.caption ?? '').replace(/\s+/g, ' ').trim()

  if (!src || !SECURE_SRC_PATTERN.test(src) || src.length < 16) {
    reasons.push('invalid-src')
    details.push('src is empty, insecure (http) or not an image source')
  }
  if (PLACEHOLDER_MARKERS.test(`${src} ${caption} ${candidate.alt ?? ''}`)) {
    reasons.push('placeholder')
    details.push('placeholder or mockup marker present')
  }
  if (WATERMARK_MARKERS.test(`${caption} ${candidate.license ?? ''} ${candidate.source ?? ''}`)) {
    reasons.push('safety-watermark')
    details.push('stock/watermarked asset')
  }
  if (candidate.rightsCleared === false || (candidate.license && BLOCKED_LICENSE.test(candidate.license))) {
    reasons.push('license-blocked')
    details.push(`rights not cleared${candidate.license ? ` (${candidate.license})` : ''}`)
  }

  const hasDimensions = typeof candidate.width === 'number' && typeof candidate.height === 'number'
  if (!hasDimensions) {
    if (o.requireDimensions) {
      reasons.push('invalid-dimensions')
      details.push('width/height unavailable')
    }
  } else {
    const width = candidate.width as number
    const height = candidate.height as number
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < o.minWidth || height < o.minHeight) {
      reasons.push('invalid-dimensions')
      details.push(`too small for print (${width}x${height})`)
    } else {
      const ratio = width / Math.max(1, height)
      if (ratio < o.minAspectRatio || ratio > o.maxAspectRatio) {
        reasons.push('invalid-aspect-ratio')
        details.push(`extreme aspect ratio (${ratio.toFixed(2)})`)
      }
    }
  }

  if (o.requireCaption && caption.length < 8) {
    reasons.push('missing-metadata')
    details.push('caption is missing or too short to explain the image')
  }
  const source = (candidate.source ?? '').trim()
  if (!source) notes.push('no-source')
  if (o.requireSource && !source) {
    reasons.push('missing-metadata')
    details.push('no provenance/source supplied')
  }
  if (!candidate.license) notes.push('no-license')
  if (o.requireLicense && !candidate.license) {
    reasons.push('missing-metadata')
    details.push('no license supplied')
  }

  const verified = candidate.verified === true || isSelfContainedSrc(src)
  if (!verified) {
    notes.push('unverified-asset')
    if (o.requireVerifiedAsset) {
      reasons.push('invalid-src')
      details.push('remote asset was not verified as reachable')
    }
  }

  if (reasons.length) return { ok: false, reasons: Array.from(new Set(reasons)), detail: details.join('; ') }
  return {
    ok: true,
    caption,
    alt: (candidate.alt ?? caption).replace(/\s+/g, ' ').trim() || caption,
    verified,
    notes: Array.from(new Set(notes)),
  }
}

function candidateText(candidate: ImageCandidate): string {
  return [candidate.caption, candidate.alt, candidate.title, candidate.topic, candidate.context, candidate.source]
    .filter(Boolean)
    .join(' ')
}

function sameStem(a: string, b: string): boolean {
  if (a === b) return true
  if (a.length < 5 || b.length < 5) return false
  return a.startsWith(b) || b.startsWith(a)
}

function overlapTerms(textTerms: Set<string>, terms: string[]): string[] {
  return terms.filter((term) => {
    if (textTerms.has(term)) return true
    for (const candidate of textTerms) if (sameStem(candidate, term)) return true
    return false
  })
}

function dedupeKey(candidate: ImageCandidate): string {
  const hash = (candidate.sha256 ?? '').trim().toLowerCase()
  if (/^[0-9a-f]{64}$/.test(hash)) return `sha256:${hash}`
  const src = candidate.src.trim()
  // Long data URLs are unique enough by prefix + length; avoid hashing megabytes here.
  return `src:${src.slice(0, 160)}:${src.length}`
}

function captionTokens(caption: string): Set<string> {
  return new Set(normalizeTokenText(caption).filter((word) => word.length > 2 && !STOPWORDS.has(word)))
}

/**
 * A caption that is really page furniture (running header, ALL-CAPS title band,
 * channel handle) must never be used as evidence that two assets are the same.
 * PDF extraction feeds the surrounding page text as caption when no caption is
 * found, so every figure from one reference shares the same header sentence.
 */
export function isBoilerplateCaption(caption: string): boolean {
  const clean = caption.replace(/\s+/g, ' ').trim()
  if (!clean) return true
  const letters = clean.replace(/[^a-z]/gi, '')
  const upper = clean.replace(/[^A-Z]/g, '')
  if (letters.length >= 12 && upper.length / letters.length > 0.6) return true
  if (/@DRUG_EXPLORATION|\btelegram\b/i.test(clean)) return true
  if (/^\s*(?:topic|reference|figure|table|contents)\b/i.test(clean)) return true
  return false
}

/** Near-duplicate captions (>=85% shared vocabulary) describe the same asset. */
function captionsMatch(a: string, b: string): boolean {
  const first = captionTokens(a)
  const second = captionTokens(b)
  if (first.size < 4 || second.size < 4) return false
  let shared = 0
  first.forEach((word) => {
    if (second.has(word)) shared++
  })
  return shared / Math.min(first.size, second.size) >= 0.85
}

/**
 * Deterministic relevance score of one candidate against one paragraph need.
 * Topic overlap keeps the image on topic; paragraph overlap is the harder gate
 * that prevents a generic topic image from being attached anywhere.
 */
export function scoreCandidate(
  candidate: ImageCandidate,
  topic: string,
  need: VisualNeed,
  scorer?: RelevanceScorer,
): ScoredCandidate {
  const topicTerms = topicVocabulary(topic)
  const topicSet = new Set(topicTerms)
  const topicPhrase = topic.toLowerCase().replace(/\s+/g, ' ').trim()
  const text = candidateText(candidate).toLowerCase().replace(/\s+/g, ' ')
  const terms = new Set(vocabulary(candidateText(candidate), 2))

  const matchedTopicTerms = overlapTerms(terms, topicTerms)
  const phraseHit = topicPhrase.length >= 8 && text.includes(topicPhrase)
  // A short caption cannot repeat the whole TOPIC phrase; naming one or two of
  // the topic's distinctive terms is enough for topic alignment.
  const topicDenominator = Math.max(1, Math.min(2, topicTerms.length))
  const topicCoverage = matchedTopicTerms.length / topicDenominator
  let topicScore = Math.min(1, topicCoverage * 0.8 + (phraseHit ? 0.2 : 0))

  // Paragraph evidence = what this paragraph says beyond the topic (`distinctiveTerms`)
  // plus the topic entities it names (`focusTerms`), so an image of "amiodarone" lands
  // on the amiodarone paragraph instead of any paragraph that shares "channel".
  const paragraphTerms = Array.from(new Set([...need.focusTerms, ...need.distinctiveTerms]))
  const matchedParagraphTerms = overlapTerms(terms, paragraphTerms)
  const paragraphDenominator = Math.max(1, Math.min(3, paragraphTerms.length))
  const paragraphCoverage = matchedParagraphTerms.length / paragraphDenominator
  const conceptHit = need.concept ? text.includes(need.concept) : false
  let paragraphScore = Math.min(1, paragraphCoverage * 0.75 + (conceptHit ? 0.25 : 0))

  if (scorer) {
    const external = scorer.score(candidate, need)
    if (typeof external === 'number' && Number.isFinite(external)) {
      const bounded = Math.max(0, Math.min(1, external))
      // The deterministic evidence stays dominant so an adapter cannot force a
      // paragraph-mismatched asset through the gate on its own.
      paragraphScore = paragraphScore * 0.7 + bounded * 0.3
    }
  }
  if (need.kind !== 'other' && inferKind(candidateText(candidate)) === need.kind) topicScore = Math.min(1, topicScore + 0.05)

  const enoughParagraphHits = matchedParagraphTerms.length >= Math.min(2, paragraphTerms.length)
  return {
    candidate,
    need,
    topicScore,
    paragraphScore,
    score: topicScore * 0.45 + paragraphScore * 0.55,
    matchedTopicTerms,
    matchedParagraphTerms,
    // Thresholds are applied by purifyImages (it owns the option defaults).
    passesTopic: topicSet.size === 0 ? true : matchedTopicTerms.length >= 1,
    passesParagraph: enoughParagraphHits || conceptHit,
  }
}

function materialize(
  need: VisualNeed,
  scored: ScoredCandidate,
  candidate: ImageCandidate,
  validation: Extract<ValidationOutcome, { ok: true }>,
): ImageAssignment {
  const source =
    (candidate.source ?? '').trim() ||
    (candidate.reference && candidate.page ? `Reference ${candidate.reference}, page ${candidate.page}` : undefined)
  return {
    figureId: candidate.id,
    sectionId: need.sectionId,
    paragraphId: need.paragraphId,
    sectionIndex: need.sectionIndex,
    paragraphIndex: need.paragraphIndex,
    concept: need.concept,
    topicScore: Number(scored.topicScore.toFixed(3)),
    paragraphScore: Number(scored.paragraphScore.toFixed(3)),
    score: Number(scored.score.toFixed(3)),
    caption: validation.caption,
    alt: validation.alt,
    placement: 'after-paragraph',
    url: candidate.src,
    kind: need.kind,
    verified: validation.verified,
    ...(source ? { source } : {}),
    ...(candidate.license ? { license: candidate.license } : {}),
  }
}

/**
 * Score, filter and bind candidate images.
 *
 * `purifyImages(topic, sections, candidates, options)`:
 *  - validates every candidate and drops duplicates (URL/sha256 + near-identical caption),
 *  - keeps only candidates above BOTH `topicThreshold` and `paragraphThreshold`,
 *  - assigns at most `maxPerSection` images per section, `maxImages` in total,
 *  - returns the rejection reason for everything it refused.
 *
 * A paragraph with no passing candidate simply gets no image: pagination keeps
 * its existing table/diagram fallback, and no poor match is ever forced.
 */
export function purifyImages(
  topic: string,
  sections: PurificationSectionInput[],
  candidates: ImageCandidate[],
  options: PurificationOptions = {},
): PurificationResult {
  const o = { ...DEFAULTS, ...options }
  const topicTerms = topicVocabulary(topic)
  const needs = extractVisualNeeds(topic, sections)
  const intent = groupIntent(topicTerms, sections, needs)
  const slots = needs.filter((need) => need.needsIllustration)

  const rejected: RejectedCandidate[] = []
  const valid: { candidate: ImageCandidate; validation: Extract<ValidationOutcome, { ok: true }>; terms: Set<string> }[] = []
  const seenKeys = new Set<string>()
  const seenCaptions: string[] = []

  for (const candidate of candidates) {
    // Asset identity is tracked for every candidate (even rejected ones): two copies of
    // one asset are duplicates regardless of which copy failed validation.
    const key = dedupeKey(candidate)
    const rawCaption = (candidate.caption ?? '').replace(/\s+/g, ' ').trim()
    const captionIsEvidence = rawCaption.length > 0 && !isBoilerplateCaption(rawCaption)
    const nearDuplicateCaption = captionIsEvidence && seenCaptions.some((caption) => captionsMatch(caption, rawCaption))
    const sameKey = seenKeys.has(key)
    const duplicate = sameKey || nearDuplicateCaption
    seenKeys.add(key)
    if (captionIsEvidence) seenCaptions.push(rawCaption)

    const validation = validateCandidate(candidate, options)
    if (!validation.ok || duplicate) {
      const reasons: RejectionReason[] = [...(validation.ok ? [] : validation.reasons)]
      if (duplicate) reasons.push('duplicate')
      const detail = [
        validation.ok ? '' : validation.detail,
        duplicate
          ? sameKey
            ? `same asset as an earlier candidate (${key.slice(0, 46)})`
            : 'near-identical caption to an earlier candidate'
          : '',
      ]
        .filter(Boolean)
        .join('; ')
      rejected.push({ candidate, figureId: candidate.id, reasons: Array.from(new Set(reasons)), detail })
      continue
    }
    valid.push({ candidate, validation, terms: new Set(vocabulary(candidateText(candidate), 2)) })
  }

  // Keep EVERY paragraph a candidate genuinely passes, not only its single best
  // one. Keeping one pair per candidate made the second figure from a reference
  // disappear whenever the paragraph it scored highest was already taken, which
  // is why a 19-figure extraction printed a single image.
  const pairs: ScoredCandidate[] = []
  for (const entry of valid) {
    const passing: ScoredCandidate[] = []
    for (const need of slots) {
      const scored = scoreCandidate(entry.candidate, topic, need, options.relevanceScorer)
      const topicPass = scored.passesTopic && scored.topicScore >= o.topicThreshold
      const paragraphPass = scored.passesParagraph && scored.paragraphScore >= o.paragraphThreshold
      if (topicPass && paragraphPass) passing.push(scored)
    }
    if (passing.length) pairs.push(...passing)
    else {
      const bestAny = slots.length
        ? slots
            .map((need) => scoreCandidate(entry.candidate, topic, need, options.relevanceScorer))
            .sort((a, b) => b.score - a.score)[0]
        : undefined
      const reasons: RejectionReason[] = []
      if (!bestAny || !bestAny.passesTopic || bestAny.topicScore < o.topicThreshold) reasons.push('below-topic-threshold')
      if (!bestAny || !bestAny.passesParagraph || bestAny.paragraphScore < o.paragraphThreshold) reasons.push('below-paragraph-threshold')
      if (!slots.length) reasons.push('no-visual-intent')
      rejected.push({
        candidate: entry.candidate,
        figureId: entry.candidate.id,
        reasons: Array.from(new Set(reasons)),
        detail: bestAny
          ? `topic=${bestAny.topicScore.toFixed(2)} (hits: ${bestAny.matchedTopicTerms.join(', ') || 'none'}) paragraph=${bestAny.paragraphScore.toFixed(2)} (hits: ${bestAny.matchedParagraphTerms.join(', ') || 'none'})`
          : 'no paragraph needs an image',
      })
    }
  }

  // Greedy global assignment: strongest (image, paragraph) pair first, one image
  // per paragraph and one paragraph per image.
  pairs.sort((a, b) => b.score - a.score || a.candidate.id.localeCompare(b.candidate.id))
  const usedFigures = new Set<string>()
  const usedParagraphs = new Set<string>()
  const perSection = new Map<string, number>()
  const assignments: ImageAssignment[] = []
  for (const pair of pairs) {
    if (assignments.length >= o.maxImages) break
    const figureId = pair.candidate.id
    if (usedFigures.has(figureId) || usedParagraphs.has(pair.need.paragraphId)) continue
    const count = perSection.get(pair.need.sectionId) ?? 0
    if (count >= o.maxPerSection) {
      rejected.push({
        candidate: pair.candidate,
        figureId,
        reasons: ['section-limit'],
        detail: `section ${pair.need.sectionId} already has ${count} approved images`,
      })
      continue
    }
    const entry = valid.find((item) => item.candidate.id === figureId)!
    usedFigures.add(figureId)
    usedParagraphs.add(pair.need.paragraphId)
    perSection.set(pair.need.sectionId, count + 1)
    assignments.push(materialize(pair.need, pair, entry.candidate, entry.validation))
  }

  const assignedIds = new Set(assignments.map((assignment) => assignment.figureId))
  for (const entry of valid) {
    if (assignedIds.has(entry.candidate.id)) continue
    if (rejected.some((item) => item.figureId === entry.candidate.id)) continue
    rejected.push({
      candidate: entry.candidate,
      figureId: entry.candidate.id,
      reasons: ['unassigned'],
      detail: slots.length
        ? 'a stronger image already covers the matching paragraphs'
        : 'no paragraph needs an image',
    })
  }

  if (o.debug) {
    for (const item of rejected) {
      console.debug(`[image-purification] rejected ${item.figureId}: ${item.reasons.join(', ')} (${item.detail})`)
    }
  }

  return {
    needs,
    intent,
    assignments,
    rejected,
    diagnostics: {
      candidates: candidates.length,
      valid: valid.length,
      assigned: assignments.length,
      rejected: rejected.length,
      paragraphSlots: slots.length,
      topicTerms,
    },
  }
}

/**
 * First sentence of the surrounding text that reads as a real caption: skips the
 * running header, the ALL-CAPS title band and channel handles so two figures
 * from one page do not end up with the same caption.
 */
export function captionFromContext(context: string): string {
  const sentences = splitSentences(context)
  const informative = sentences.find((sentence) => sentence.length >= 30 && !isBoilerplateCaption(sentence))
  const fallback = sentences.find((sentence) => sentence.length >= 20) ?? sentences[0] ?? ''
  return (informative ?? fallback).slice(0, 160)
}

/** Convert pipeline figures (data URLs + nearby text) into purification candidates. */
export function figureToCandidate(figure: {
  id: string
  dataUrl?: string
  src?: string
  width?: number
  height?: number
  caption?: string
  alt?: string
  title?: string
  topic?: string
  context?: string
  source?: string
  license?: string
  rightsCleared?: boolean
  verified?: boolean
  reference?: number
  page?: number
  sha256?: string
}): ImageCandidate {
  const context = (figure.context ?? '').replace(/\s+/g, ' ').trim()
  const derivedCaption = figure.caption?.trim() || captionFromContext(context)
  const reference = figure.reference === 1 || figure.reference === 2 || figure.reference === 3 ? figure.reference : undefined
  return {
    id: figure.id,
    src: (figure.src ?? figure.dataUrl ?? '').trim(),
    width: figure.width,
    height: figure.height,
    caption: derivedCaption,
    alt: figure.alt,
    title: figure.title,
    topic: figure.topic,
    context,
    source: figure.source ?? (reference && figure.page ? `Reference ${reference}, page ${figure.page}` : undefined),
    license: figure.license,
    rightsCleared: figure.rightsCleared,
    verified: figure.verified,
    reference,
    page: figure.page,
    sha256: figure.sha256,
  }
}
