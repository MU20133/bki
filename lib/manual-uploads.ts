import { assetIdentity, sectionIdFor, validateCandidate, type ImageCandidate } from './image-purification'
import { buildPieces, paginate, type Piece } from './pagination'
import { layoutParagraphTexts } from './image-purification'
import {
  clampPageCount,
  type Figure,
  type FigureBinding,
  type GeneratedDocument,
  type Language,
  type ProductType,
} from './types'

/**
 * Manual, page-targeted image uploads.
 *
 * The editor can pin one uploaded asset to an exact page of the finished
 * booklet. A manual upload is deliberately *additive*: it never removes or
 * reorders composed content, it must carry provenance (caption + source +
 * rights), it is de-duplicated against every fetched figure, and it is only
 * accepted on a page that already carries body text so it cannot displace the
 * fixed page geometry (cover, at-a-glance or references pages).
 */

export type ManualUpload = {
  id: string
  /** Data URL, blob URL or root-relative path. Never a bare http URL. */
  src: string
  /** Exact 1-based page the image must print on. */
  targetPage: number
  caption: string
  /** Provenance exactly as supplied by the editor (never inferred). */
  source: string
  license?: string
  alt?: string
  width?: number
  height?: number
  rightsCleared?: boolean
  sha256?: string
  /** Optional explicit anchors; resolved from `targetPage` when omitted. */
  sectionId?: string
  paragraphId?: string
}

export type ManualUploadRejection =
  | 'invalid-src'
  | 'invalid-target-page'
  | 'missing-metadata'
  | 'license-blocked'
  | 'duplicate'
  | 'unbindable-page'
  | 'page-limit'

export type ManualUploadIssue = { id: string; reasons: ManualUploadRejection[]; detail: string }

export type ManualPlacement = {
  uploadId: string
  figureId: string
  targetPage: number
  sectionId: string
  sectionIndex: number
  paragraphId: string
  paragraphIndex: number
}

export type ManualUploadPlan = {
  accepted: ManualUpload[]
  rejected: ManualUploadIssue[]
  placements: ManualPlacement[]
}

type PageInfo = {
  /** Section in force at the end of the page (continuation anchor). */
  sectionIndex: number | null
  /** Sections whose heading piece is printed on this page, in reading order. */
  sections: number[]
  paragraphs: { sectionIndex: number; paragraphIndex: number }[]
}

/**
 * Which section/paragraph each page actually carries, using the same
 * buildPieces + paginate pair the renderers use. Section pieces are emitted in
 * document order, so a running counter maps them back to `doc.sections`.
 */
function paginateWithSections(
  doc: GeneratedDocument,
  figures: Figure[],
  productType: ProductType,
  language: Language,
  pageCount: number,
): { pages: Piece[][]; info: PageInfo[] } {
  const pages = paginate(buildPieces(doc, figures, productType, language), pageCount).pages
  const info: PageInfo[] = pages.map(() => ({ sectionIndex: null, sections: [], paragraphs: [] }))
  let current = -1
  pages.forEach((page, pageIndex) => {
    for (const piece of page) {
      if (piece.kind === 'section') {
        current += 1
        info[pageIndex].sectionIndex = current
        info[pageIndex].sections.push(current)
        continue
      }
      if (piece.kind !== 'paragraph' || current < 0) continue
      const texts = layoutParagraphTexts(doc.sections[current]?.body ?? '')
      const index = texts.indexOf(piece.text)
      if (index >= 0) info[pageIndex].paragraphs.push({ sectionIndex: current, paragraphIndex: index })
    }
    if (info[pageIndex].sectionIndex === null) info[pageIndex].sectionIndex = current >= 0 ? current : null
  })
  return { pages, info }
}

/** First section/paragraph that can host an image on `targetPage`. */
export function resolveTargetSlot(
  doc: GeneratedDocument,
  figures: Figure[],
  productType: ProductType,
  language: Language,
  pageCount: number,
  targetPage: number,
): { sectionIndex: number; paragraphIndex: number } | null {
  const { pages, info } = paginateWithSections(doc, figures, productType, language, pageCount)
  const page = info[targetPage - 1]
  if (!page || page.sectionIndex === null) return null
  if (!doc.sections[page.sectionIndex]) return null
  // The cover and the references sheet are fixed furniture: an image there would
  // push the template's own geometry, so they are never valid targets.
  if (pages[targetPage - 1]?.some((piece) => piece.kind === 'cover' || piece.kind === 'references')) return null
  // A real prose paragraph on the target page is the anchor that keeps the
  // figure on that page after re-flow; headings alone are not enough. Prefer
  // the section that owns most of the page's prose, tie-broken by order.
  const counts = new Map<number, number>()
  for (const entry of page.paragraphs) counts.set(entry.sectionIndex, (counts.get(entry.sectionIndex) ?? 0) + 1)
  const owner = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0]
  if (owner === undefined) return null
  return [...page.paragraphs].reverse().find((entry) => entry.sectionIndex === owner) ?? null
}

export type PlanOptions = {
  pageCount: number
  productType: ProductType
  language: Language
  /** Figures already in the booklet (fetched or previously approved). */
  figures?: Figure[]
  maxPerPage?: number
}

/**
 * Validate, de-duplicate and place manual uploads before they reach a document.
 * Nothing is mutated here; `applyManualUploads` performs the binding.
 */
export function planManualUploads(
  doc: GeneratedDocument,
  uploads: ManualUpload[],
  options: PlanOptions,
): ManualUploadPlan {
  const pageCount = clampPageCount(options.pageCount)
  const maxPerPage = Math.max(1, Math.floor(options.maxPerPage ?? 1))
  const accepted: ManualUpload[] = []
  const rejected: ManualUploadIssue[] = []
  const placements: ManualPlacement[] = []
  const { pages } = paginateWithSections(doc, options.figures ?? [], options.productType, options.language, pageCount)

  const seen = new Set((options.figures ?? []).map((figure) => assetIdentity({ src: figure.dataUrl, sha256: figure.sha256 })))
  const perPage = new Map<number, number>()

  uploads.forEach((upload, index) => {
    const id = upload.id?.trim() || `manual-${index + 1}`
    const reasons: ManualUploadRejection[] = []
    const details: string[] = []

    const candidate: ImageCandidate = {
      id,
      src: (upload.src ?? '').trim(),
      width: upload.width,
      height: upload.height,
      caption: upload.caption,
      alt: upload.alt,
      source: upload.source,
      license: upload.license,
      rightsCleared: upload.rightsCleared,
      verified: true,
      sha256: upload.sha256,
    }
    const validation = validateCandidate(candidate, { requireCaption: true, requireSource: true })
    if (!validation.ok) {
      reasons.push(...validation.reasons.map((reason) =>
        reason === 'license-blocked' ? 'license-blocked' as const : reason === 'missing-metadata' ? 'missing-metadata' as const : 'invalid-src' as const,
      ))
      details.push(validation.detail)
    }

    const targetPage = Math.round(Number(upload.targetPage))
    if (!Number.isInteger(targetPage) || targetPage < 1 || targetPage > pageCount) {
      reasons.push('invalid-target-page')
      details.push(`targetPage ${upload.targetPage} is outside 1..${pageCount}`)
    }

    const identity = assetIdentity({ src: candidate.src, sha256: candidate.sha256 })
    if (seen.has(identity)) {
      reasons.push('duplicate')
      details.push('the same asset is already attached to this booklet')
    }

    let slot: { sectionIndex: number; paragraphIndex: number } | null = null
    if (!reasons.length) {
      slot = resolveTargetSlot(doc, options.figures ?? [], options.productType, options.language, pageCount, targetPage)
      if (!slot) {
        reasons.push('unbindable-page')
        details.push(`page ${targetPage} carries no body text to anchor an image to`)
      }
    }
    if (slot && (perPage.get(targetPage) ?? 0) >= maxPerPage) {
      reasons.push('page-limit')
      details.push(`page ${targetPage} already has ${perPage.get(targetPage)} manual image(s)`)
    } else if (slot) {
      const figuresOnPage = pages[targetPage - 1]?.filter((piece) => piece.kind === 'figure').length ?? 0
      if (figuresOnPage + (perPage.get(targetPage) ?? 0) >= 3) {
        reasons.push('page-limit')
        details.push(`page ${targetPage} already reaches the 3-visual page cap`)
      }
    }

    if (reasons.length || !slot) {
      rejected.push({ id, reasons: Array.from(new Set(reasons)), detail: details.join('; ') })
      return
    }

    seen.add(identity)
    perPage.set(targetPage, (perPage.get(targetPage) ?? 0) + 1)
    accepted.push({ ...upload, id })
    placements.push({
      uploadId: id,
      figureId: `MANUAL-${id}`,
      targetPage,
      sectionId: sectionIdFor(slot.sectionIndex),
      sectionIndex: slot.sectionIndex,
      paragraphId: `${sectionIdFor(slot.sectionIndex)}-p-${String(slot.paragraphIndex + 1).padStart(2, '0')}`,
      paragraphIndex: slot.paragraphIndex,
    })
  })

  return { accepted, rejected, placements }
}

/** Manual uploads become ordinary `Figure`s so every renderer/exporter sees them. */
export function manualUploadsToFigures(uploads: ManualUpload[]): Figure[] {
  return uploads.map((upload, index) => ({
    // `reference` is a 1|2 slot; manual provenance lives in `source`, never invented.
    reference: 1 as const,
    page: upload.targetPage,
    dataUrl: (upload.src ?? '').trim(),
    width: Number(upload.width) || 0,
    height: Number(upload.height) || 0,
    context: upload.caption,
    caption: upload.caption,
    alt: upload.alt ?? upload.caption,
    source: upload.source,
    license: upload.license,
    tier: 'manual_upload',
    id: `MANUAL-${upload.id?.trim() || index + 1}`,
    generatedSvg: false,
  }))
}

export type ApplyManualResult = {
  doc: GeneratedDocument
  figures: Figure[]
  plan: ManualUploadPlan
  /** True when the page count is still exactly the requested one. */
  pageCountPreserved: boolean
}

/**
 * Bind the accepted manual uploads to their sections/paragraphs. Existing
 * section figures are preserved (this is additive), and the resulting booklet
 * is re-paginated to prove the sheet count did not change.
 */
export function applyManualUploads(
  doc: GeneratedDocument,
  figures: Figure[],
  uploads: ManualUpload[],
  options: PlanOptions,
): ApplyManualResult {
  const plan = planManualUploads(doc, uploads, { ...options, figures })
  const manualFigures = manualUploadsToFigures(plan.accepted)
  if (!plan.accepted.length) {
    return { doc, figures, plan, pageCountPreserved: true }
  }

  const bySection = new Map<number, ManualPlacement[]>()
  for (const placement of plan.placements) {
    const list = bySection.get(placement.sectionIndex) ?? []
    list.push(placement)
    bySection.set(placement.sectionIndex, list)
  }

  const sections = doc.sections.map((section, index) => {
    const placements = bySection.get(index)
    if (!placements?.length) return section
    const bindings: FigureBinding[] = placements.map((placement) => ({
      figureId: placement.figureId,
      sectionId: placement.sectionId,
      paragraphId: placement.paragraphId,
      sectionIndex: placement.sectionIndex,
      paragraphIndex: placement.paragraphIndex,
      concept: plan.accepted.find((upload) => upload.id === placement.uploadId)?.caption ?? '',
      topicScore: 1,
      paragraphScore: 1,
      score: 1,
      caption: plan.accepted.find((upload) => upload.id === placement.uploadId)?.caption ?? '',
      alt: plan.accepted.find((upload) => upload.id === placement.uploadId)?.alt ?? placement.figureId,
      paragraphAlignmentScore: 1,
    }))
    return {
      ...section,
      figureIds: Array.from(new Set([...(section.figureIds ?? []), ...placements.map((p) => p.figureId)])),
      figureBindings: [...(section.figureBindings ?? []), ...bindings],
    }
  })

  const captions = [
    ...doc.figureCaptions,
    ...plan.accepted.map((upload) => ({
      id: `MANUAL-${upload.id}`,
      caption: upload.caption,
      alt: upload.alt ?? upload.caption,
    })),
  ]

  const nextDoc: GeneratedDocument = { ...doc, sections, figureCaptions: captions }
  const nextFigures = [...figures, ...manualFigures]
  const pageCount = clampPageCount(options.pageCount)
  const preserved = paginate(buildPieces(nextDoc, nextFigures, options.productType, options.language), pageCount).pages.length === pageCount

  return { doc: nextDoc, figures: nextFigures, plan, pageCountPreserved: preserved }
}
