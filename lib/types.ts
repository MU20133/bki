export const PRODUCT_TYPES = [
  { value: 'brochure', label: 'Brochure' },
  { value: 'abstract', label: 'Scientific abstract' },
  { value: 'manual', label: 'Manual' },
  { value: 'factsheet', label: 'Fact sheet' },
  { value: 'poster', label: 'Poster' },
] as const

export type ProductType = (typeof PRODUCT_TYPES)[number]['value']

/** Compliance runs always contain exactly 15 checks; this value is never user-selectable. */
export const FIXED_TEST_COUNT = 15

/** Preset target page counts, rendered as segmented buttons in the workbench. */
export const TARGET_PAGE_COUNTS = [1, 15, 25, 33, 45, 100] as const
export type TargetPageCount = (typeof TARGET_PAGE_COUNTS)[number]

export const TARGET_PAGE_MIN = TARGET_PAGE_COUNTS[0]
export const TARGET_PAGE_MAX = TARGET_PAGE_COUNTS[TARGET_PAGE_COUNTS.length - 1]
export const MAX_SOURCE_PAGES = 120
export const MAX_SOURCE_BYTES = 80 * 1024 * 1024

/**
 * Booklet-wide image budget. The pipeline approves at most these and the renderers
 * must never place more than one clinical image per page.
 */
export const MAX_BOOKLET_IMAGES = 10
export const MIN_BOOKLET_IMAGES = 1
export const MAX_IMAGES_PER_PAGE = 3

/** An approved image bound to the exact section/paragraph it must illustrate. */
export type FigureBinding = {
  figureId: string
  sectionId: string
  paragraphId: string
  sectionIndex: number
  paragraphIndex: number
  concept: string
  topicScore: number
  paragraphScore: number
  score: number
  caption: string
  alt: string
  /** Topic × paragraph alignment strength, used to rank competing assignments. */
  paragraphAlignmentScore?: number
}

/** Highest placement count an individual image may occupy in the booklet. */
export const figureBindingKey = (binding: { figureId: string; paragraphId: string }) =>
  `${binding.figureId}|${binding.paragraphId}`

/** A single hard ceiling shared by the composer, renderer and every exporter. */
export function clampPageCount(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return TARGET_PAGE_MIN
  return Math.min(TARGET_PAGE_MAX, Math.max(1, Math.round(number)))
}

export const LANGUAGES = [
  { value: 'en', label: 'English', dir: 'ltr' },
  { value: 'ar', label: 'Ø§Ù„Ø¹Ø±Ø¨ÙŠØ©', dir: 'rtl' },
  { value: 'fr', label: 'FranÃ§ais', dir: 'ltr' },
] as const
export type Language = (typeof LANGUAGES)[number]['value']

export type PageText = {
  page: number
  /** Source page number before exclusion re-indexing, when the pages were filtered. */
  originalPage?: number
  text: string
  hasImages: boolean
  foot: string
}

export type ParsedPdf = {
  name: string
  pageCount: number
  pages: PageText[]
}

export type DesignPalette = {
  background: string
  text: string
  primary: string
  accent: string
  muted: string
}

/** The three swatches the user can tune; they drive HTML, PDF and PowerPoint exports. */
export type ThemeColors = {
  primary: string
  secondary1: string
  secondary2: string
}

export const DEFAULT_THEME: ThemeColors = {
  primary: '#1E3A5F',
  secondary1: '#B45309',
  secondary2: '#0E7490',
}

export const isHexColor = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value.trim())

export function themeFromDesign(palette: DesignPalette): ThemeColors {
  return {
    primary: isHexColor(palette.primary) ? palette.primary : DEFAULT_THEME.primary,
    secondary1: isHexColor(palette.accent) ? palette.accent : DEFAULT_THEME.secondary1,
    secondary2: isHexColor(palette.muted) ? palette.muted : DEFAULT_THEME.secondary2,
  }
}

/** Geometry and type scale read from the design sample (M). Values are locked to the sample; nothing here is a new template. */
export type DesignLayout = {
  headingFontPx: number
  bodyFontPx: number
  captionFontPx: number
  marginTopMm: number
  marginRightMm: number
  marginBottomMm: number
  marginLeftMm: number
  headerMm: number
  footerMm: number
}

export const DEFAULT_LAYOUT: DesignLayout = {
  headingFontPx: 22,
  bodyFontPx: 15,
  captionFontPx: 13,
  marginTopMm: 16,
  marginRightMm: 16,
  marginBottomMm: 20,
  marginLeftMm: 16,
  headerMm: 30,
  footerMm: 16,
}

export type DesignSpec = {
  sourceName: string
  palette: DesignPalette
  swatches: string[]
  headingFont: string
  bodyFont: string
  detectedFonts: string[]
  /** Geometry, type scale and page furniture cloned from the design sample. */
  layout: DesignLayout
  /** Header line read from the top of the design sample; empty when the sample has none. */
  headerText: string
  /** Footer copied from the design sample: logo (data URL), owner name. Only the reference name changes. */
  footer: { logo: string; owner: string; detectedOwner: string }
  /** Uploaded font files, family name -> data URL, embedded in the output and on the disc. */
  fonts?: Record<string, string>
}

// Visual classification of a figure; mirrors the keys used by
// figure-render-rules.ts and the retrieval layer.
export type FigureClass =
  | 'clinical_photo'
  | 'ecg_waveform'
  | 'radiology'
  | 'diagram_algo'
  | 'ambiguous'

/** Diagnostic image family of a retrieved figure. */
export type MedicalFigureType =
  | 'ecg'
  | 'echo'
  | 'xray'
  | 'ct'
  | 'mri'
  | 'ultrasound'
  | 'pathology'
      | 'scope'
  | 'other'
  // Uppercase manifest/retrieval values.
  | 'CLINICAL_PHOTO'
  | 'ECG_DIAGNOSTIC_TRACING'
  | 'RADIOLOGY'
  | 'MEDICAL_DIAGRAM'
  | 'OTHER_MEDICAL'
  | 'EEG_TRACING'
  | 'EMG_NCS_TRACING'
  | 'RESPIRATORY_CURVE'
  | 'CARDIOVASCULAR_TRACING'
  | 'ECHOCARDIOGRAM'
  | 'HEMODYNAMIC_TRACING'
  | 'XRAY_IMAGE'
  | 'CT_MRI_SLICE'
  | 'ULTRASOUND_IMAGE'
  | 'ANGIOGRAPHY_IMAGE'
  | 'HISTOPATHOLOGY_SLIDE'
  | 'CYTOLOGY_IMAGE'
  | 'GENERAL_MEDICAL_DIAGRAM'
  | 'ANATOMICAL'
  | 'INFOGRAPHIC'
  // Uppercase manifest/retrieval values.
  | 'CLINICAL_PHOTO'
  | 'ECG_DIAGNOSTIC_TRACING'
  | 'RADIOLOGY'
  | 'MEDICAL_DIAGRAM'
  | 'OTHER_MEDICAL'
  | 'EEG_TRACING'
  | 'EMG_NCS_TRACING'
  | 'RESPIRATORY_CURVE'
  | 'CARDIOVASCULAR_TRACING'
  | 'ECHOCARDIOGRAM'
  | 'HEMODYNAMIC_TRACING'
  | 'XRAY_IMAGE'
  | 'CT_MRI_SLICE'
  | 'ULTRASOUND_IMAGE'
  | 'ANGIOGRAPHY_IMAGE'
  | 'HISTOPATHOLOGY_SLIDE'
  | 'CYTOLOGY_IMAGE'
  | 'GENERAL_MEDICAL_DIAGRAM'

/** Wire shape accepted by the reference-image retrieval layer. */
export type FigureWire = {
  id: string
  src: string
  caption: string
  topic: string
  medicalFigureType?: MedicalFigureType
  visualCategory?: string
  width?: number
  height?: number
  sha256?: string
  provenance?: {
    sourceReference?: number
    sourcePage?: number
    sourceUrl?: string
    originalCaption?: string
    figureId?: string
    publicationTitle?: string
    copyright?: string
    captionSource?: string
    generator?: string
  }
}

export type Figure = {
  id: string
  reference: 1 | 2
  page: number
  dataUrl: string
  /** Inline SVG markup for generated SVG figures. */
  svg?: string
  width: number
  height: number
  context: string
  /** Retrieval tier (e.g. extracted_reference / generated_svg). */
  tier?: string
  /** Source file the image came from. */
  sourceFileId?: string
  sourceFileVersion?: string
  /** Source slot inside the document (1..n). */
  sourceSlot?: number | string
  source?: string
  sourceContentHash?: string
  topic?: string
  caption?: string
  figureLabel?: string
  alt?: string
  sha256?: string
  provenance?: FigureWire['provenance']
  classification?: FigureClass
  imageClass?: FigureClass
  classificationConfidence?: number
  visualCategory?: string
  medicalFigureType?: MedicalFigureType
  /** Human-readable licence/rights text exactly as supplied. */
  license?: string
  /** True when generated locally as SVG layout furniture. */
  generatedSvg?: boolean
  colorMode?: 'color' | 'grayscale'
  bookletId?: string
  pdfObjectType?: string
  ocrText?: string
  nearbyText?: string
  visualContent?: string
  /** 0-1 alignment strength when bound to a specific paragraph. */
  /** Section anchor the figure was bound to (when applicable). */
  sectionId?: string
  /** Explicit renderable source, when the caller used one instead of a data URL. */
  src?: string
  /** Generator/model that produced the figure, when known. */
  generator?: string
  relevanceScore?: number
}

/**
 * Renderable source for a figure. Prefers an explicit `src`, then a data URL.
 * Never fabricates a URL: returns an empty string when neither exists so callers
 * can reject the figure instead of silently showing a placeholder.
 */
export function figureImageSrc(figure: Partial<Figure> & { src?: string }): string {
  const explicit = (figure.src ?? '').trim()
  if (explicit) return explicit
  return (figure.dataUrl ?? '').trim()
}

/** Diagnostic image family of a figure, when the source supplied one. */
export function medicalFigureTypeOf(figure: Pick<Figure, 'medicalFigureType'>): MedicalFigureType | undefined {
  return figure.medicalFigureType
}
export type Passage = {
  reference: 1 | 2
  page: number
  score: number
  text: string
}

export type FooterScan = { pages: number[]; list: boolean }

export type ScanResult = {
  footer?: FooterScan
  keywords: string[]
  ref1Coverage: number
  ref1Hits: Passage[]
  ref2Coverage: number
  ref2Hits: Passage[]
}

export type Verification = {
  isPartOfReference: boolean
  confidence: number
  verdict: string
  reason?: string
  mainTopic: string
  subIdeas: string[]
  evidence: { page: number; quote: string }[]
}

export type DocSection = {
  /** Stable anchor id used by the asset binding engine (e.g. sec-01). */
  id?: string
  heading: string
  body: string
  sources: { reference: 1 | 2; page: number }[]
  figureIds: string[]
  /** Paragraph-level placement for the approved figures of this section. */
  figureBindings?: FigureBinding[]
  /** Set when the section has no substantive numbered source; rendered once. */
  evidence?: 'limited' | 'conflicting'
}

export type LifeCycleStage = {
  label: string
  role: string
  detail: string
}

export type LifeCycleData = {
  title: string
  agent: string
  stages: LifeCycleStage[]
  transmission: string
}

export type GeneratedDocument = {
  title: string
  subtitle: string
  lead: string
  sections: DocSection[]
  takeaways: string[]
  figureCaptions: { id: string; caption: string; alt: string }[]
  ref2Evidence: { page: number; quote: string }[]
  lifeCycle?: LifeCycleData
  /** Flat list of every approved, paragraph-bound image in reading order. */
  imageAssignments?: FigureBinding[]
}

export type TestStatus = 'pass' | 'warn' | 'fail' | 'na'

export type TestResult = {
  id: string
  category: string
  name: string
  status: TestStatus
  detail: string
}

export type ComposePayload = Record<string, any>;
