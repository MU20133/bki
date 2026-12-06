import { describe, expect, test } from 'vitest'
import {
  BOOKLET_EXCLUSION_POLICY,
  EVIDENCE_LIMITED_MARKER,
  evidenceStatusFor,
  exclusionReasonForPage,
  filterSourcePages,
  pageInRanges,
  withEvidenceMarker,
} from '../lib/source-exclusions'
import type { ParsedPdf } from '../lib/types'

const page = (n: number, text: string) => ({ page: n, text, hasImages: false, foot: '' })

function pdf(pagesText: string[], name = 'reference.pdf'): ParsedPdf {
  return { name, pageCount: pagesText.length, pages: pagesText.map((text, index) => page(index + 1, text)) }
}

const CLINICAL =
  'Flecainide blocks the cardiac sodium channel and slows ventricular conduction during sinus rhythm.'
const OTHER_CLINICAL =
  'Amiodarone prolongs the action potential across atrial and ventricular tissue and is used for rhythm control.'

describe('page-range exclusion', () => {
  test('pages 16–22 are removed and the survivors are re-indexed 1..n', () => {
    // 24 pages: 1..15 and 23..24 survive, 16..22 are apparatus.
    const pages = Array.from({ length: 24 }, (_, i) => (i + 1 >= 16 && i + 1 <= 22 ? `Appendix table ${i + 1}` : CLINICAL))
    const { pdf: filtered, report } = filterSourcePages(pdf(pages))

    expect(filtered.pageCount).toBe(17)
    expect(filtered.pages.map((p) => p.page)).toEqual(Array.from({ length: 17 }, (_, i) => i + 1))
    // original page numbers are preserved for provenance
    expect(filtered.pages.at(-1)?.originalPage).toBe(24)
    expect(filtered.pages[14]?.originalPage).toBe(15) // page 15 survives as page 15
    expect(filtered.pages[15]?.originalPage).toBe(23) // page 23 becomes page 16
    expect(report.removed.filter((entry) => entry.reason === 'page-range')).toHaveLength(7)
    expect(report.reindexed).toBe(true)
    expect(pageInRanges(18, BOOKLET_EXCLUSION_POLICY.excludedPageRanges)).toBe(true)
    expect(pageInRanges(23, BOOKLET_EXCLUSION_POLICY.excludedPageRanges)).toBe(false)
  })

  test('a range beyond the document length removes nothing', () => {
    const { pdf: filtered, report } = filterSourcePages(pdf([CLINICAL, OTHER_CLINICAL]))
    expect(filtered.pageCount).toBe(2)
    expect(report.removed).toHaveLength(0)
    expect(report.reindexed).toBe(false)
    expect(filtered.pages[0].originalPage).toBe(1)
  })

  test('the page ranges can be overridden so apparatus pages are kept', () => {
    const pages = Array.from({ length: 24 }, () => CLINICAL)
    const { pdf: filtered, report } = filterSourcePages(pdf(pages), {
      ...BOOKLET_EXCLUSION_POLICY,
      excludedPageRanges: [],
    })
    expect(filtered.pageCount).toBe(24)
    expect(report.removed).toHaveLength(0)
  })
})

describe('content exclusion', () => {
  test('a YouTube page is removed and reported with its evidence', () => {
    const result = exclusionReasonForPage(3, `${CLINICAL} Watch the lecture at https://www.youtube.com/watch?v=abc123`)
    expect(result?.reason).toBe('youtube')
    expect(result?.evidence).toContain('youtube.com')
  })

  test('AI model comparison pages (Claude / ChatGPT / DeepSeek) are removed', () => {
    for (const text of [
      'This appendix compares Claude, ChatGPT and DeepSeek on clinical reasoning tasks.',
      'Prompt engineering for an AI agent: a practical comparison of GPT-4 and Gemini Pro.',
      'Large language models (LLMs) versus clinicians: a benchmarking appendix.',
    ]) {
      expect(exclusionReasonForPage(4, text)).not.toBeNull()
    }
  })

  test('clinical prose that merely mentions AI is NOT excluded (no false positive)', () => {
    const text =
      'Artificial intelligence is being evaluated for ECG interpretation, but the clinical pathway in this booklet does not depend on it.'
    expect(exclusionReasonForPage(4, text)).toBeNull()
  })

  test('appendix / annex pages are removed', () => {
    expect(exclusionReasonForPage(9, 'Appendix A — Additional dose tables')?.reason).toBe('non-booklet-section')
    expect(exclusionReasonForPage(9, 'Annex 2: comparison matrix')?.reason).toBe('non-booklet-section')
  })

  test('every clinical page survives untouched', () => {
    const { pdf: filtered } = filterSourcePages(pdf([CLINICAL, OTHER_CLINICAL, 'Indications and cautions for antiarrhythmic therapy.']))
    expect(filtered.pages).toHaveLength(3)
    expect(filtered.pages[1].text).toBe(OTHER_CLINICAL)
  })

  test('YouTube / AI / appendix detection can be disabled per policy', () => {
    const lax = { excludedPageRanges: [], excludeYoutube: false, excludeAiModelComparisons: false, excludeNonBookletSections: false }
    expect(exclusionReasonForPage(2, 'See youtube.com/watch?v=x', lax)).toBeNull()
    expect(exclusionReasonForPage(2, 'ChatGPT versus DeepSeek', lax)).toBeNull()
    expect(exclusionReasonForPage(2, 'Appendix B', lax)).toBeNull()
  })
})

describe('evidence status marker', () => {
  const sources = [{ reference: 1 as const, page: 12 }]

  test('a section with a reachable numbered source is supported and untouched', () => {
    const status = evidenceStatusFor({ body: CLINICAL, sources, availablePages: new Set(['R1:12']) })
    expect(status).toBe('supported')
    expect(withEvidenceMarker(CLINICAL, status)).toBe(CLINICAL)
  })

  test('a section with no source is marked limited exactly once', () => {
    const status = evidenceStatusFor({ body: CLINICAL, sources: [] })
    expect(status).toBe('limited')
    const marked = withEvidenceMarker(CLINICAL, status)
    expect(marked).toContain(EVIDENCE_LIMITED_MARKER)
    expect(withEvidenceMarker(marked, status)).toBe(marked)
  })

  test('a short stub body is limited even when page numbers were attached to it', () => {
    const status = evidenceStatusFor({
      body: 'Definition and clinical scope of the topic.',
      sources,
      availablePages: new Set(['R1:12']),
    })
    expect(status).toBe('limited')
  })

  test('a section citing an excluded page is marked limited', () => {
    const status = evidenceStatusFor({ body: CLINICAL, sources, availablePages: new Set(['R1:9']) })
    expect(status).toBe('limited')
  })

  test('explicit disagreement between two references is marked conflicting', () => {
    const status = evidenceStatusFor({
      body: `${CLINICAL} The two trials give conflicting thresholds for trough monitoring.`,
      sources: [
        { reference: 1, page: 4 },
        { reference: 2, page: 7 },
      ],
      availablePages: new Set(['R1:4', 'R2:7']),
    })
    expect(status).toBe('conflicting')
    expect(withEvidenceMarker(CLINICAL, status)).toContain(EVIDENCE_LIMITED_MARKER)
  })
})
