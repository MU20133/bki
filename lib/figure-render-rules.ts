import type { Figure, FigureClass } from './types'

export type FigurePlacement =
  | 'side_column'
  | 'full_column_strip'
  | 'single_or_paired'
  | 'bottom_half_page'
  | 'review_required'

export type FigureRenderRule = {
  classification: FigureClass
  placement: FigurePlacement
  /** Width band as a fraction of the text column. */
  minWidthFraction: number
  maxWidthFraction: number
  /** How many figures of this class may share one row. */
  minPerRow: number
  maxPerRow: number
  /** Fixed cell ratio for side-column rows (width / height). */
  fixedCellRatio?: number
  preserveAspectRatio: boolean
  cropAxes: boolean
  grayscaleOnly: boolean
  allowRecolor: boolean
  captionRequired: boolean
  bottomHalfOnly: boolean
  minEffectiveDpi: number
  css: {
    width: string
    maxWidth: string
    maxHeight: string
    objectFit: 'contain'
    aspectRatio?: string
  }
}

export const FIGURE_RENDER_RULES: Record<FigureClass, FigureRenderRule> = {
  clinical_photo: {
    classification: 'clinical_photo',
    placement: 'side_column',
    minWidthFraction: 0.22,
    maxWidthFraction: 0.42,
    minPerRow: 2,
    maxPerRow: 4,
    fixedCellRatio: 0.8,
    preserveAspectRatio: true,
    cropAxes: false,
    grayscaleOnly: false,
    allowRecolor: false,
    captionRequired: false,
    bottomHalfOnly: false,
    minEffectiveDpi: 200,
    css: { width: '100%', maxWidth: '42%', maxHeight: '260px', objectFit: 'contain' },
  },
  ecg_waveform: {
    classification: 'ecg_waveform',
    placement: 'full_column_strip',
    minWidthFraction: 0.6,
    maxWidthFraction: 0.85,
    minPerRow: 1,
    maxPerRow: 1,
    preserveAspectRatio: true,
    cropAxes: false,
    grayscaleOnly: false,
    allowRecolor: false,
    captionRequired: false,
    bottomHalfOnly: false,
    minEffectiveDpi: 200,
    css: { width: '85%', maxWidth: '85%', maxHeight: '220px', objectFit: 'contain' },
  },
  radiology: {
    classification: 'radiology',
    placement: 'single_or_paired',
    minWidthFraction: 0.3,
    maxWidthFraction: 0.48,
    minPerRow: 1,
    maxPerRow: 2,
    preserveAspectRatio: true,
    cropAxes: false,
    grayscaleOnly: true,
    allowRecolor: false,
    captionRequired: false,
    bottomHalfOnly: false,
    minEffectiveDpi: 200,
    css: { width: '100%', maxWidth: '48%', maxHeight: '300px', objectFit: 'contain' },
  },
  diagram_algo: {
    classification: 'diagram_algo',
    placement: 'bottom_half_page',
    minWidthFraction: 0.55,
    maxWidthFraction: 1,
    minPerRow: 1,
    maxPerRow: 2,
    preserveAspectRatio: true,
    cropAxes: false,
    grayscaleOnly: false,
    allowRecolor: false,
    captionRequired: true,
    bottomHalfOnly: true,
    minEffectiveDpi: 200,
    css: { width: '100%', maxWidth: '100%', maxHeight: '360px', objectFit: 'contain' },
  },
  ambiguous: {
    classification: 'ambiguous',
    placement: 'review_required',
    minWidthFraction: 0.4,
    maxWidthFraction: 1,
    minPerRow: 1,
    maxPerRow: 1,
    preserveAspectRatio: true,
    cropAxes: false,
    grayscaleOnly: false,
    allowRecolor: false,
    captionRequired: true,
    bottomHalfOnly: true,
    minEffectiveDpi: 200,
    css: { width: '100%', maxWidth: '100%', maxHeight: '340px', objectFit: 'contain' },
  },
}

export function figureClassFor(figure: Figure): FigureClass {
  if (figure.imageClass && FIGURE_RENDER_RULES[figure.imageClass]) return figure.imageClass
  switch (figure.visualCategory) {
    case 'CLINICAL_PHOTOGRAPH':
    case 'DERMATOLOGICAL_IMAGE':
    case 'OPHTHALMOLOGICAL_IMAGE':
    case 'SURGICAL_PHOTOGRAPH':
      return 'clinical_photo'
    case 'ECG_TRACING':
      return 'ecg_waveform'
    case 'RADIOLOGY_IMAGE':
      return 'radiology'
    case 'MEDICAL_DIAGRAM':
    case 'ANATOMICAL_ILLUSTRATION':
    case 'MEDICAL_INFOGRAPHIC':
    case 'MEDICAL_CHART':
      return 'diagram_algo'
    default:
      return 'ambiguous'
  }
}

export function figureRenderRule(figure: Figure): FigureRenderRule {
  return FIGURE_RENDER_RULES[figureClassFor(figure)]
}

/** Inline style shared by the HTML/PDF renderers so every class follows its rule. */
export function figureRenderStyle(figure: Figure): string {
  const rule = figureRenderRule(figure)
  const parts = [
    'display:block',
    'height:auto',
    `width:${rule.css.width}`,
    `max-width:${rule.css.maxWidth}`,
    `max-height:${rule.css.maxHeight}`,
    'object-fit:contain',
    'margin:0 auto',
  ]
  if (rule.grayscaleOnly) parts.push('filter:grayscale(1)')
  if (!rule.allowRecolor) parts.push('image-rendering:auto')
  return parts.join(';')
}

export function figureClassAttributes(figure: Figure): string {
  const rule = figureRenderRule(figure)
  return [
    `data-figure-class="${rule.classification}"`,
    `data-figure-placement="${rule.placement}"`,
    `data-caption-required="${rule.captionRequired ? 'true' : 'false'}"`,
    `data-min-effective-dpi="${rule.minEffectiveDpi}"`,
  ].join(' ')
}
