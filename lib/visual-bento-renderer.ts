import { renderDocumentHtml, type RenderOptions } from './render-document'
import type { DesignSpec, Figure, GeneratedDocument, Language, ProductType, ThemeColors } from './types'

/**
 * Visual Bento + Infographic preview entry point.
 *
 * Historically this built the fragmented two-column "bento card" grid: a fixed
 * 2-column card layout that clipped/fragmented images and never produced the
 * single full-width page split. It now delegates to the shared single-page
 * layout engine (buildPieces -> paginate -> splitCardZones -> renderDocumentHtml)
 * so every preview and export uses ONE unified full-width page: a top text-only
 * zone and a bottom visuals-only zone.
 *
 * Kept as a separate exported function so the preview can keep asking for the
 * bento/chrome variants without duplicating page logic. The actual rendering is
 * the classic single-split renderer.
 */
export type BentoRenderInput = {
  logoDataUrl?: string
  manualHandle?: string
  footerBrandText?: string
  doc: GeneratedDocument
  design: DesignSpec
  figures: Figure[]
  language: Language
  productType?: ProductType
  includeR1?: boolean
  ref1Name: string
  ref1Sources: string[]
  ref2Name?: string
  ref2Sources: string[]
  targetPages: number
  theme: ThemeColors
  subject: string
}

/**
 * Track how many figures were extracted / validated / matched / rendered so the
 * preview console can expose the image pipeline health (and make dropped images
 * diagnosable instead of silent).
 */
const figureLog = (counts: { extracted: number; matched: number; rendered: number }) => {
  // eslint-disable-next-line no-console
  console.info('[bki-figures]', `extracted ${counts.extracted}`, `matched ${counts.matched}`, `rendered ${counts.rendered}`)
}

export function renderVisualBentoHtml(input: BentoRenderInput): string {
  const { doc, design, figures, language, ref1Name, ref1Sources, ref2Sources, targetPages, theme, subject } = input
  const productType = input.productType ?? 'brochure'

  const options: RenderOptions = {
    doc,
    design,
    figures,
    productType,
    language,
    ref1Name,
    ref1Sources,
    includeR1: input.includeR1,
    ref2Sources,
    ...(input.ref2Name ? { ref2Name: input.ref2Name } : {}),
    subject,
    targetPages,
    theme,
  }

  const html = renderDocumentHtml(options)
  const rendered = (html.match(/data-visual-kind="image"/g) ?? []).length
  const extracted = figures.length
  const matched = figures.filter((figure) => Boolean(figure.dataUrl && figure.dataUrl.trim().length > 10)).length
  figureLog({ extracted, matched, rendered })
  return html
}