import { describe, expect, test } from 'vitest'
import {
  applyManualUploads,
  planManualUploads,
  resolveTargetSlot,
  type ManualUpload,
} from '../lib/manual-uploads'
import { renderDocumentHtml } from '../lib/render-document'
import {
  DEFAULT_LAYOUT,
  DEFAULT_THEME,
  type DesignSpec,
  type Figure,
  type GeneratedDocument,
} from '../lib/types'

const PNG = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUg'.repeat(12)
const OTHER_PNG = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUg'.repeat(11) + 'ZZZZ'

const TARGET_PAGES = 8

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

const design: DesignSpec = {
  sourceName: 'sample.pdf',
  palette: { background: '#FFFFFF', text: '#111111', primary: '#1E3A5F', accent: '#B45309', muted: '#0E7490' },
  swatches: ['#FFFFFF', '#1E3A5F', '#B45309'],
  headingFont: 'Georgia',
  bodyFont: 'Helvetica',
  detectedFonts: ['Georgia'],
  layout: DEFAULT_LAYOUT,
  headerText: '',
  footer: { logo: '', owner: '', detectedOwner: '' },
}

function upload(overrides: Partial<ManualUpload> = {}): ManualUpload {
  return {
    id: 'up-1',
    src: PNG,
    targetPage: 3,
    caption: 'Flecainide sodium-channel blockade in ventricular myocardium.',
    source: 'Editor upload, institutional teaching file',
    license: 'CC BY-NC 4.0',
    width: 800,
    height: 460,
    ...overrides,
  }
}

const plan = (doc: GeneratedDocument, uploads: ManualUpload[], figures: Figure[] = []) =>
  planManualUploads(doc, uploads, { pageCount: TARGET_PAGES, productType: 'brochure', language: 'en', figures })

describe('manual upload placement', () => {
  test('a prose page is bindable; cover, references and out-of-range pages are not', () => {
    const doc = makeDoc()
    expect(resolveTargetSlot(doc, [], 'brochure', 'en', TARGET_PAGES, 3)).not.toBeNull()
    expect(resolveTargetSlot(doc, [], 'brochure', 'en', TARGET_PAGES, 1)).toBeNull() // cover
    expect(resolveTargetSlot(doc, [], 'brochure', 'en', TARGET_PAGES, TARGET_PAGES)).toBeNull() // references
    expect(resolveTargetSlot(doc, [], 'brochure', 'en', TARGET_PAGES, 99)).toBeNull()
  })

  test('an upload is accepted, anchored to the section printing on its target page', () => {
    const doc = makeDoc()
    const result = plan(doc, [upload()])
    expect(result.rejected).toHaveLength(0)
    expect(result.accepted).toHaveLength(1)
    expect(result.placements[0].targetPage).toBe(3)
    // The planner must agree with the resolver: the anchor is a real paragraph
    // of the section that owns the prose printed on page 3.
    const slot = resolveTargetSlot(doc, [], 'brochure', 'en', TARGET_PAGES, 3)
    expect(slot).not.toBeNull()
    const sectionId = `sec-${String(slot!.sectionIndex + 1).padStart(2, '0')}`
    expect(result.placements[0].sectionId).toBe(sectionId)
    expect(result.placements[0].paragraphId).toBe(`${sectionId}-p-${String(slot!.paragraphIndex + 1).padStart(2, '0')}`)
  })

  test('out-of-range target pages are rejected, never clamped silently', () => {
    const doc = makeDoc()
    for (const targetPage of [0, 99, -3]) {
      const result = plan(doc, [upload({ targetPage })])
      expect(result.accepted).toHaveLength(0)
      expect(result.rejected[0].reasons).toContain('invalid-target-page')
    }
  })

  test('the cover cannot be targeted', () => {
    const result = plan(makeDoc(), [upload({ targetPage: 1 })])
    expect(result.accepted).toHaveLength(0)
    expect(result.rejected[0].reasons).toContain('unbindable-page')
  })

  test('caption and provenance are mandatory', () => {
    const doc = makeDoc()
    const noCaption = plan(doc, [upload({ caption: '' })])
    expect(noCaption.rejected[0].reasons).toContain('missing-metadata')
    const noSource = plan(doc, [upload({ source: '' })])
    expect(noSource.rejected[0].reasons).toContain('missing-metadata')
  })

  test('rights-blocked and non-image sources are rejected', () => {
    const doc = makeDoc()
    expect(plan(doc, [upload({ license: 'all rights reserved' })]).rejected[0].reasons).toContain('license-blocked')
    expect(plan(doc, [upload({ src: 'http://example.com/a.png' })]).rejected[0].reasons).toContain('invalid-src')
  })

  test('the same asset cannot be attached twice, including against fetched figures', () => {
    const doc = makeDoc()
    const existing: Figure = {
      id: 'R1-FIG-001-P2',
      reference: 1,
      page: 2,
      dataUrl: PNG,
      width: 800,
      height: 460,
      context: 'existing',
    }
    const duplicated = plan(doc, [upload()], [existing])
    expect(duplicated.accepted).toHaveLength(0)
    expect(duplicated.rejected[0].reasons).toContain('duplicate')

    const twice = plan(doc, [upload({ id: 'a' }), upload({ id: 'b' })])
    expect(twice.accepted).toHaveLength(1)
    expect(twice.rejected[0].reasons).toContain('duplicate')
  })
})

describe('manual upload binding', () => {
  test('binding is additive, deduplicated and keeps the sheet count exactly', () => {
    const doc = makeDoc()
    const existingFigure: Figure = {
      id: 'R1-FIG-001-P2',
      reference: 1,
      page: 2,
      dataUrl: OTHER_PNG,
      width: 800,
      height: 460,
      context: 'amiodarone action potential',
    }
    doc.sections[2].figureIds = [existingFigure.id]

    // The existing figure changes pagination, so resolve a genuinely bindable
    // page from the document instead of hard-coding one.
    const targetPage = [2, 3, 4, 5, 6].find(
      (page) => resolveTargetSlot(doc, [existingFigure], 'brochure', 'en', TARGET_PAGES, page) !== null,
    )
    expect(targetPage).toBeDefined()

    const result = applyManualUploads(doc, [existingFigure], [upload({ targetPage: targetPage! })], {
      pageCount: TARGET_PAGES,
      productType: 'brochure',
      language: 'en',
    })

    expect(result.pageCountPreserved).toBe(true)
    expect(result.doc.sections).toHaveLength(HEADINGS.length)
    // existing assignment survives
    expect(result.doc.sections[2].figureIds).toContain(existingFigure.id)
    // the manual figure is attached to the section that prints on the target page
    const bound = result.doc.sections.find((section) => section.figureIds.includes('MANUAL-up-1'))
    expect(bound).toBeDefined()
    expect(result.plan.placements[0].targetPage).toBe(targetPage)
    expect(result.figures.map((figure) => figure.id)).toContain('MANUAL-up-1')
    expect(result.doc.figureCaptions.find((caption) => caption.id === 'MANUAL-up-1')?.caption).toContain('Flecainide')
  })

  test('the manual image renders on its target page in the bottom visual zone', () => {
    const applied = applyManualUploads(makeDoc(), [], [upload({ targetPage: 3 })], {
      pageCount: TARGET_PAGES,
      productType: 'brochure',
      language: 'en',
    })
    const html = renderDocumentHtml({
      doc: applied.doc,
      design,
      figures: applied.figures,
      productType: 'brochure',
      language: 'en',
      ref1Name: 'reference.pdf',
      targetPages: TARGET_PAGES,
      theme: DEFAULT_THEME,
    })

    const pages = html.split(/<section class="page/).slice(1)
    expect(pages).toHaveLength(TARGET_PAGES)
    const target = pages[2] // data-page="3"
    expect(target).toContain('data-page="3"')
    expect(target).toContain('data:image/png;base64,')
    expect(target).toContain('page-bottom')
    // page numbers stay sequential and the total is unchanged
    pages.forEach((page, index) => {
      expect(page).toContain(`data-page="${index + 1}"`)
      expect(page).toContain(`data-total="${TARGET_PAGES}"`)
    })
  })
})
