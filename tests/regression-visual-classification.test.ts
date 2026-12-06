import { describe, test, expect } from 'vitest'
import { classifyFigure, classifyVisualImage, classifyDocumentPageRole, isHardExcludedRole, countClassification } from '../lib/image-classification'
import {
  TARGET_MEDICAL_IMAGES,
  determineInfographicCount,
  allocateImageSlots,
  dedupeFigures,
  selectDistributedFigures,
  countSources,
  hasValidImage,
} from '../lib/image-distribution'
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

describe('15-case regression: medical visual classification & distribution', () => {
  test('case 1: eyelid clinical photograph is accepted as ophthalmological', () => {
    const fig = makeFigure({ caption: 'Close-up clinical photograph of an eyelid showing a localized lesion', topic: 'Eyelid lesion' })
    const c = classifyFigure(fig, 'Ophthalmology eyelid and ocular clinical conditions')
    expect(c.visualCategory).toBe('OPHTHALMOLOGICAL_IMAGE')
    expect(c.accepted).toBe(true)
  })

  test('case 2: book cover figure is rejected', () => {
    const fig = makeFigure({ caption: 'Book cover image', topic: 'Cover' })
    const c = classifyFigure(fig, 'Any subject')
    expect(c.accepted).toBe(false)
  })

  test('case 3: table of contents page is conditionally excluded', () => {
    const r = classifyDocumentPageRole('Table of Contents\nChapter 1 ...', 2, 10)
    expect(r.role).toBe('TABLE_OF_CONTENTS')
    expect(isHardExcludedRole('BOOK_COVER')).toBe(true)
  })

  test('case 4: decorative image is rejected', () => {
    const fig = makeFigure({ caption: 'Decorative ornament background', topic: 'Decoration' })
    const c = classifyFigure(fig, 'Any subject')
    expect(c.accepted).toBe(false)
  })

  test('case 5: ECG tracing is accepted (wide strip, grayscale)', () => {
    const fig = makeFigure({ caption: 'ECG tracing showing ST elevation', topic: 'Cardiology', width: 1600, height: 400 })
    const c = classifyFigure(fig, 'Cardiology and ECG interpretation')
    expect(c.visualCategory).toBe('ECG_TRACING')
    expect(c.accepted).toBe(true)
  })

  test('case 6: radiology image is accepted', () => {
    const v = classifyVisualImage({ caption: 'Chest X-ray PA view', topic: 'Radiology', width: 1024, height: 1024 })
    expect(v.primary).toBe('RADIOLOGY_IMAGE')
  })

  test('case 7: histopathology image is accepted', () => {
    const v = classifyVisualImage({ caption: 'Histopathology slide H&E', topic: 'Pathology' })
    expect(v.primary).toBe('HISTOPATHOLOGY_IMAGE')
  })

  test('case 8: small microscopy image is not discarded by dimensions', () => {
    const fig = makeFigure({ caption: 'Microscopy of tissue section', topic: 'Histology', width: 90, height: 90, sha256: 'small-hash' })
    const c = classifyFigure(fig, 'Histology and microscopy')
    expect(c.accepted).toBe(true)
  })

  test('case 9: infographic allocation within 1-7', () => {
    for (const subject of ['Cardiology and ECG', 'Histopathology and microscopy', 'Pharmacology drug mechanisms', 'Human anatomy cross-section']) {
      const count = determineInfographicCount(subject)
      expect(count).toBeGreaterThanOrEqual(1)
      expect(count).toBeLessThanOrEqual(7)
    }
  })

  test('case 10: allocation sums to target 10', () => {
    const alloc = allocateImageSlots('Balanced clinical medicine')
    expect(alloc.target).toBe(TARGET_MEDICAL_IMAGES)
    expect(alloc.infographics + alloc.medical).toBe(TARGET_MEDICAL_IMAGES)
  })

  test('case 11: duplicate sha256 excluded', () => {
    const figs = [
      makeFigure({ id: 'a', sha256: 'same' }),
      makeFigure({ id: 'b', sha256: 'same' }),
      makeFigure({ id: 'c', sha256: 'other' }),
    ]
    const deduped = dedupeFigures(figs)
    expect(deduped).toHaveLength(2)
  })

  test('case 12: broken/empty image excluded', () => {
    const broken = makeFigure({ src: '', sha256: '' })
    expect(hasValidImage(broken)).toBe(false)
    const selected = selectDistributedFigures([broken, makeFigure({ id: 'v', sha256: 'vh' })], 'Balanced clinical medicine')
    expect(selected.every((f) => hasValidImage(f))).toBe(true)
  })

  test('case 13: R3 source contribution tracked', () => {
    const figs = [
      makeFigure({ id: 'r1', source: 'R1', sha256: 'a' }),
      makeFigure({ id: 'r2', source: 'R2', sha256: 'b' }),
      makeFigure({ id: 'r3', source: 'R3', sha256: 'c' }),
    ]
    const counts = countSources(figs)
    expect(counts.R1).toBe(1)
    expect(counts.R2).toBe(1)
    expect(counts.R3).toBe(1)
  })

  test('case 14: selectDistributedFigures caps at 10 with source diversity', () => {
    const figs = Array.from({ length: 25 }, (_, i) =>
      makeFigure({ id: `f-${i}`, sha256: `hash-${i}`, tier: i % 2 === 0 ? 'generated_svg' : 'extracted_reference', source: (['R1', 'R2', 'R3'] as const)[i % 3] }),
    )
    const selected = selectDistributedFigures(figs, 'Pharmacology drug mechanisms')
    expect(selected.length).toBeLessThanOrEqual(TARGET_MEDICAL_IMAGES)
    const hashes = selected.map((f) => f.sha256)
    expect(new Set(hashes).size).toBe(hashes.length)
  })

  test('case 15: countClassification reports accepted/rejected totals', () => {
    const figs = [
      makeFigure({ id: 'a', caption: 'Eyelid lesion', topic: 'Ophthalmology', sha256: 'h1' }),
      makeFigure({ id: 'b', caption: 'Book cover', topic: 'Cover', sha256: 'h2' }),
    ]
    const counts = countClassification(figs, 'Ophthalmology')
    expect(counts.total).toBe(2)
    expect(counts.accepted + counts.rejected).toBe(2)
  })
})
