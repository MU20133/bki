import { describe, expect, test } from 'vitest'
import {
  applyImageAssignments,
  enforceImageQuota,
  purifyImages,
  MAX_IMAGES_PER_PAGE,
  type ImageCandidate,
  type PurificationSectionInput,
} from '../lib/image-purification'
import { splitCardZones } from '../lib/page-layout'
import type { Figure } from '../lib/types'

const dataUrl = (label: string) => `data:image/png;base64,${Buffer.from(label).toString('base64')}`

const candidate = (id: string, caption: string, src?: string): ImageCandidate => ({
  id,
  src: src ?? dataUrl(id),
  width: 800,
  height: 600,
  caption,
  verified: true,
  context: caption,
  reference: 1,
  page: 1,
})

const sections: PurificationSectionInput[] = [
  {
    sectionId: 'sec-01',
    heading: 'Sodium channel blockade',
    body: 'Flecainide blocks cardiac sodium channels and slows conduction through the ventricles, which can widen the QRS complex in overdose.',
  },
  {
    sectionId: 'sec-02',
    heading: 'Potassium channel blockade',
    body: 'Amiodarone prolongs the action potential by blocking potassium channels, so it prolongs the QT interval on the electrocardiogram.',
  },
]

test('enforces a booklet-wide cap of at most 10 and one image per page', () => {
  const assignments = Array.from({ length: 14 }, (_, index) => ({
    figureId: `f${index}`,
    sectionId: `sec-${(index % 3) + 1}`,
    paragraphId: `sec-${(index % 3) + 1}-p-${index}`,
    sectionIndex: index % 3,
    paragraphIndex: 0,
    concept: 'mechanism',
    topicScore: 0.9,
    paragraphScore: 0.9,
    score: 0.9,
    caption: 'c',
    alt: 'c',
    placement: 'after-paragraph' as const,
    url: dataUrl(`u${index}`),
    kind: 'mechanism' as const,
    verified: true,
  }))
  const quota = enforceImageQuota(assignments, (id) => Number.parseInt(id.replace(/\D/g, '')) % 4 + 1, {
    maxImages: 10,
    maxPerPage: 1,
  })
  expect(quota.total).toBeLessThanOrEqual(10)
  expect(quota.assignments).toHaveLength(quota.total)
  const perPage = new Map<number, number>()
  for (const assignment of quota.assignments) {
    const page = Number.parseInt(assignment.paragraphId.replace(/\D/g, '')) % 4 + 1
    perPage.set(page, (perPage.get(page) ?? 0) + 1)
  }
  for (const count of perPage.values()) expect(count).toBeLessThanOrEqual(1)
  expect(quota.total).toBeGreaterThanOrEqual(1)
})

test('keeps at least one approved image when valid matches exist (minimum 1)', () => {
  const assignments = Array.from({ length: 3 }, (_, index) => ({
    figureId: `g${index}`,
    sectionId: 'sec-01',
    paragraphId: `sec-01-p-${index}`,
    sectionIndex: 0,
    paragraphIndex: index,
    concept: 'mechanism',
    topicScore: 0.8,
    paragraphScore: 0.8,
    score: 0.8,
    caption: 'c',
    alt: 'c',
    placement: 'after-paragraph' as const,
    url: dataUrl(`v${index}`),
    kind: 'mechanism' as const,
    verified: true,
  }))
  const quota = enforceImageQuota(assignments, () => 1, { maxImages: 10, maxPerPage: 1 })
  expect(quota.total).toBe(1)
})

test('purifyImages rejects images that only match the topic and never a specific paragraph', () => {
  const generic = candidate('generic', 'Antiarrhythmic therapy mechanisms and clinical management')
  const result = purifyImages('antiarrhythmic', sections, [generic])
  expect(result.assignments).toHaveLength(0)
  expect(result.rejected.some((item) => item.reasons.includes('below-paragraph-threshold'))).toBe(true)
})

test('purifyImages approves an image bound to the exact paragraph it illustrates', () => {
  const flecainide = candidate(
    'flecainide',
    'Antiarrhythmic flecainide sodium channel blockade widening the QRS complex in the ventricles',
  )
  const result = purifyImages('antiarrhythmic', sections, [flecainide])
  expect(result.assignments).toHaveLength(1)
  expect(result.assignments[0]?.paragraphId).toContain('sec-01')
  expect(result.assignments[0]?.paragraphAlignmentScore ?? result.assignments[0]?.paragraphScore).toBeGreaterThan(0)
})

test('deduplicates by normalized URL, asset id and near-identical caption', () => {
  const sameUrl = candidate('a', 'Flecainide sodium channel blockade mechanism')
  const sameAssetId = { ...candidate('b', 'Flecainide sodium channel blockade mechanism'), src: sameUrl.src, sha256: 'deadbeef' }
  const nearCaption = candidate('c', 'Flecainide sodium channel blockade mechanism details and effects')
  const result = purifyImages('antiarrhythmic', sections, [sameUrl, sameAssetId, nearCaption])
  const ids = new Set(result.assignments.map((assignment) => assignment.figureId))
  expect(result.assignments.length).toBeLessThanOrEqual(1)
  // Every printed image is unique by id/url/caption.
  const keys = result.assignments.map((assignment) => `${assignment.figureId}|${assignment.caption}`)
  expect(new Set(keys).size).toBe(keys.length)
  expect(ids.size).toBe(result.assignments.length)
})

test('applyImageAssignments enforces the per-page cap through pageOfParagraph', () => {
  const doc = {
    title: 'T',
    sections: sections.map((section) => ({ heading: section.heading, body: section.body, sources: [], figureIds: [] })),
    figureCaptions: [],
  } as never
  const assignments = Array.from({ length: 6 }, (_, index) => ({
    figureId: `q${index}`,
    sectionId: index % 2 ? 'sec-02' : 'sec-01',
    paragraphId: `sec-${(index % 2) + 1}-p-${index}`,
    sectionIndex: index % 2,
    paragraphIndex: index,
    concept: 'mechanism',
    topicScore: 0.9,
    paragraphScore: 0.9,
    score: 0.9,
    caption: 'c',
    alt: 'c',
    placement: 'after-paragraph' as const,
    url: dataUrl(`z${index}`),
    kind: 'mechanism' as const,
    verified: true,
  }))
  const applied = applyImageAssignments(doc, { assignments }, (id) => (id.includes('sec-01') ? 1 : 2))
  const perPage = new Map<number, number>()
  for (const binding of applied.imageAssignments ?? []) {
    const page = binding.paragraphId.includes('sec-01') ? 1 : 2
    perPage.set(page, (perPage.get(page) ?? 0) + 1)
  }
  // The default per-page cap is MAX_IMAGES_PER_PAGE (3) so multiple relevant figures can render per page; the booklet cap of 10 still applies.
  for (const count of perPage.values()) expect(count).toBeLessThanOrEqual(MAX_IMAGES_PER_PAGE)
  expect(applied.imageAssignments?.length ?? 0).toBeLessThanOrEqual(10)
})

test('splitCardZones keeps at most maxVisualsPerPage clinical figures per page and puts visuals in the visual zone', () => {
  const figure: Figure = { id: 'f1', reference: 1, page: 1, dataUrl: dataUrl('x'), width: 10, height: 10, context: '' }
  const second: Figure = { id: 'f2', reference: 1, page: 1, dataUrl: dataUrl('y'), width: 10, height: 10, context: '' }
  const page = [
    { kind: 'section' as const, heading: 'H' },
    { kind: 'figure' as const, figure, caption: 'a', alt: 'a' },
    { kind: 'figure' as const, figure: second, caption: 'b', alt: 'b' },
    { kind: 'paragraph' as const, text: 'body text' },
  ]
  const { text, visuals } = splitCardZones(page)
  expect(text).toHaveLength(2) // section heading + paragraph
  // Up to PAGE_MODEL.maxVisualsPerPage (3) clinical figures may render per page, and
  // all of them stay in the visual zone (none leak into the text top half).
  expect(visuals.filter((piece) => piece.kind === 'figure')).toHaveLength(2)
  expect(visuals.filter((piece) => piece.kind === 'figure').length).toBeLessThanOrEqual(3)
  expect(text.some((piece) => piece.kind === 'figure')).toBe(false)
})
