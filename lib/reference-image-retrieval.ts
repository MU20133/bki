import { sha256Hex } from '@/lib/sha256'
import type { Figure, MedicalFigureType, FigureWire } from '@/lib/types'

/**
 * Reference-aware medical image retrieval.
 *
 * Extends the existing educational image endpoint so that when a reference image is
 * supplied, the engine retrieves authentic clinical diagnostic images belonging to the
 * same diagnostic image family and visual presentation style, rather than only producing
 * generic pharmacological mechanism infographics.
 */

export type VisualCategory =
  | 'ECG_DIAGNOSTIC_TRACING'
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

export interface ReferenceImageProfile {
  referenceImageUrl?: string
  visualCategory?: VisualCategory
  subcategory?: string[]
  /** Descriptive caption of what the reference image shows; used to bias query generation. */
  visualDescription?: string
}

const STOP = new Set([
  'size', 'drug', 'drugs', 'page', 'pages', 'figure', 'figures', 'table', 'tables',
  'clinical', 'medical', 'therapy', 'treatment', 'patient', 'patients', 'effect', 'effects',
  'mechanism', 'action', 'overview', 'summary', 'study', 'result', 'results', 'group', 'level',
  'levels', 'rate', 'risk', 'data', 'type', 'form', 'case', 'cases', 'generic', 'example',
])

/**
 * Map a visual category to the ranked queries that describe authentic diagnostic images
 * in that family.  These are the default queries; additional queries are generated
 * dynamically from the subject and reference description.
 */
const DIAGNOSTIC_QUERY_TEMPLATES: Record<VisualCategory, string[]> = {
  ECG_DIAGNOSTIC_TRACING: [
    '12 lead ECG diagnostic tracing',
    'ECG with calibration grid and labeled leads',
    'clinical electrocardiogram figure textbook',
    '12-lead electrocardiogram original recording',
    'ECG rhythm strip with P waves QRS T waves',
    'dual chamber pacemaker ECG tracing',
    'atrial ventricular pacing ECG',
    'pacemaker rhythm electrocardiogram clinical',
    'ECG pacing spikes before QRS complexes',
    'authentic ECG waveform grid background',
  ],
  EEG_TRACING: [
    'multichannel EEG recording clinical',
    'electroencephalogram seizure pattern tracing',
    'EEG brain wave recording figure',
    'clinical EEG textbook figure',
    'abnormal EEG waveform example',
  ],
  EMG_NCS_TRACING: [
    'electromyography waveform diagnostic recording',
    'nerve conduction study tracing figure',
    'EMG NCS diagnostic waveform comparison',
    'clinical neurophysiology tracing textbook',
  ],
  RESPIRATORY_CURVE: [
    'spirometry curve clinical recording',
    'flow-volume loop pulmonary function test',
    'respiratory function graph diagnostic',
    'pulmonary function test figure textbook',
  ],
  CARDIOVASCULAR_TRACING: [
    'arterial pressure waveform recording',
    'hemodynamic pressure tracing clinical figure',
    'Doppler waveform cardiovascular',
    'vascular pressure recording diagnostic',
  ],
  ECHOCARDIOGRAM: [
    'echocardiography image clinical figure',
    'echocardiogram diagnostic image textbook',
    'transthoracic echocardiogram original image',
  ],
  HEMODYNAMIC_TRACING: [
    'central venous pressure tracing',
    'pulmonary artery pressure recording',
    'hemodynamic monitoring waveform clinical figure',
  ],
  XRAY_IMAGE: [
    'authentic chest X-ray clinical image',
    'diagnosis X-ray figure textbook',
    'original radiographic image clinical',
  ],
  CT_MRI_SLICE: [
    'CT slice diagnostic image clinical',
    'MRI slice original figure textbook',
    'cross-sectional imaging diagnostic figure',
  ],
  ULTRASOUND_IMAGE: [
    'ultrasound diagnostic image clinical figure',
    'sonography original image textbook',
  ],
  ANGIOGRAPHY_IMAGE: [
    'angiographic image clinical figure',
    'coronary angiography diagnostic image',
    'original angiogram textbook figure',
  ],
  HISTOPATHOLOGY_SLIDE: [
    'histopathology slide microscopic image',
    'H&E stained tissue section clinical figure',
    'original histopathology image textbook',
  ],
  CYTOLOGY_IMAGE: [
    'cytology microscopic image diagnostic',
    'cell morphology figure textbook',
  ],
  GENERAL_MEDICAL_DIAGRAM: [
    'clinical medical figure original',
    'diagnostic medical image figure textbook',
  ],
}

/**
 * Determine the visual category from the supplied profile, falling back to keyword
 * recognition in the reference description when the category is not explicitly set.
 */
function resolveVisualCategory(profile: ReferenceImageProfile): VisualCategory | undefined {
  if (profile.visualCategory) return profile.visualCategory
  const text = [
    profile.visualDescription,
    profile.subcategory?.join(' '),
    profile.referenceImageUrl,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
    .replace(/\s+/g, ' ')

  if (/ecg|electrocardiogram|electrocardiograph|12-lead|12 lead|pacing spike|rhythm strip|lead i|lead ii|lead iii|lead avr|lead avl|lead avf|lead v[1-6]|qrs complex|p wave|t wave/.test(text)) {
    return 'ECG_DIAGNOSTIC_TRACING'
  }
  if (/eeg|electroencephalogram|brain wave|seizure pattern|multichannel eeg/.test(text)) {
    return 'EEG_TRACING'
  }
  if (/emg|electromyogram|nerve conduction|ncs|neurophysiology/.test(text)) {
    return 'EMG_NCS_TRACING'
  }
  if (/spirometry|flow-volume|flow volume|pulmonary function|respirat/.test(text)) {
    return 'RESPIRATORY_CURVE'
  }
  if (/echocardiogram|echocardiography|doppler waveform|hemodynamic|pressure tracing|arterial pressure|central venous|cardiovascular trac/.test(text)) {
    return 'CARDIOVASCULAR_TRACING'
  }
  if (/echocardiogram|echo cardiogram/.test(text)) {
    return 'ECHOCARDIOGRAM'
  }
  if (/x-ray|xray|radiograph|chest x/.test(text)) {
    return 'XRAY_IMAGE'
  }
  if (/ct slice|mri slice|cross-sectional|magnetic resonance|computed tomography/.test(text)) {
    return 'CT_MRI_SLICE'
  }
  if (/ultrasound|sonograph|sonogram/.test(text)) {
    return 'ULTRASOUND_IMAGE'
  }
  if (/angiograph|coronary angiogram|angiogram/.test(text)) {
    return 'ANGIOGRAPHY_IMAGE'
  }
  if (/histopatholog|microscopic tissue|h&e|hematoxylin eosin|tissue section|histologi/.test(text)) {
    return 'HISTOPATHOLOGY_SLIDE'
  }
  if (/cytolog|cell morpholog|cytology/.test(text)) {
    return 'CYTOLOGY_IMAGE'
  }
  return undefined
}

/**
 * Generate multiple retrieval queries for a diagnostic image family, combining:
 *  - the default diagnostic-category templates,
 *  - subject-derived clinical terms,
 *  - reference-description-derived terms.
 */
export function generateRetrievalQueries(
  subject: string,
  profile: ReferenceImageProfile,
  category: VisualCategory | undefined,
): string[] {
  const queries = new Set<string>()

  // Default templates for the recognized category.
  if (category && DIAGNOSTIC_QUERY_TEMPLATES[category]) {
    for (const template of DIAGNOSTIC_QUERY_TEMPLATES[category]) {
      queries.add(template)
    }
  }

  // Reference-description-derived terms (prioritized so they survive the 16-query cap).
  const description = profile.visualDescription
  if (description) {
    const terms = description
      .replace(/[^a-zA-Z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((t) => t.length >= 4 && !STOP.has(t.toLowerCase()))
    for (const term of terms) {
      queries.add(`${term} clinical tracing diagnostic`)
    }
  }

  // Subcategory-specific queries.
  for (const sub of profile.subcategory ?? []) {
    const clean = sub.replace(/[^a-zA-Z0-9\s-]/g, ' ').trim()
    if (clean) queries.add(`${clean} diagnostic figure`)
  }

  // Subject-derived clinical terms.
  const subjectTokens = subject
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4 && !STOP.has(t.toLowerCase()))
  for (const token of subjectTokens) {
    queries.add(`${token} diagnostic figure clinical`)
    queries.add(`${token} original recording figure`)
    queries.add(`${token} textbook figure`)
  }

  if (queries.size === 0) {
    queries.add(`${subject} diagnostic figure clinical`)
    queries.add(`${subject} original recording figure`)
  }

  return [...queries].slice(0, 16)
}

/**
 * Score how well a retrieved figure matches the visual reference requirements.
 *
 * The score reflects:
 *  1. diagnostic category match (does it belong to the expected family?),
 *  2. clinical subject similarity (does the caption name the subject?),
 *  3. presence of diagnostic structure cues (grid, leads, pacing spikes, rhythm strip),
 *  4. source reliability (textbook/publication/novelty cues),
 *  5. caption quality (figure-level caption present).
 */
export function scoreVisualMatch(
  figure: { caption?: string; topic?: string; medicalFigureType?: MedicalFigureType },
  category: VisualCategory | undefined,
  subject: string,
  profile: ReferenceImageProfile,
): number {
  const text = `${figure.topic} ${figure.caption}`.replace(/\s+/g, ' ').toLowerCase()
  let score = 0

  // 1. Diagnostic category match.
  if (category) {
    if (figure.medicalFigureType && figure.medicalFigureType === category) {
      score += 0.45
    } else {
      const categoryKeywords: Record<string, string[]> = {
        ECG_DIAGNOSTIC_TRACING: ['ecg', 'electrocardiogram', '12-lead', '12 lead', 'lead i', 'lead ii', 'lead iii', 'lead avr', 'lead avl', 'lead avf', 'v1', 'v2', 'v3', 'v4', 'v5', 'v6', 'qrs', 'p wave', 't wave', 'rhythm strip', 'pacing spike', 'pacemaker'],
        EEG_TRACING: ['eeg', 'electroencephalogram', 'brain wave', 'seizure', 'multichannel'],
        EMG_NCS_TRACING: ['emg', 'electromyogram', 'nerve conduction', 'ncs'],
        RESPIRATORY_CURVE: ['spirometry', 'flow-volume', 'flow volume', 'pulmonary function', 'respiratory'],
        CARDIOVASCULAR_TRACING: ['pressure tracing', 'hemodynamic', 'doppler', 'arterial pressure', 'central venous', 'cardiovascular'],
        ECHOCARDIOGRAM: ['echocardiogram', 'echocardiography'],
        HEMODYNAMIC_TRACING: ['pressure tracing', 'hemodynamic', 'central venous', 'pulmonary artery'],
        XRAY_IMAGE: ['x-ray', 'xray', 'radiograph', 'chest x', 'radiographic'],
        CT_MRI_SLICE: ['ct slice', 'mri slice', 'computed tomography', 'magnetic resonance', 'cross-sectional'],
        ULTRASOUND_IMAGE: ['ultrasound', 'sonograph', 'sonogram'],
        ANGIOGRAPHY_IMAGE: ['angiograph', 'angiogram', 'coronary'],
        HISTOPATHOLOGY_SLIDE: ['histopatholog', 'histologi', 'h&e', 'hematoxylin', 'eosin', 'tissue section', 'microscopic'],
        CYTOLOGY_IMAGE: ['cytolog', 'cell morpholog'],
      }
      const keywords = categoryKeywords[category] ?? []
      if (keywords.some((kw) => text.includes(kw))) {
        score += 0.3
      }
    }
  }

  // 2. Clinical subject similarity.
  const subjectTokens = subject
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 4)
  const subjectHits = subjectTokens.filter((t) => text.includes(t.toLowerCase()))
  if (subjectHits.length > 0) {
    score += Math.min(0.3, subjectHits.length * 0.07)
  }

  // 3. Diagnostic structure cues.
  const structureCues = [
    'grid', 'calibration', 'lead', 'p wave', 'qrs', 't wave', 'pacing spike',
    'rhythm strip', 'label', 'figure', 'tracing', 'waveform', 'recording',
  ]
  const cueHits = structureCues.filter((c) => text.includes(c))
  score += Math.min(0.18, cueHits.length * 0.025)

  // 4. Source reliability cues (textbook/publication/novelty indicators).
  const sourceCues = ['textbook', 'publication', 'journal', 'figure', 'original', 'clinical', 'diagnostic', 'reference', 'chapter', 'plate', 'print']
  const sourceHits = sourceCues.filter((c) => text.includes(c))
  score += Math.min(0.12, sourceHits.length * 0.02)

  // 5. Caption quality.
  if ((figure.caption ?? '').trim().length >= 12) {
    score += 0.05
  }

  return Math.min(1, score)
}

/**
 * Build a Figure from a retrieved diagnostic image representation.
 */
export function figureFromRetrievedImage(params: {
  id: string
  src: string
  caption: string
  topic: string
  medicalFigureType: MedicalFigureType
  visualCategory: VisualCategory
  width?: number
  height?: number
  sha256?: string
  provenance?: { sourceReference?: number; sourcePage?: number; sourceUrl?: string; originalCaption?: string; figureId?: string; publicationTitle?: string; copyright?: string }
}): Figure {
  const caption = params.caption.replace(/\s+/g, ' ').trim()
  const topic = params.topic.replace(/\s+/g, ' ').trim()
  const hash = params.sha256 || sha256Hex(`${params.src}::${caption}`)
  return {
    id: params.id,
    reference: 1,
    page: params.provenance?.sourcePage ?? 1,
    context: caption,
    tier: 'extracted_reference',
    topic,
    relevanceScore: 0,
    dataUrl: params.src,
    src: params.src,
    width: params.width ?? 0,
    height: params.height ?? 0,
    sha256: hash,
    caption,
    alt: caption,
    medicalFigureType: params.medicalFigureType,
    provenance:
      params.provenance ?? {
        sourceReference: undefined,
        sourcePage: undefined,
        sourceUrl: params.src,
        originalCaption: caption,
      },
  }
}

/**
 * Filter retrieved figures to those that meet the minimum visual relevance for the
 * reference category.  Infographics (generated SVG) are never substituted for authentic
 * diagnostic tracings; they are dropped here rather than accepted.
 */
export function filterDiagnosticFigures(
  figures: Figure[],
  category: VisualCategory | undefined,
  subject: string,
  profile: ReferenceImageProfile,
  minScore = 0.18,
): Figure[] {
  return figures
    .map((figure) => ({
      figure,
      score: scoreVisualMatch(figure as { caption: string; topic: string; medicalFigureType?: MedicalFigureType }, category, subject, profile),
    }))
    .filter((entry) => {
      // Reject generated infographics when a diagnostic category is requested.
      if (category && entry.figure.tier === 'generated_svg') return false
      return entry.score >= minScore
    })
    .sort((a, b) => b.score - a.score)
    .map((entry) => entry.figure)
}
