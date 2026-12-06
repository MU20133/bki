import type { Figure } from './types'
import { figureImageSrc } from './types'

export type DocumentPageRole =
  | 'BOOK_COVER'
  | 'BACK_COVER'
  | 'TITLE_PAGE'
  | 'COPYRIGHT_PAGE'
  | 'TABLE_OF_CONTENTS'
  | 'PREFACE'
  | 'CHAPTER_CONTENT'
  | 'CLINICAL_CASE_PAGE'
  | 'FIGURE_PAGE'
  | 'TABLE_PAGE'
  | 'REFERENCES_PAGE'
  | 'INDEX_PAGE'
  | 'UNKNOWN_PAGE'

export type VisualImageCategory =
  | 'CLINICAL_PHOTOGRAPH'
  | 'DERMATOLOGICAL_IMAGE'
  | 'OPHTHALMOLOGICAL_IMAGE'
  | 'SURGICAL_PHOTOGRAPH'
  | 'RADIOLOGY_IMAGE'
  | 'ECG_TRACING'
  | 'EEG_EMG_TRACING'
  | 'HISTOPATHOLOGY_IMAGE'
  | 'MICROSCOPY_IMAGE'
  | 'ANATOMICAL_ILLUSTRATION'
  | 'MEDICAL_DIAGRAM'
  | 'MEDICAL_INFOGRAPHIC'
  | 'MEDICAL_CHART'
  | 'CLINICAL_REFERENCE_TABLE'
  | 'NON_MEDICAL_IMAGE'
  | 'DECORATIVE_IMAGE'
  | 'BOOK_COVER_IMAGE'
  | 'UNKNOWN_IMAGE'

export type ImageClassification = {
  documentRole: DocumentPageRole
  documentConfidence: number
  visualCategory: VisualImageCategory
  secondaryVisualCategory?: VisualImageCategory
  visualConfidence: number
  medicalRelevance: boolean
  relevanceConfidence: number
  accepted: boolean
  rejectionReason?: string
  needsReview: boolean
}

const HARD_EXCLUDED_ROLES: DocumentPageRole[] = ['BOOK_COVER', 'BACK_COVER']
const CONDITIONAL_EXCLUDED_ROLES: DocumentPageRole[] = [
  'TABLE_OF_CONTENTS',
  'INDEX_PAGE',
  'COPYRIGHT_PAGE',
  'REFERENCES_PAGE',
]
const NON_MEDICAL_VISUAL: VisualImageCategory[] = [
  'NON_MEDICAL_IMAGE',
  'DECORATIVE_IMAGE',
  'BOOK_COVER_IMAGE',
]

export function isHardExcludedRole(role: DocumentPageRole): boolean {
  return HARD_EXCLUDED_ROLES.includes(role)
}

export function isMedicalVisualCategory(category: VisualImageCategory): boolean {
  return !NON_MEDICAL_VISUAL.includes(category) && category !== 'UNKNOWN_IMAGE'
}

export function classifyDocumentPageRole(text: string, pageNumber = 1, totalPages = 1): { role: DocumentPageRole; confidence: number } {
  const lower = (text || '').toLowerCase()
  if (/\btable of contents\b|\bcontents\b/.test(lower) && lower.length < 1200) {
    return { role: 'TABLE_OF_CONTENTS', confidence: 0.9 }
  }
  if (/\bcopyright\b|\ball rights reserved\b/.test(lower)) {
    return { role: 'COPYRIGHT_PAGE', confidence: 0.9 }
  }
  if (/\bindex\b/.test(lower) && lower.length < 1500) {
    return { role: 'INDEX_PAGE', confidence: 0.8 }
  }
  if (/\breferences\b|\bbibliography\b/.test(lower) && !/\bfigure\b/.test(lower)) {
    return { role: 'REFERENCES_PAGE', confidence: 0.8 }
  }
  if (/\bpreface\b|\bforeword\b/.test(lower)) {
    return { role: 'PREFACE', confidence: 0.8 }
  }
  if (/back\s*cover/.test(lower)) {
    return { role: 'BACK_COVER', confidence: 0.9 }
  }
  if (pageNumber === 1 && totalPages > 1 && /title|cover/.test(lower)) {
    return { role: 'BOOK_COVER', confidence: 0.7 }
  }
  if (pageNumber === totalPages && totalPages > 1 && /cover/.test(lower)) {
    return { role: 'BACK_COVER', confidence: 0.7 }
  }
  if (/\bfigure\s*\d+|\bfig\.\s*\d+/.test(lower)) {
    return { role: 'FIGURE_PAGE', confidence: 0.85 }
  }
  if (/\bchapter\b/.test(lower)) {
    return { role: 'CHAPTER_CONTENT', confidence: 0.7 }
  }
  return { role: 'UNKNOWN_PAGE', confidence: 0.4 }
}

function visualCategoryFromText(text: string, width?: number, height?: number): VisualImageCategory {
  const lower = (text || '').toLowerCase()
  if (/eyelid|eye|ocular|ophthalm|retina|conjunctiv/.test(lower)) return 'OPHTHALMOLOGICAL_IMAGE'
  if (/dermatolog|skin lesion|melanoma|rash/.test(lower)) return 'DERMATOLOGICAL_IMAGE'
  if (/surgic|operative|incision/.test(lower)) return 'SURGICAL_PHOTOGRAPH'
  if (/\becg\b|electrocardi/.test(lower)) return 'ECG_TRACING'
  if (/\beeg\b|\bemg\b/.test(lower)) return 'EEG_EMG_TRACING'
  if (/histopatholog/.test(lower)) return 'HISTOPATHOLOGY_IMAGE'
  if (/microscop|microscopy/.test(lower)) return 'MICROSCOPY_IMAGE'
  if (/x-ray|xray|radiolog|\bct\b|\bmri\b|ultrasound|echo|tomograph|cxr/.test(lower)) return 'RADIOLOGY_IMAGE'
  if (/anatom/.test(lower)) return 'ANATOMICAL_ILLUSTRATION'
  if (/infographic/.test(lower)) return 'MEDICAL_INFOGRAPHIC'
  if (/chart|graph/.test(lower)) return 'MEDICAL_CHART'
  if (/diagram|scheme|algorithm|flowchart|pathway/.test(lower)) return 'MEDICAL_DIAGRAM'
  if (/table/.test(lower)) return 'CLINICAL_REFERENCE_TABLE'
  if (/cover/.test(lower)) return 'BOOK_COVER_IMAGE'
  if (/decorative|ornament/.test(lower)) return 'DECORATIVE_IMAGE'
  return 'CLINICAL_PHOTOGRAPH'
}

function isLikelyNonMedical(text: string): boolean {
  const lower = (text || '').toLowerCase()
  return /cover|logo|decorative|ornament|background/.test(lower)
}

export function classifyVisualImage(input: {
  caption?: string
  topic?: string
  filename?: string
  width?: number
  height?: number
  pdfObjectType?: string
  colorMode?: 'color' | 'grayscale' | 'monochrome'
  visualContent?: string
  ocrText?: string
  nearbyText?: string
}): { primary: VisualImageCategory; secondary?: VisualImageCategory; confidence: number } {
  const textParts = [input.caption, input.topic, input.filename, input.visualContent, input.ocrText, input.nearbyText]
  const text = textParts.filter(Boolean).join(' ')
  const hasTextSignal = text.trim().length > 0
  const textLower = text.toLowerCase()
  // Never classify from dimensions/grayscale/aspect ratio alone: require a textual signal.
  let primary: VisualImageCategory = hasTextSignal ? visualCategoryFromText(text) : 'UNKNOWN_IMAGE'

  const pdfType = (input.pdfObjectType || '').toLowerCase()
  const isVector = /vector/.test(pdfType)
  const colorMode = input.colorMode

  if (input.width && input.height && hasTextSignal) {
    const ratio = input.width / Math.max(1, input.height)
    const hasSpecificCategory = /ecg|electrocardi|x-ray|xray|radiolog|ct|mri|ultrasound|histopatholog|microscop|anatom|diagram|chart|graph|algorithm/.test(textLower)
    // ECG rhythm strips: wide horizontal strip (2.5-5.0) AND (monochrome color mode or ECG text).
    const ecgColorOk = !colorMode || colorMode === 'monochrome' || colorMode === 'grayscale'
    if (ratio >= 2.5 && ratio <= 6.0 && !hasSpecificCategory && !isLikelyNonMedical(text) && ecgColorOk) {
      primary = 'ECG_TRACING'
    }
    // Small images only reclassified when text explicitly indicates microscopy/histology.
    if (Math.min(input.width, input.height) < 120 && !isLikelyNonMedical(text) && primary === 'CLINICAL_PHOTOGRAPH') {
      if (/histopatholog|pathology/.test(textLower)) primary = 'HISTOPATHOLOGY_IMAGE'
      else if (/microscop|microscopy/.test(textLower)) primary = 'MICROSCOPY_IMAGE'
    }
    // Radiology: grayscale color mode can support a radiology text hint but cannot alone decide.
    if (colorMode === 'grayscale' && /x-ray|xray|radiolog|tomograph|cxr|ct|mri|echo|ultrasound/.test(textLower)) {
      primary = 'RADIOLOGY_IMAGE'
    }
  }

  // Vector diagrams with labels: require text signal mentioning diagram/anatomy/algorithm.
  if (isVector && /diagram|anatom|algorithm|pathway|flowchart|scheme/.test(textLower)) {
    primary = /anatom/.test(textLower) ? 'ANATOMICAL_ILLUSTRATION' : 'MEDICAL_DIAGRAM'
  }

  if (isLikelyNonMedical(text)) {
    return { primary: 'DECORATIVE_IMAGE', confidence: 0.7 }
  }
  if (/cover/.test(textLower)) {
    return { primary: 'BOOK_COVER_IMAGE', confidence: 0.7 }
  }

  // Confidence from multiple signals.
  let confidence = hasTextSignal ? 0.7 : 0.3
  const signals: number[] = []
  if (hasTextSignal) signals.push(1)
  if (input.width && input.height) signals.push(1)
  if (colorMode) signals.push(1)
  if (pdfType) signals.push(1)
  if (input.ocrText) signals.push(1)
  if (input.nearbyText) signals.push(1)
  const signalCount = signals.length
  confidence = Math.min(0.95, 0.4 + signalCount * 0.1)
  if (primary === 'CLINICAL_PHOTOGRAPH') confidence = Math.min(confidence, 0.65)
  if (primary === 'UNKNOWN_IMAGE') confidence = Math.min(confidence, 0.35)

  // NEEDS_REVIEW handled by caller; low confidence here indicates uncertainty.
  return { primary, secondary: primary === 'CLINICAL_PHOTOGRAPH' ? undefined : 'CLINICAL_PHOTOGRAPH', confidence }
}

export function classifyMedicalRelevance(figure: Figure, subject: string): { relevant: boolean; confidence: number; reason: string } {
  const text = `${figure.topic} ${figure.caption}`.toLowerCase()
  const subjectTerms = subject.toLowerCase().split(/\s+/).filter((w) => w.length > 3)
  const hits = subjectTerms.filter((term) => text.includes(term))
  const score = subjectTerms.length ? hits.length / Math.min(8, subjectTerms.length) : 0.5
  if (score >= 0.25) return { relevant: true, confidence: Math.max(0.5, score), reason: 'subject-term-overlap' }
  // Clinical photos without labels may still be relevant; accept when category is medical.
  const category = figure.visualCategory ?? figure.medicalFigureType
  if (typeof category === 'string' && isMedicalVisualCategory(category as VisualImageCategory)) {
    return { relevant: true, confidence: 0.5, reason: 'medical-category-default' }
  }
  if (typeof category === 'string' && /ECG|TRACING|RADIOLOGY|HISTOLOGY|MICROSCOPY|ANATOMICAL|DIAGRAM|CHART/.test(category)) {
    return { relevant: true, confidence: 0.5, reason: 'medical-category-default' }
  }
  return { relevant: false, confidence: 0.4, reason: 'low-subject-overlap' }
}

export function classifyFigure(figure: Figure, subject = ''): ImageClassification {
  const text = `${figure.topic} ${figure.caption}`
  const docRoleResult = classifyDocumentPageRole(text)
  const visual = classifyVisualImage({
    caption: figure.caption,
    topic: figure.topic,
    filename: figure.provenance?.publicationTitle,
    width: figure.width,
    height: figure.height,
    pdfObjectType: figure.pdfObjectType,
    colorMode: figure.colorMode,
    ocrText: figure.ocrText,
    nearbyText: figure.nearbyText,
    visualContent: figure.visualContent,
  })
  const relevance = classifyMedicalRelevance({ ...figure, visualCategory: visual.primary } as Figure, subject)

  let accepted = true
  let rejectionReason: string | undefined
  const placeholderMarkers = /replace\s+with\s+real\s+image|placeholder|sample|unverified\s+mockup|mockup/i
  if (placeholderMarkers.test(`${text} ${figureImageSrc(figure)}`)) {
    accepted = false
    rejectionReason = 'placeholder-image'
  } else if (isHardExcludedRole(docRoleResult.role)) {
    accepted = false
    rejectionReason = `hard-excluded-role:${docRoleResult.role}`
  } else if (CONDITIONAL_EXCLUDED_ROLES.includes(docRoleResult.role) && !/\bfigure\b/i.test(text)) {
    accepted = false
    rejectionReason = `conditional-excluded-role:${docRoleResult.role}`
  } else if (NON_MEDICAL_VISUAL.includes(visual.primary)) {
    accepted = false
    rejectionReason = `non-medical-visual:${visual.primary}`
  } else if (!relevance.relevant) {
    accepted = false
    rejectionReason = `irrelevant:${relevance.reason}`
  }

  const needsReview = docRoleResult.confidence < 0.6 || visual.confidence < 0.6 || relevance.confidence < 0.5

  return {
    documentRole: docRoleResult.role,
    documentConfidence: docRoleResult.confidence,
    visualCategory: visual.primary,
    secondaryVisualCategory: visual.secondary,
    visualConfidence: visual.confidence,
    medicalRelevance: relevance.relevant,
    relevanceConfidence: relevance.confidence,
    accepted,
    rejectionReason,
    needsReview,
  }
}

export function isMedicalFigure(figure: Figure, subject = ''): boolean {
  return classifyFigure(figure, subject).accepted
}

/**
 * Organized registry of the medical image types found in OHCM 10e, with the handling
 * rules applied to each type during extraction, classification and rendering.
 */
export type OhcmImageType = {
  id: string
  label: string
  category: VisualImageCategory
  pdfObject: string
  dimensions: { min: number; max: number }
  aspectRatioRange?: [number, number]
  colorMode: 'color' | 'grayscale' | 'monochrome'
  handling: string
}

export const OHCM_IMAGE_TYPES: OhcmImageType[] = [
  {
    id: 'clinical_photograph',
    label: 'Clinical Photographs (Image XObject)',
    category: 'CLINICAL_PHOTOGRAPH',
    pdfObject: 'Image XObject',
    dimensions: { min: 100, max: 340 },
    colorMode: 'color',
    handling: 'Crop to drawn artwork; preserve color; accept clinical photos and blood slices.',
  },
  {
    id: 'ecg_rhythm_strip',
    label: 'ECG Rhythm Strips (Wide Raster / Vector)',
    category: 'ECG_TRACING',
    pdfObject: 'Wide Raster / Vector',
    dimensions: { min: 100, max: 2000 },
    aspectRatioRange: [2.5, 5.0],
    colorMode: 'monochrome',
    handling: 'Preserve wide horizontal aspect ratio (2.5-5.0); keep grayscale/monochrome; do not crop to square.',
  },
  {
    id: 'radiology_image',
    label: 'X-ray, Tomography and Echo (CXR, CT, MRI, Echo – Grayscale XObject)',
    category: 'RADIOLOGY_IMAGE',
    pdfObject: 'Grayscale XObject',
    dimensions: { min: 100, max: 2000 },
    colorMode: 'grayscale',
    handling: 'Preserve grayscale; no color saturation; keep full imaging field.',
  },
  {
    id: 'anatomical_diagram',
    label: 'Anatomical Diagrams and Algorithms (Vector + Labels)',
    category: 'ANATOMICAL_ILLUSTRATION',
    pdfObject: 'Vector + Labels',
    dimensions: { min: 100, max: 2000 },
    colorMode: 'color',
    handling: 'Render vector paths and text labels; preserve labels inside the diagram.',
  },
]

// Convenience aliases for callers that use a different name.
export const OHCM_IMAGE_TYPE_HANDLERS = OHCM_IMAGE_TYPES
export const MEDICAL_IMAGE_TYPE_REGISTRY = OHCM_IMAGE_TYPES
export const IMAGE_TYPE_REGISTRY = OHCM_IMAGE_TYPES
export const IMAGE_TYPES = OHCM_IMAGE_TYPES

export type ConfusionSample = {
  actual: VisualImageCategory
  predicted: VisualImageCategory
  needsReview?: boolean
}

export type ConfusionMatrix = {
  labels: VisualImageCategory[]
  matrix: Record<string, Record<string, number>>
  total: number
  correct: number
  falsePositives: Record<string, number>
  falseNegatives: Record<string, number>
  needsReview: number
  accuracyByCategory: Record<string, number>
}

export function buildConfusionMatrix(samples: ConfusionSample[]): ConfusionMatrix {
  const labels = Array.from(new Set(samples.flatMap((s) => [s.actual, s.predicted]))) as VisualImageCategory[]
  const matrix: Record<string, Record<string, number>> = {}
  for (const a of labels) {
    matrix[a] = {}
    for (const p of labels) matrix[a][p] = 0
  }
  const falsePositives: Record<string, number> = {}
  const falseNegatives: Record<string, number> = {}
  const categoryTotals: Record<string, number> = {}
  const categoryCorrect: Record<string, number> = {}
  let correct = 0
  let needsReview = 0
  for (const sample of samples) {
    matrix[sample.actual][sample.predicted] = (matrix[sample.actual][sample.predicted] ?? 0) + 1
    categoryTotals[sample.actual] = (categoryTotals[sample.actual] ?? 0) + 1
    if (sample.actual === sample.predicted) {
      correct++
      categoryCorrect[sample.actual] = (categoryCorrect[sample.actual] ?? 0) + 1
    } else {
      falseNegatives[sample.actual] = (falseNegatives[sample.actual] ?? 0) + 1
      falsePositives[sample.predicted] = (falsePositives[sample.predicted] ?? 0) + 1
    }
    if (sample.needsReview) needsReview++
  }
  const accuracyByCategory: Record<string, number> = {}
  for (const label of labels) {
    const total = categoryTotals[label] ?? 0
    accuracyByCategory[label] = total ? (categoryCorrect[label] ?? 0) / total : 0
  }
  return { labels, matrix, total: samples.length, correct, falsePositives, falseNegatives, needsReview, accuracyByCategory }
}

// Aliases for callers using different names.
export const confusionMatrix = buildConfusionMatrix
export const generateConfusionMatrix = buildConfusionMatrix
export const buildClassificationReport = buildConfusionMatrix

export function countClassification(figures: Figure[], subject = '') {
  const counts = {
    total: figures.length,
    accepted: 0,
    rejected: 0,
    byRole: {} as Record<string, number>,
    byVisual: {} as Record<string, number>,
    needsReview: 0,
  }
  for (const figure of figures) {
    const c = classifyFigure(figure, subject)
    if (c.accepted) counts.accepted++
    else counts.rejected++
    counts.byRole[c.documentRole] = (counts.byRole[c.documentRole] ?? 0) + 1
    counts.byVisual[c.visualCategory] = (counts.byVisual[c.visualCategory] ?? 0) + 1
    if (c.needsReview) counts.needsReview++
  }
  return counts
}
