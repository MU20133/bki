import { describe, test, expect } from 'vitest'
import { classifyVisualImage, classifyFigure, isMedicalVisualCategory, buildConfusionMatrix } from '../lib/image-classification'
import { OHCM_IMAGE_TYPES, IMAGE_TYPES, MEDICAL_IMAGE_TYPE_REGISTRY, IMAGE_TYPE_REGISTRY } from '../lib/image-classification'
import type { Figure } from '../lib/types'

function makeFigure(overrides: Partial<Figure> = {}): Figure {
  return {
    id: 'fig-1',
    tier: 'extracted_reference',
    sectionId: '',
    topic: 'Medical figure',
    relevanceScore: 0,
    src: 'https://example.com/img.jpg',
    sha256: 'hash-1',
    caption: 'caption',
    alt: 'alt',
    provenance: { sourceReference: 2, sourcePage: 1 },
    dataUrl: 'data:image/png;base64,AAAAAAAA',
    reference: 1,
    page: 1,
    context: 'Medical figure used for retrieval classification tests.',
    width: 800,
    height: 600,
    ...overrides,
  }
}

describe('cross-category confusion cases', () => {
  test('eyelid photograph vs microscopy', () => {
    const v = classifyVisualImage({ caption: 'Close-up clinical photograph of an eyelid lesion', topic: 'Eyelid', width: 200, height: 150 })
    expect(v.primary).toBe('OPHTHALMOLOGICAL_IMAGE')
  })

  test('blood smear vs clinical photograph', () => {
    const v = classifyVisualImage({ caption: 'Blood smear showing malaria parasites', topic: 'Hematology', width: 300, height: 220 })
    // Text does not indicate microscopy/histology, so stays clinical photograph.
    expect(v.primary).toBe('CLINICAL_PHOTOGRAPH')
  })

  test('ECG strip vs generic medical chart', () => {
    const v = classifyVisualImage({ caption: 'ECG rhythm strip lead II', topic: 'Cardiology', width: 1600, height: 400, colorMode: 'monochrome' })
    expect(v.primary).toBe('ECG_TRACING')
  })

  test('chest X-ray vs grayscale histology', () => {
    const v = classifyVisualImage({ caption: 'Chest X-ray PA view', topic: 'Radiology', width: 1024, height: 1024, colorMode: 'grayscale' })
    expect(v.primary).toBe('RADIOLOGY_IMAGE')
  })

  test('anatomical illustration vs medical algorithm', () => {
    const a = classifyVisualImage({ caption: 'Anatomical diagram of the heart', topic: 'Anatomy', width: 800, height: 600 })
    expect(a.primary).toBe('ANATOMICAL_ILLUSTRATION')
    const b = classifyVisualImage({ caption: 'Algorithm for acute coronary syndrome management', topic: 'Cardiology', width: 800, height: 600 })
    expect(b.primary).toBe('MEDICAL_DIAGRAM')
  })

  test('book cover vs full-page medical figure', () => {
    const cover = classifyFigure(makeFigure({ caption: 'Book cover image', topic: 'Cover' }), 'Any subject')
    expect(cover.accepted).toBe(false)
    const fig = classifyFigure(makeFigure({ caption: 'Figure 3.2 Cardiac conduction pathway', topic: 'Cardiology', width: 900, height: 700 }), 'Cardiology')
    expect(fig.accepted).toBe(true)
  })
})

describe('multi-signal: not dimensions alone', () => {
  test('wide aspect ratio without text does not become ECG', () => {
    const v = classifyVisualImage({ width: 1600, height: 400 })
    expect(v.primary).not.toBe('ECG_TRACING')
    expect(v.primary).toBe('UNKNOWN_IMAGE')
  })

  test('grayscale color mode without text does not become radiology', () => {
    const v = classifyVisualImage({ width: 512, height: 512, colorMode: 'grayscale' })
    expect(v.primary).not.toBe('RADIOLOGY_IMAGE')
  })
})

describe('raster vs vector figures', () => {
  test('raster clinical photo', () => {
    const v = classifyVisualImage({ caption: 'Clinical photograph of skin lesion', topic: 'Dermatology', pdfObjectType: 'image_xobject', width: 240, height: 180, colorMode: 'color' })
    expect(v.primary).toBe('DERMATOLOGICAL_IMAGE')
  })

  test('vector anatomical diagram', () => {
    const v = classifyVisualImage({ caption: 'Anatomical diagram with labels', topic: 'Anatomy', pdfObjectType: 'vector', width: 900, height: 700 })
    expect(v.primary).toBe('ANATOMICAL_ILLUSTRATION')
  })
})

describe('registry exports are canonical aliases', () => {
  test('all four registries reference the same array', () => {
    expect(OHCM_IMAGE_TYPES).toBe(IMAGE_TYPES)
    expect(OHCM_IMAGE_TYPES).toBe(MEDICAL_IMAGE_TYPE_REGISTRY)
    expect(OHCM_IMAGE_TYPES).toBe(IMAGE_TYPE_REGISTRY)
  })

  test('registry has four entries', () => {
    expect(OHCM_IMAGE_TYPES).toHaveLength(4)
  })
})

describe('confusion matrix', () => {
  test('computes metrics', () => {
    const m = buildConfusionMatrix([
      { actual: 'ECG_TRACING', predicted: 'ECG_TRACING' },
      { actual: 'RADIOLOGY_IMAGE', predicted: 'HISTOPATHOLOGY_IMAGE' },
      { actual: 'CLINICAL_PHOTOGRAPH', predicted: 'CLINICAL_PHOTOGRAPH', needsReview: true },
    ])
    expect(m.total).toBe(3)
    expect(m.correct).toBe(2)
    expect(m.needsReview).toBe(1)
    expect(m.falseNegatives['RADIOLOGY_IMAGE']).toBe(1)
    expect(m.falsePositives['HISTOPATHOLOGY_IMAGE']).toBe(1)
  })
})
