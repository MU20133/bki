import { describe, test, expect } from 'vitest'
import { paginate, diagnosePages, type PageDiagnostics, type Piece } from '../lib/pagination'

const paragraph = (index: number, words: number): Piece => ({
  kind: 'paragraph',
  text: `Paragraph ${index} ` + 'word '.repeat(words),
})

const section = (index: number): Piece => ({
  kind: 'section',
  heading: `Section heading for unit ${index} that is long enough to wrap`,
  first: 'Opening sentence that introduces the unit.',
})

const figure = (index: number): Piece => ({
  kind: 'figure',
  figure: { id: `fig-${index}` } as never,
  caption: `Figure ${index}`,
  alt: `Figure ${index}`,
})

/** N body paragraphs plus M figures, mirroring the way buildPieces interleaves them. */
function figureHeavy({ paragraphs, figures }: { paragraphs: number; figures: number }): Piece[] {
  const pieces: Piece[] = [{ kind: 'cover' }, { kind: 'infographic' }]
  const step = paragraphs > 20 ? 4 : Math.max(1, Math.floor(paragraphs / Math.max(1, figures)))
  for (let i = 0; i < paragraphs; i++) {
    if (i > 0 && i % step === 0 && pieces.filter((p) => p.kind === 'figure').length < figures) {
      pieces.push(figure(pieces.filter((p) => p.kind === 'figure').length + 1))
    }
    pieces.push(paragraph(i, 200))
  }
  while (pieces.filter((p) => p.kind === 'figure').length < figures) pieces.splice(paragraphs, 0, figure(pieces.filter((p) => p.kind === 'figure').length + 1))
  for (let i = 0; i < 4; i++) pieces.push(section(i))
  pieces.push({ kind: 'references' })
  return pieces
}

/** Interior pages must all carry body: no empty page, and no page that only holds a figure. */
function expectNoBlankBodyPages(diagnostics: PageDiagnostics[], target: number) {
  const interior = diagnostics.filter((d) => d.pageIndex > 0 && d.pageIndex < target - 1)
  expect(diagnostics).toHaveLength(target)
  expect(interior.filter((d) => d.isBlank)).toEqual([])
  expect(interior.filter((d) => d.isFigureOnly)).toEqual([])
  for (const page of interior) expect(page.hasBody, `page ${page.pageIndex} has no body`).toBe(true)
}

describe('paginate invariant: no blank or figure-only body pages (10-page figure-heavy)', () => {
  test('sparse content across 10 pages never leaves a blank page', () => {
    // Regression: the old backfill required weights[donor] <= 3200 and skipped on light
    // documents, leaving page 7 completely empty (0 pieces, weight 0).
    const pieces: Piece[] = [
      { kind: 'cover' },
      { kind: 'infographic' },
      section(1),
      paragraph(1, 300),
      { kind: 'references' },
    ]
    const result = paginate(pieces, 10)
    expect(result.pages).toHaveLength(10)
    expectNoBlankBodyPages(diagnosePages(result.pages), 10)
  })

  test('many figures across 10 pages: exact count, no blanks, no figure-only pages', () => {
    const pieces = figureHeavy({ paragraphs: 40, figures: 12 })
    const result = paginate(pieces, 10)
    expect(result.pages).toHaveLength(10)
    expectNoBlankBodyPages(diagnosePages(result.pages), 10)
    // No figure may be dropped or duplicated.
    const total = result.pages.reduce((sum, page) => sum + page.filter((p) => p.kind === 'figure').length, 0)
    expect(total).toBe(12)
  })

  test('modest content with a single figure keeps the figure off a furniture-only page', () => {
    // Realistic: enough body pieces for the 10-page target, one figure to place.
    const pieces: Piece[] = [
      { kind: 'cover' },
      { kind: 'infographic' },
      section(1), paragraph(1, 200), figure(1), section(2), paragraph(2, 200),
      section(3), paragraph(3, 200), section(4), paragraph(4, 200),
      { kind: 'references' },
    ]
    const result = paginate(pieces, 10)
    expect(result.pages).toHaveLength(10)
    expectNoBlankBodyPages(diagnosePages(result.pages), 10)
  })

  test('heavy content stays at exactly 10 pages and keeps every figure', () => {
    const pieces = figureHeavy({ paragraphs: 120, figures: 4 })
    const result = paginate(pieces, 10)
    expect(result.pages).toHaveLength(10)
    expectNoBlankBodyPages(diagnosePages(result.pages), 10)
    const total = result.pages.reduce((sum, page) => sum + page.filter((p) => p.kind === 'figure').length, 0)
    expect(total).toBe(4)
  })

  test('page count is honoured for small and large targets without blanks', () => {
    const pieces = figureHeavy({ paragraphs: 60, figures: 6 })
    for (const target of [2, 4, 8, 10, 15]) {
      const result = paginate(pieces, target)
      expect(result.pages).toHaveLength(target)
      if (target > 2) expectNoBlankBodyPages(diagnosePages(result.pages), target)
    }
  })
})
