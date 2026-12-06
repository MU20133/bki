import { describe, expect, test } from 'vitest'
import { annotateEvidenceGaps, paragraphPageResolver, sectionPageMap } from '../lib/pipeline'
import { applyImageAssignments, figureToCandidate, purifyImages } from '../lib/image-purification'
import type { Figure, GeneratedDocument } from '../lib/types'

const PNG = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUg'.repeat(12)

/**
 * Regression guard for the page-binding bug: the paragraph id regex had been
 * written as `sec-(d+)` instead of `sec-(\d+)`, so EVERY paragraph resolved to
 * `undefined`, `enforceImageQuota` dropped every approved image, and the booklet
 * printed without the figures the gate had just accepted.
 */

const HEADINGS = [
  'Definition',
  'At a glance',
  'Life cycle',
  'Drugs',
  'Contraindications',
  'Interactions',
  'Monitoring',
  'Self-test',
]

function makeDoc(): GeneratedDocument {
  return {
    title: 'Antiarrhythmic therapy',
    subtitle: '',
    lead: 'Lead sentence about antiarrhythmic therapy in clinical practice.',
    sections: HEADINGS.map((heading, index) => ({
      heading,
      body: Array.from(
        { length: 5 },
        (_, k) =>
          `Section ${index + 1} sentence ${k + 1} explains flecainide and amiodarone rhythm control in detail for clinicians.`,
      ).join(' '),
      sources: [{ reference: 1 as const, page: index + 1 }],
      figureIds: [],
    })),
    takeaways: ['a', 'b', 'c'],
    figureCaptions: [],
    ref2Evidence: [],
  }
}

describe('section page map', () => {
  test('every section resolves to the sheet it starts on', () => {
    const map = sectionPageMap(makeDoc(), [], 'brochure', 'en', 8)
    expect([...map.keys()]).toEqual(HEADINGS.map((_, index) => String(index + 1)))
    const pages = [...map.values()]
    // The cover owns sheet 1, so the first section may start on 1 or 2.
    expect(pages[0]).toBeGreaterThanOrEqual(1)
    expect(pages[0]).toBeLessThanOrEqual(2)
    expect(pages).toEqual([...pages].sort((a, b) => a - b))
    expect(Math.max(...pages)).toBeLessThanOrEqual(8)
  })

  test('the section map is stable when figures are present', () => {
    const figures: Figure[] = [
      { id: 'R1-FIG-001-P1', reference: 1, page: 1, dataUrl: PNG, width: 800, height: 460, context: 'x' },
    ]
    const map = sectionPageMap(makeDoc(), figures, 'brochure', 'en', 8)
    expect(map.size).toBe(HEADINGS.length)
  })
})

describe('evidence markers', () => {
  test('only sections whose source page is unavailable carry the caveat', () => {
    const doc = makeDoc()
    // only R1 page 1 survived exclusion; every other citation is unreachable
    const annotated = annotateEvidenceGaps(doc, new Set(['R1:1']))
    expect(annotated.sections[0].evidence).toBeUndefined()
    for (const section of annotated.sections.slice(1)) {
      expect(section.evidence).toBe('limited')
    }
    // The caveat is a field, not body text, so it cannot be duplicated into
    // tables, key points or MCQ options by the layout builder.
    for (const section of annotated.sections) {
      expect(section.body).not.toContain('Evidence limited/conflicting')
    }
    // idempotent: running twice keeps a single note
    const twice = annotateEvidenceGaps(annotated, new Set(['R1:1']))
    expect(twice.sections.filter((section) => section.evidence).length).toBe(HEADINGS.length - 1)
  })
})

describe('paragraph page resolver', () => {
  test('parses sec-N-p-N ids instead of returning undefined for every paragraph', () => {
    const doc = makeDoc()
    const resolve = paragraphPageResolver(doc, [], 'brochure', 'en', 8)
    for (let section = 1; section <= HEADINGS.length; section++) {
      const page = resolve(`sec-${String(section).padStart(2, '0')}-p-01`)
      expect(page, `section ${section} must resolve to a page`).toBeTypeOf('number')
      expect(page).toBeGreaterThanOrEqual(1)
      expect(page).toBeLessThanOrEqual(8)
    }
  })

  test('unknown ids and unknown sections resolve to undefined', () => {
    const resolve = paragraphPageResolver(makeDoc(), [], 'brochure', 'en', 8)
    expect(resolve('garbage')).toBeUndefined()
    expect(resolve('sec-99-p-01')).toBeUndefined()
    expect(resolve('sec-01-p')).toBeUndefined()
  })

  test('approved images survive the quota instead of being silently dropped', () => {
    const doc: GeneratedDocument = {
      title: 'Antiarrhythmic therapy',
      subtitle: '',
      lead: 'Flecainide and amiodarone are antiarrhythmic drugs used for rhythm control.',
      sections: [
        {
          heading: 'Sodium channel blockade',
          body: [
            'Flecainide blocks the cardiac sodium channel and slows ventricular conduction.',
            'Sodium channel blockade reduces excitability in ventricular myocardium.',
            'Flecainide is used for rhythm control in patients without structural heart disease.',
            'The sodium channel block is use-dependent and worsens at faster rates.',
            'Flecainide prolongs the QRS duration on the surface electrocardiogram.',
          ].join(' '),
          sources: [{ reference: 1 as const, page: 2 }],
          figureIds: [],
        },
        {
          heading: 'Potassium channel blockade',
          body: [
            'Amiodarone prolongs the action potential across atrial and ventricular tissue.',
            'Potassium channel blockade extends repolarisation and the effective refractory period.',
            'Amiodarone also blocks sodium and calcium channels at higher doses.',
            'The action potential prolongation is the main antiarrhythmic mechanism.',
            'Amiodarone is used for rhythm control in structural heart disease.',
          ].join(' '),
          sources: [{ reference: 1 as const, page: 3 }],
          figureIds: [],
        },
        {
          heading: 'Therapeutic monitoring',
          body: [
            'Therapeutic monitoring of amiodarone measures trough levels and thyroid function.',
            'Monitoring intervals are every six months for thyroid and liver function.',
            'Trough amiodarone levels above the target range increase toxicity risk.',
            'Monitoring also covers pulmonary function and corneal deposits.',
            'Target amiodarone levels guide dose reduction during long-term therapy.',
          ].join(' '),
          sources: [{ reference: 1 as const, page: 4 }],
          figureIds: [],
        },
      ],
      takeaways: ['Monitor thyroid function on amiodarone.'],
      figureCaptions: [],
      ref2Evidence: [],
    }

    const figures: Figure[] = [
      {
        id: 'R1-FIG-001-P2',
        reference: 1,
        page: 2,
        dataUrl: PNG,
        width: 800,
        height: 460,
        context: 'Flecainide blocks the cardiac sodium channel and slows ventricular conduction.',
      },
      {
        id: 'R1-FIG-002-P3',
        reference: 1,
        page: 3,
        dataUrl: PNG.replace('iVBOR', 'JVBER'),
        width: 800,
        height: 460,
        context: 'Amiodarone prolongs the action potential across atrial and ventricular tissue.',
      },
      {
        id: 'R1-FIG-003-P4',
        reference: 1,
        page: 4,
        dataUrl: PNG.replace('iVBOR', 'R0lGO'),
        width: 800,
        height: 460,
        context: 'Therapeutic monitoring of amiodarone measures trough levels and thyroid function.',
      },
    ]

    const result = purifyImages(
      'Flecainide and amiodarone antiarrhythmic therapy',
      doc.sections.map((section, index) => ({
        sectionId: `sec-${String(index + 1).padStart(2, '0')}`,
        heading: section.heading,
        body: section.body,
      })),
      figures.map((figure) => figureToCandidate(figure)),
      { maxImages: 10, maxPerSection: 2 },
    )
    expect(result.assignments.length).toBeGreaterThan(0)

    const resolver = paragraphPageResolver(doc, figures, 'brochure', 'en', 6)
    const applied = applyImageAssignments(doc, result, resolver)
    // The old broken regex made this 0: the quota discarded every assignment.
    expect(applied.imageAssignments?.length).toBe(result.assignments.length)
    expect(applied.imageAssignments?.length).toBeGreaterThan(0)

    const perPage = new Map<number, number>()
    for (const binding of applied.imageAssignments ?? []) {
      const page = resolver(binding.paragraphId)
      expect(page).toBeTypeOf('number')
      perPage.set(page!, (perPage.get(page!) ?? 0) + 1)
    }
    for (const count of perPage.values()) expect(count).toBeLessThanOrEqual(3)
  })
})
