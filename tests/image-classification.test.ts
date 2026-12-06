import { describe, test, expect } from 'vitest'
import {
  classifyDocumentPageRole,
  classifyVisualImage,
  classifyFigure,
  isHardExcludedRole,
  isMedicalVisualCategory,
  countClassification,
} from '../lib/image-classification'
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
    width: 800,
    height: 600,
    reference: 1,
    page: 1,
    context: 'Medical figure used for retrieval classification tests.',
    ...overrides,
  }
}

describe('document page classification', () => {
  test('recognizes table of contents', () => {
    const r = classifyDocumentPageRole('Table of Contents\nChapter 1 ...', 2, 10)
    expect(r.role).toBe('TABLE_OF_CONTENTS')
  })

  test('recognizes copyright page', () => {
    const r = classifyDocumentPageRole('Copyright 2024 All rights reserved', 2, 10)
    expect(r.role).toBe('COPYRIGHT_PAGE')
  })

  test('recognizes figure page', () => {
    const r = classifyDocumentPageRole('Figure 1. Eyelid lesion close-up', 5, 10)
    expect(r.role).toBe('FIGURE_PAGE')
  })

  test('book cover is hard excluded', () => {
    expect(isHardExcludedRole('BOOK_COVER')).toBe(true)
  })
})

describe('visual image classification', () => {
  test('classifies eyelid image as ophthalmological clinical photograph', () => {
    const v = classifyVisualImage({ caption: 'Close-up clinical photograph of an eyelid showing a localized lesion', topic: 'Eyelid lesion' })
    expect(v.primary).toBe('OPHTHALMOLOGICAL_IMAGE')
  })

  test('classifies ECG tracing', () => {
    const v = classifyVisualImage({ caption: 'ECG tracing showing ST elevation', topic: 'Cardiology' })
    expect(v.primary).toBe('ECG_TRACING')
  })

  test('classifies histopathology', () => {
    const v = classifyVisualImage({ caption: 'Histopathology slide H&E', topic: 'Pathology' })
    expect(v.primary).toBe('HISTOPATHOLOGY_IMAGE')
  })

  test('medical categories recognized', () => {
    expect(isMedicalVisualCategory('OPHTHALMOLOGICAL_IMAGE')).toBe(true)
    expect(isMedicalVisualCategory('DECORATIVE_IMAGE')).toBe(false)
  })
})

describe('figure classification', () => {
  test('eyelid clinical photograph is accepted', () => {
    const fig = makeFigure({ caption: 'Close-up clinical photograph of an eyelid lesion', topic: 'Ophthalmology eyelid condition' })
    const c = classifyFigure(fig, 'Ophthalmology eyelid and ocular clinical conditions')
    expect(c.visualCategory).toBe('OPHTHALMOLOGICAL_IMAGE')
    expect(c.accepted).toBe(true)
    expect(c.medicalRelevance).toBe(true)
  })

  test('book cover figure is rejected', () => {
    const fig = makeFigure({ caption: 'Book cover image', topic: 'Cover' })
    const c = classifyFigure(fig, 'Any subject')
    expect(c.accepted).toBe(false)
  })

  test('countClassification returns accepted/rejected', () => {
    const figs = [
      makeFigure({ id: 'a', caption: 'Eyelid lesion', topic: 'Ophthalmology', sha256: 'h1' }),
      makeFigure({ id: 'b', caption: 'Book cover', topic: 'Cover', sha256: 'h2' }),
    ]
    const counts = countClassification(figs, 'Ophthalmology')
    expect(counts.total).toBe(2)
    expect(counts.accepted).toBe(1)
    expect(counts.rejected).toBe(1)
  })
})
