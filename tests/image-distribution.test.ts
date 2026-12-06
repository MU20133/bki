import { describe, test, expect } from 'vitest'
import {
  TARGET_MEDICAL_IMAGES,
  INFOGRAPHIC_MIN,
  INFOGRAPHIC_MAX,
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
    width: 800,
    height: 600,
    reference: 1,
    page: 1,
    context: 'Medical figure used for retrieval classification tests.',
    ...overrides,
  }
}

describe('image distribution targets', () => {
  test('default target is 10 medical images', () => {
    expect(TARGET_MEDICAL_IMAGES).toBe(10)
  })

  test('infographic allocation ranges 1-7', () => {
    expect(INFOGRAPHIC_MIN).toBe(1)
    expect(INFOGRAPHIC_MAX).toBe(7)
  })

  test('cardiology gets clinical-focused infographic count', () => {
    const count = determineInfographicCount('Cardiology and ECG interpretation')
    expect(count).toBeGreaterThanOrEqual(1)
    expect(count).toBeLessThanOrEqual(7)
    expect(count).toBe(2)
  })

  test('histopathology gets diagnostic-focused infographic count', () => {
    const count = determineInfographicCount('Histopathology and microscopy')
    expect(count).toBe(1)
  })

  test('pharmacology gets diagram-focused infographic count', () => {
    const count = determineInfographicCount('Pharmacology drug mechanisms')
    expect(count).toBe(6)
  })

  test('allocation sums to 10', () => {
    const alloc = allocateImageSlots('Balanced clinical medicine')
    expect(alloc.target).toBe(10)
    expect(alloc.infographics + alloc.medical).toBe(10)
  })
})

describe('duplicate and broken image exclusion', () => {
  test('dedupeFigures removes duplicate sha256', () => {
    const figs = [
      makeFigure({ id: 'a', sha256: 'same' }),
      makeFigure({ id: 'b', sha256: 'same' }),
      makeFigure({ id: 'c', sha256: 'other' }),
    ]
    const deduped = dedupeFigures(figs)
    expect(deduped).toHaveLength(2)
  })

  test('hasValidImage rejects broken/empty images', () => {
    const broken = makeFigure({ src: '', sha256: '' })
    expect(hasValidImage(broken)).toBe(false)
    const valid = makeFigure()
    expect(hasValidImage(valid)).toBe(true)
  })

  test('selectDistributedFigures excludes broken and duplicates', () => {
    const figs = [
      makeFigure({ id: 'a', sha256: 'h1', tier: 'generated_svg' }),
      makeFigure({ id: 'b', sha256: 'h1', tier: 'generated_svg' }),
      makeFigure({ id: 'c', sha256: 'h2', src: '' }),
      makeFigure({ id: 'd', sha256: 'h3', tier: 'extracted_reference' }),
    ]
    const selected = selectDistributedFigures(figs, 'Balanced clinical medicine')
    const hashes = selected.map((f) => f.sha256)
    expect(new Set(hashes).size).toBe(hashes.length)
    expect(selected.every((f) => hasValidImage(f))).toBe(true)
  })
})

describe('R3 contribution tracking', () => {
  test('countSources includes R3', () => {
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
})

describe('10-image target enforcement', () => {
  test('selectDistributedFigures returns at most 10', () => {
    const figs = Array.from({ length: 25 }, (_, i) =>
      makeFigure({ id: `f-${i}`, sha256: `hash-${i}`, tier: i % 2 === 0 ? 'generated_svg' : 'extracted_reference' }),
    )
    const selected = selectDistributedFigures(figs, 'Pharmacology drug mechanisms')
    expect(selected.length).toBeLessThanOrEqual(10)
  })
})
