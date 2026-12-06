import { describe, expect, test } from 'vitest'
import { applyImageAssignments, layoutParagraphTexts, purifyImages } from '../lib/image-purification'
import { buildPieces, paginate } from '../lib/pagination'
import { renderDocumentHtml } from '../lib/render-document'
import {
  DEFAULT_LAYOUT,
  type DesignSpec,
  type DocSection,
  type Figure,
  type GeneratedDocument,
} from '../lib/types'

const PNG = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUg'.repeat(12)

const BODY = [
  'Rate control begins with a beta blocker and digoxin titrated to the resting heart rate.',
  'Adequate rate control reduces symptoms without restoring sinus rhythm.',
  'Anticoagulation is decided by the stroke risk score, not by rhythm status.',
  'Flecainide blocks the cardiac sodium channel and slows ventricular conduction.',
  'Sodium channel blockade widens the QRS complex and suppresses re-entry.',
  'Flecainide is prescribed only when ventricular function is preserved.',
].join(' ')

const SECTIONS: DocSection[] = [
  { heading: 'Rhythm versus rate control', body: BODY, sources: [{ reference: 1, page: 12 }], figureIds: [] },
]

const FIGURES: Figure[] = [
  {
    id: 'R1-FIG-001-P12',
    reference: 1,
    page: 12,
    dataUrl: PNG,
    width: 800,
    height: 420,
    context: 'Flecainide blocks the cardiac sodium channel and slows ventricular conduction in the ECG tracing.',
  } as Figure,
]

const DESIGN: DesignSpec = {
  sourceName: 'test',
  palette: { background: '#FFFFFF', text: '#111827', primary: '#1E3A5F', accent: '#B45309', muted: '#0E7490' },
  swatches: [],
  headingFont: 'Georgia',
  bodyFont: 'Helvetica',
  detectedFonts: [],
  layout: DEFAULT_LAYOUT,
  headerText: '',
  footer: { logo: '', owner: '', detectedOwner: '' },
}

function boundDocument(): GeneratedDocument {
  const doc: GeneratedDocument = {
    title: 'Antiarrhythmic therapy',
    subtitle: '',
    lead: '',
    sections: SECTIONS,
    takeaways: [],
    figureCaptions: [],
    ref2Evidence: [],
  }
  const result = purifyImages(
    'Flecainide sodium channel blockade',
    SECTIONS.map((section) => ({ heading: section.heading, body: section.body })),
    FIGURES.map((figure) => ({
      id: figure.id,
      src: figure.dataUrl,
      width: figure.width,
      height: figure.height,
      caption: 'Flecainide sodium channel blockade ECG tracing',
      context: figure.context,
    })),
  )
  expect(result.assignments).toHaveLength(1)
  return applyImageAssignments(doc, result)
}

describe('composition inserts approved images at their bound paragraph', () => {
  test('figure piece directly follows the paragraph named by paragraphId', () => {
    const doc = boundDocument()
    const assignment = doc.imageAssignments![0]
    const paragraphs = layoutParagraphTexts(doc.sections[0].body)
    expect(assignment.paragraphId).toBe('sec-01-p-02')
    expect(assignment.paragraphIndex).toBe(1)

    const pieces = buildPieces(doc, FIGURES, 'brochure', 'en')
    const paragraphIndex = pieces.findIndex(
      (piece) => piece.kind === 'paragraph' && piece.text === paragraphs[assignment.paragraphIndex],
    )
    expect(paragraphIndex).toBeGreaterThanOrEqual(0)
    const next = pieces[paragraphIndex + 1]
    expect(next.kind).toBe('figure')
    if (next.kind === 'figure') {
      expect(next.figure.id).toBe(assignment.figureId)
      expect(next.caption).toContain('Flecainide')
    }
  })

  test('paginate keeps every bound figure in the booklet', () => {
    const doc = boundDocument()
    const pieces = buildPieces(doc, FIGURES, 'brochure', 'en')
    const { pages } = paginate(pieces, 3)
    const rendered = pages.flat().filter((piece): piece is Extract<(typeof pieces)[number], { kind: 'figure' }> => piece.kind === 'figure')
    expect(rendered).toHaveLength(1)
    expect(rendered[0].figure.id).toBe(doc.imageAssignments![0].figureId)
  })

  test('rendered document HTML contains the bound image after its paragraph', () => {
    const doc = boundDocument()
    const html = renderDocumentHtml({
      doc,
      design: DESIGN,
      figures: FIGURES,
      productType: 'brochure',
      language: 'en',
      ref1Name: 'Primary reference',
      targetPages: 3,
    })
    const paragraphText = layoutParagraphTexts(doc.sections[0].body)[1]
    expect(html).toContain('class="fig"')
    expect(html).toContain(PNG)
    expect(html.indexOf('<img src=')).toBeGreaterThan(html.indexOf(paragraphText.slice(0, 40)))
  })
})
