import { renderBarChartSvg, renderMindMapSvg } from './generated-visuals'
import type { Piece } from './pagination'

/**
 * Fixed page model for every booklet page.
 *
 * A page is one A4 sheet split into two horizontal zones:
 *
 *   TOP    text only   — headings, paragraphs, bullets, tables, callouts
 *   BOTTOM visual only — images, infographics, charts, mind maps
 *
 * The ratios live here (and nowhere else) so the HTML preview, the print/PDF
 * CSS and the pagination budget all agree on the same geometry.
 */
export const PAGE_MODEL = {
  widthMm: 210,
  heightMm: 297,
  marginTopMm: 14,
  marginBottomMm: 26,
  marginXmm: 14,
  /** Default split: ~60% text / ~40% visuals. */
  textZoneRatio: 0.6,
  visualZoneRatio: 0.4,
  /** Gap between the zones. */
  zoneGapMm: 3.5,
  /** A page never shows more than this many visuals. */
  maxVisualsPerPage: 3,
  /** Gap inside the visual grid. */
    /** Clinical/explanatory images allowed per page (hard cap), aligned with the visual grid so every bound figure that survives pagination still renders instead of being silently dropped. */
  maxClinicalFiguresPerPage: 3,
  visualGapMm: 2.4,
} as const

export const PAGE_CONTENT_HEIGHT_MM =
  PAGE_MODEL.heightMm - PAGE_MODEL.marginTopMm - PAGE_MODEL.marginBottomMm

export const TEXT_ZONE_MM = PAGE_CONTENT_HEIGHT_MM * PAGE_MODEL.textZoneRatio
export const VISUAL_ZONE_MM = PAGE_CONTENT_HEIGHT_MM * PAGE_MODEL.visualZoneRatio

/**
 * Prose budget for one full A4 text page at this template's type scale and
 * margins (~560 words). The composer targets only the reserved text zone, so
 * the prompt and the pagination budget cannot drift apart.
 */
export const FULL_PAGE_WORDS = 560
/** Words the top text zone can hold, with headroom for headings, tables and captions. */
export const TEXT_ZONE_WORDS = Math.max(180, Math.round(FULL_PAGE_WORDS * PAGE_MODEL.textZoneRatio * 0.92))

export const VISUAL_KINDS = ['image', 'infographic', 'chart', 'mind-map'] as const
export type VisualKind = (typeof VISUAL_KINDS)[number]

/**
 * One visual aid as the layout sees it, independent of which Piece produced
 * it. Fetched images carry `url`; visuals generated from the booklet's own
 * content carry inline markup (SVG) in `data`.
 */
export type Visual = {
  id: string
  kind: VisualKind
  sectionId?: string
  paragraphId?: string
  title: string
  alt: string
  caption: string
  /** Provenance exactly as supplied by the pipeline — never invented. */
  source?: string
  /** Rights text exactly as supplied by the pipeline — never invented. */
  license?: string
  /** Inline generated markup (SVG / HTML). */
  data?: string
  /** Renderable image source for fetched assets. */
  url?: string
}

const VISUAL_PIECES = new Set<Piece['kind']>(['figure', 'diagram', 'chart', 'mindmap'])

export const isVisualPiece = (piece: Piece): boolean => VISUAL_PIECES.has(piece.kind)

export function visualKindFor(piece: Piece): VisualKind | null {
  switch (piece.kind) {
    case 'figure':
      return 'image'
    case 'diagram':
      return 'infographic'
    case 'chart':
      return 'chart'
    case 'mindmap':
      return 'mind-map'
    default:
      return null
  }
}

/** Split a page into its text zone and its visual zone, preserving order. */
export function splitPageZones(page: Piece[]): { text: Piece[]; visuals: Piece[] } {
  const text: Piece[] = []
  const visuals: Piece[] = []
  for (const piece of page) (isVisualPiece(piece) ? visuals : text).push(piece)
  return { text, visuals }
}

/** Adapter from an already-laid-out Piece to the layout-level Visual descriptor. */
export function visualForPiece(piece: Piece): Visual | null {
  switch (piece.kind) {
    case 'figure':
      return {
        id: piece.figure.id,
        kind: 'image',
        title: piece.caption || piece.alt || piece.figure.id,
        alt: piece.alt,
        caption: piece.caption,
        url: piece.figure.dataUrl,
        source: `Reference ${piece.figure.reference}, page ${piece.figure.page}`,
      }
    case 'diagram':
      return {
        id: `infographic-${piece.variant}-${piece.heading}`,
        kind: 'infographic',
        title: piece.heading,
        alt: piece.heading,
        caption: piece.items.slice(0, 2).join(' · '),
      }
    case 'chart':
      return {
        id: `chart-${piece.heading}`,
        kind: 'chart',
        title: piece.heading,
        alt: `${piece.heading}: ${piece.series.map((entry) => `${entry.label} ${entry.value}${piece.unit ?? ''}`).join(', ')}`,
        caption: piece.caption ?? '',
        data: renderBarChartSvg(piece.series, { title: piece.heading, unit: piece.unit }),
      }
    case 'mindmap':
      return {
        id: `mindmap-${piece.heading}`,
        kind: 'mind-map',
        title: piece.heading,
        alt: `${piece.heading}: ${piece.branches.map((branch) => branch.label).join(', ')}`,
        caption: piece.caption ?? '',
        data: renderMindMapSvg(piece.root, piece.branches.map((branch) => ({ label: branch.label, items: branch.items ?? [] })), { title: piece.heading }),
      }
    default:
      return null
  }
}

/**
 * Split a laid-out page into its two zones for the single full-width card:
 *
 *   TOP    text only    — headings, prose, bullets, tables, callouts
 *   BOTTOM visuals only — the single approved clinical image (max one per page)
 *                         plus generated infographics/charts/curves.
 *
 * Clinical/explanatory `figure` pieces are hard-capped at one per page: the first
 * in reading order wins and the rest are dropped, so a page can never become an
 * image flood. Generated diagrams and infographics are layout furniture and stay
 * in the visual zone.
 */
export function splitCardZones(page: Piece[]): { text: Piece[]; visuals: Piece[] } {
  const text: Piece[] = []
  const visuals: Piece[] = []
  let clinicalFigures = 0
  for (const piece of page) {
    if (piece.kind === 'figure') {
      if (clinicalFigures >= PAGE_MODEL.maxClinicalFiguresPerPage) continue
      clinicalFigures += 1
    }
    if (isVisualPiece(piece) || piece.kind === 'figure') visuals.push(piece)
    else text.push(piece)
  }
  return { text, visuals }
}

/** Clinical images only, in reading order — used to enforce the one-per-page rule. */
export function clinicalFiguresOnPage(page: Piece[]): Piece[] {
  return page.filter((piece) => piece.kind === 'figure').slice(0, PAGE_MODEL.maxClinicalFiguresPerPage)
}
