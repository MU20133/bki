import { describe, expect, test } from 'vitest'
import {
  buildContentChart,
  buildTopicMindMap,
  renderBarChartSvg,
  renderMindMapSvg,
} from '../lib/generated-visuals'
import { layoutParagraphTexts, purifyImages } from '../lib/image-purification'
import {
  FULL_PAGE_WORDS,
  isVisualPiece,
  PAGE_MODEL,
  splitPageZones,
  TEXT_ZONE_WORDS,
  visualForPiece,
  visualKindFor,
} from '../lib/page-layout'
import { buildPieces, paginate, type Piece } from '../lib/pagination'
import { renderDocumentHtml } from '../lib/render-document'
import { renderVisualBentoHtml } from '../lib/visual-bento-renderer'
import {
  DEFAULT_LAYOUT,
  type DesignSpec,
  type DocSection,
  type Figure,
  type GeneratedDocument,
} from '../lib/types'

const PNG = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUg'.repeat(12)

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

const sectionBody = (index: number, sentences = 6) =>
  Array.from({ length: sentences }, (_, i) => `Section ${index + 1} finding ${i + 1} describes mechanism and monitoring in detail.`).join(' ')

function sections(count = 5, sentences = 6): DocSection[] {
  return Array.from({ length: count }, (_, index) => ({
    heading: `Clinical section ${index + 1}`,
    body: sectionBody(index, sentences),
    sources: [{ reference: 1 as const, page: 10 + index }],
    figureIds: [],
  }))
}

function figures(count: number): Figure[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `R1-FIG-00${index + 1}-P${20 + index}`,
    reference: 1 as const,
    page: 20 + index,
    dataUrl: PNG,
    width: 800,
    height: 460,
    context: 'Mechanism, monitoring and safety findings from the reference.',
  }))
}

function documentWith(parts: DocSection[]): GeneratedDocument {
  return {
    title: 'Antiarrhythmic therapy',
    subtitle: '',
    lead: '',
    sections: parts,
    takeaways: [],
    figureCaptions: [],
    ref2Evidence: [],
  }
}

describe('page model: fixed two zones per page', () => {
  test('text and visual ratios fill the sheet and are configurable in one place', () => {
    expect(PAGE_MODEL.textZoneRatio).toBeCloseTo(0.6)
    expect(PAGE_MODEL.visualZoneRatio).toBeCloseTo(0.4)
    expect(PAGE_MODEL.textZoneRatio + PAGE_MODEL.visualZoneRatio).toBeCloseTo(1)
    expect(PAGE_MODEL.maxVisualsPerPage).toBe(3)
    expect(PAGE_MODEL.widthMm).toBe(210)
    expect(PAGE_MODEL.heightMm).toBe(297)
  })

  test('the prose budget targets the text zone, not the whole sheet', () => {
    expect(TEXT_ZONE_WORDS).toBeLessThan(FULL_PAGE_WORDS * PAGE_MODEL.textZoneRatio)
    expect(TEXT_ZONE_WORDS).toBeGreaterThan(250)
  })

  test('splitPageZones sends text pieces up and visuals down', () => {
    const figure: Piece = { kind: 'figure', figure: figures(1)[0], caption: 'Figure', alt: 'Figure' }
    const page: Piece[] = [
      { kind: 'section', heading: 'Heading' },
      { kind: 'paragraph', text: 'Body copy.' },
      figure,
      { kind: 'table', label: 'Key', rows: [['a', 'b']] },
      { kind: 'chart', heading: 'Depth', series: [{ label: 'A', value: 2 }] },
      { kind: 'mindmap', heading: 'Map', root: 'Topic', branches: [{ label: 'A', items: [] }] },
      { kind: 'diagram', heading: 'Flow', items: ['one', 'two'], variant: 1 },
    ]
    const { text, visuals } = splitPageZones(page)
    expect(text.map((piece) => piece.kind)).toEqual(['section', 'paragraph', 'table'])
    expect(visuals.map((piece) => piece.kind)).toEqual(['figure', 'chart', 'mindmap', 'diagram'])
    expect(visuals.every(isVisualPiece)).toBe(true)
  })

  test('every visual kind maps to the layout descriptor', () => {
    const contents: Piece[] = [
      { kind: 'figure', figure: figures(1)[0], caption: 'Cap', alt: 'Alt' },
      { kind: 'diagram', heading: 'Flow', items: ['one', 'two'], variant: 1 },
      { kind: 'chart', heading: 'Depth', series: [{ label: 'A', value: 2 }] },
      { kind: 'mindmap', heading: 'Map', root: 'Topic', branches: [{ label: 'A', items: [] }] },
    ]
    expect(contents.map((piece) => visualKindFor(piece))).toEqual(['image', 'infographic', 'chart', 'mind-map'])
    const visuals = contents.map((piece) => visualForPiece(piece))
    expect(visuals[0]?.url).toBe(PNG)
    expect(visuals[1]?.kind).toBe('infographic')
    expect(visuals[2]?.data).toContain('<svg')
    expect(visuals[3]?.data).toContain('<svg')
  })
})

describe('generated visuals are built from the booklet content', () => {
  test('chart series are the section sentence counts of this document', () => {
    const doc = documentWith(sections(4, 5))
    const chart = buildContentChart(doc)
    expect(chart.series).toHaveLength(4)
    expect(chart.series.every((entry) => entry.value === 5)).toBe(true)
    expect(chart.series[0].label).toBe('Clinical section 1')
  })

  test('mind map root and branches come from the topic and its sections', () => {
    const doc = documentWith(sections(4))
    const map = buildTopicMindMap(doc)
    expect(map.root).toBe('Antiarrhythmic therapy')
    expect(map.branches).toHaveLength(4)
    expect(map.branches[0].label).toBe('Clinical section 1')
    expect(map.branches[0].items[0]).toContain('Section 1 finding 1')
  })

  test('both generators emit self-contained SVG and escape markup', () => {
    const chart = renderBarChartSvg([{ label: 'A <b> & "B"', value: 3 }], { title: 'Title <x>' })
    expect(chart.startsWith('<svg')).toBe(true)
    expect(chart).toContain('&lt;b&gt;')
    expect(chart).not.toContain('<b>')
    const map = renderMindMapSvg('Root & <x>', [{ label: 'Branch', items: ['item'] }], { title: 'Map' })
    expect(map.startsWith('<svg')).toBe(true)
    expect(map).toContain('&amp;')
  })
})

describe('zone-aware pagination', () => {
  test('a visual never lands on a page without body text and none is dropped', () => {
    const doc = documentWith(sections(6, 8))
    const figs = figures(5)
    doc.sections[0].figureIds = [figs[0].id]
    doc.sections[2].figureIds = [figs[1].id]
    doc.sections[4].figureIds = [figs[2].id]
    doc.sections[1].figureIds = [figs[3].id]
    doc.sections[3].figureIds = [figs[4].id]

    const pieces = buildPieces(doc, figs, 'brochure', 'en')
    const result = paginate(pieces, 10)
    const visualPages = result.diagnostics.filter((page) => page.visualCount > 0)
    expect(visualPages.length).toBeGreaterThan(0)
    // Page 1 is the cover + glance overview; every later visual page needs body text.
    expect(
      visualPages.filter((page) => page.pageIndex > 0 && !page.hasBody).map((page) => page.pageIndex),
    ).toEqual([])
    expect(visualPages.every((page) => page.visualCount <= PAGE_MODEL.maxVisualsPerPage)).toBe(true)
    expect(result.diagnostics.reduce((sum, page) => sum + page.visualCount, 0)).toBe(
      pieces.filter(isVisualPiece).length,
    )
  })

  test('text on a visual page stays inside the reserved top-zone budget', () => {
    const doc = documentWith(sections(10, 12))
    const figs = figures(8)
    figs.forEach((figure, index) => doc.sections[index % doc.sections.length].figureIds.push(figure.id))
    const pieces = buildPieces(doc, figs, 'brochure', 'en')
    const result = paginate(pieces, 12)
    const splitPages = result.diagnostics.filter(
      (page) => page.visualCount > 0 && page.pageIndex < 11,
    )
    expect(splitPages.length).toBeGreaterThan(0)
    for (const page of splitPages) {
      expect(page.fitsTextZone, `page ${page.pageIndex} text ${page.textWeight} > ${result.zone.textCapacity}`).toBe(true)
    }
  })

  test('several visuals of one page are kept together in the bottom zone', () => {
    const figs = figures(2)
    const pieces: Piece[] = [
      { kind: 'cover' },
      { kind: 'section', heading: 'First unit' },
      { kind: 'paragraph', text: 'Body paragraph that the two figures illustrate. '.repeat(4) },
      { kind: 'figure', figure: figs[0], caption: 'Figure one', alt: 'Figure one' },
      { kind: 'figure', figure: figs[1], caption: 'Figure two', alt: 'Figure two' },
      { kind: 'section', heading: 'Second unit' },
      { kind: 'paragraph', text: 'Second body paragraph. '.repeat(10) },
      { kind: 'references' },
    ]
    const result = paginate(pieces, 2)
    const withVisuals = result.pages.find((page) => page.filter(isVisualPiece).length === 2)
    expect(withVisuals).toBeDefined()
    const zones = splitPageZones(withVisuals!)
    expect(zones.visuals).toHaveLength(2)
    expect(zones.text.every((piece) => !isVisualPiece(piece))).toBe(true)
  })
})

describe('rendering: text top zone, visual bottom zone', () => {
  test('every page exposes both zones and no page overflows the visual cap', () => {
    const doc = documentWith(sections(6, 8))
    const figs = figures(4)
    figs.forEach((figure, index) => doc.sections[index].figureIds.push(figure.id))
    const pieces = buildPieces(doc, figs, 'brochure', 'en')
    const html = renderDocumentHtml({
      doc,
      design: DESIGN,
      figures: figs,
      productType: 'brochure',
      language: 'en',
      ref1Name: 'Primary reference',
      targetPages: 10,
    })
    expect(html).toContain('class="page-top"')
    expect(html).toContain('class="page-bottom" data-visual-zone="1"')
    const pages = html.split('<section class="page').slice(1)
    for (const page of pages) {
      const zoneStart = page.indexOf('page-bottom')
      if (zoneStart < 0) continue
      const visuals = page.slice(zoneStart).match(/data-visual-kind="/g) ?? []
      expect(visuals.length).toBeGreaterThan(0)
      expect(visuals.length).toBeLessThanOrEqual(PAGE_MODEL.maxVisualsPerPage)
      expect(page.slice(0, zoneStart)).not.toContain('data-visual-kind=')
    }
    expect(html).toContain('object-fit:contain')
    expect(pieces.filter(isVisualPiece).length).toBeGreaterThanOrEqual(0)
  })

  test('fetched image renders in the bottom zone of the page that holds its paragraph', () => {
    const body = [
      'Rate control begins with a beta blocker and digoxin titrated to the resting heart rate.',
      'Adequate rate control reduces symptoms without restoring sinus rhythm.',
      'Anticoagulation is decided by the stroke risk score, not by rhythm status.',
      'Flecainide blocks the cardiac sodium channel and slows ventricular conduction.',
      'Sodium channel blockade widens the QRS complex and suppresses re-entry.',
      'Flecainide is prescribed only when ventricular function is preserved.',
    ].join(' ')
    const parts: DocSection[] = [
      { heading: 'Rhythm control', body, sources: [{ reference: 1, page: 12 }], figureIds: [] },
      { heading: 'Rate control', body: sectionBody(2, 6), sources: [{ reference: 1, page: 13 }], figureIds: [] },
      { heading: 'Anticoagulation', body: sectionBody(3, 6), sources: [{ reference: 1, page: 14 }], figureIds: [] },
    ]
    const figs = figures(1)
    const paragraphs0 = layoutParagraphTexts(parts[0].body)
    const result = purifyImages(
      'Flecainide sodium channel blockade',
      parts.map((section) => ({ heading: section.heading, body: section.body })),
      [
        {
          id: figs[0].id,
          src: PNG,
          width: 800,
          height: 460,
          caption: paragraphs0[1],
          context: paragraphs0[1],
        },
      ],
    )
    expect(result.assignments).toHaveLength(1)
    const doc = documentWith(parts)
    const bound = { ...doc, sections: doc.sections.map((section, index) => (index === 0 ? { ...section, figureIds: [figs[0].id] } : section)) }
    const paragraphs = layoutParagraphTexts(parts[0].body)
    const anchor = paragraphs[result.assignments[0].paragraphIndex]
    const html = renderDocumentHtml({
      doc: bound,
      design: DESIGN,
      figures: figs,
      productType: 'brochure',
      language: 'en',
      ref1Name: 'Primary reference',
      targetPages: 6,
    })
    const pages = html.split('<section class="page').slice(1)
    const pageWithAnchor = pages.find((page) => page.includes(anchor.slice(0, 60)))
    expect(pageWithAnchor).toBeDefined()
    expect(pageWithAnchor).toContain(PNG)
    expect(pageWithAnchor!.indexOf('page-bottom')).toBeLessThan(pageWithAnchor!.indexOf(PNG))
    expect(pageWithAnchor!.indexOf('page-bottom')).toBeGreaterThan(pageWithAnchor!.indexOf(anchor.slice(0, 40)))
  })

  test('generated infographic, chart and mind map each render', () => {
    const doc = documentWith(sections(6, 8))
    const html = renderDocumentHtml({
      doc,
      design: DESIGN,
      figures: [],
      productType: 'brochure',
      language: 'en',
      ref1Name: 'Primary reference',
      targetPages: 8,
    })
    expect(html).toContain('data-visual-kind="infographic"')
    expect(html).toContain('data-visual-kind="chart"')
    expect(html).toContain('data-visual-kind="mind-map"')
    expect(html).toContain('Content depth by section')
    expect(html).toContain('class="visual-grid')
  })

  test('the bento preview/PDF path uses the same bottom visual zone', () => {
    const doc = documentWith(sections(5, 4))
    doc.sections[0].figureIds = ['R1-FIG-001-P20']
    doc.figureCaptions = [{ id: 'R1-FIG-001-P20', caption: 'Bound figure', alt: 'Bound figure' }]
    const figs = figures(1)
    const html = renderVisualBentoHtml({
      doc,
      design: DESIGN,
      figures: figs,
      language: 'en',
      ref1Name: 'Primary reference',
      ref1Sources: ['Primary reference'],
      ref2Sources: [],
      targetPages: 4,
      theme: { primary: '#1E3A5F', secondary1: '#B45309', secondary2: '#0E7490' },
      subject: 'Antiarrhythmic therapy',
    })
    // The Visual Bento + Infographic path now renders the single full-page split
    // (top text / bottom visual), so it must expose the visual-zone markers and
    // place the fetched image in the bottom zone, not the top text zone.
    expect(html).toContain('page-bottom')
    expect(html).toContain('data-visual-zone="1"')
    expect(html).toContain('data-visual-kind="image"')
    const zone = html.indexOf('data-visual-zone="1"')
    expect(zone).toBeGreaterThan(-1)
    expect(html.indexOf(PNG)).toBeGreaterThan(zone)
    expect(html).toContain('object-fit:contain')
  })

  test('no candidate images: page still renders, no fetched image appears', () => {
    const parts = sections(4)
    const empty = purifyImages(
      'Antiarrhythmic therapy',
      parts.map((section) => ({ heading: section.heading, body: section.body })),
      [],
    )
    expect(empty.assignments).toEqual([])
    const doc = documentWith(parts.map((section) => ({ ...section, figureIds: empty.assignments.map((a) => a.figureId) })))
    const html = renderDocumentHtml({
      doc,
      design: DESIGN,
      figures: [],
      productType: 'brochure',
      language: 'en',
      ref1Name: 'Primary reference',
      targetPages: 6,
    })
    expect(html).toContain('class="page-top"')
    expect(html).not.toContain('data-visual-kind="image"')
    expect(html).toContain('data-visual-kind="chart"')
  })
})
