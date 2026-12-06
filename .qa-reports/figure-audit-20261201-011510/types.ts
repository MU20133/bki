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
export const MAX_SOURCE_PAGES = 450
export const MAX_SOURCE_BYTES = 80 * 1024 * 1024

/** A single hard ceiling shared by the composer, renderer and every exporter. */
export function clampPageCount(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return TARGET_PAGE_MIN
  return Math.min(TARGET_PAGE_MAX, Math.max(1, Math.round(number)))
}

export const LANGUAGES = [
  { value: 'en', label: 'English', dir: 'ltr' },
  { value: 'ar', label: 'Ã˜Â§Ã™â€žÃ˜Â¹Ã˜Â±Ã˜Â¨Ã™Å Ã˜Â©', dir: 'rtl' },
  { value: 'fr', label: 'FranÃƒÂ§ais', dir: 'ltr' },
] as const
export type Language = (typeof LANGUAGES)[number]['value']

export type PageText = {
  page: number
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
  primary: '#A47C48',
  secondary1: '#4A4A4A',
  secondary2: '#D4B483',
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

export type Figure = {
  id: string
  reference: 1 | 2
  page: number
  dataUrl: string
  width: number
  height: number
  context: string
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
  heading: string
  body: string
  sources: { reference: 1 | 2; page: number }[]
  figureIds: string[]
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



