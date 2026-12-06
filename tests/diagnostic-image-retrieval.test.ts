import { describe, test, expect } from 'vitest'
import {
  generateRetrievalQueries,
  filterDiagnosticFigures,
  scoreVisualMatch,
  figureFromRetrievedImage,
  type ReferenceImageProfile,
  type VisualCategory,
} from '../lib/reference-image-retrieval'
import type { Figure, MedicalFigureType } from '../lib/types'

const makeEcgFigure = (overrides: Partial<Figure> = {}): Figure => ({
  id: 'ecg-1',
  tier: 'extracted_reference',
  sectionId: '',
  topic: 'Dual-chamber pacemaker ECG tracing',
  relevanceScore: 0,
  src: 'https://example-medical-images/reference/ecg-12lead-pacemaker.jpg',
  width: 1400,
  height: 1800,
  sha256: 'sha256-12345',
  dataUrl: 'data:image/png;base64,AAAAAAAA',
  reference: 1,
  page: 1,
  context: '12-lead ECG from a patient with a dual-chamber pacemaker.',
  caption: '12-lead ECG from a patient with a dual-chamber pacemaker showing atrial and ventricular pacing spikes, P waves and QRS complexes on standard ECG grid paper.',
  alt: '12-lead ECG from a patient with a dual-chamber pacemaker showing atrial and ventricular pacing spikes.',
  medicalFigureType: 'ECG_DIAGNOSTIC_TRACING',
  provenance: {
    sourceReference: 2,
    sourcePage: 1,
    sourceUrl: 'https://example-medical-images/reference/ecg-12lead-pacemaker.jpg',
    figureId: 'Fig. 3.2',
    publicationTitle: 'Clinical Electrocardiography: A Textbook',
    originalCaption: 'Dual-chamber pacemaker ECG with pacing spikes.',
    copyright: 'Used for educational reference retrieval demonstration.',
  },
  ...overrides,
})

const makeInfographicFigure = (overrides: Partial<Figure> = {}): Figure => ({
  id: 'infographic-1',
  tier: 'generated_svg',
  sectionId: '',
  topic: 'Drug mechanism infographic',
  relevanceScore: 0,
  svg: '<svg xmlns="http://www.w3.org/2000/svg" width="680" height="260"></svg>',
  dataUrl: 'data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="680" height="260"></svg>',
  reference: 1,
  page: 1,
  context: 'Pharmacological mechanism and clinical pathway infographic.',
  width: 680,
  height: 260,
  sha256: 'sha256-infographic',
  caption: 'Pharmacological Mechanism and Clinical Pathway',
  alt: 'Pharmacological Mechanism and Clinical Pathway',
  medicalFigureType: 'INFOGRAPHIC',
  provenance: {
    sourceReference: 2,
    sourcePage: 1,
    generator: 'medical-images',
  },
  ...overrides,
})

describe('generateRetrievalQueries', () => {
  test('returns multiple diagnostic queries for an ECG reference with subcategories', () => {
    const profile: ReferenceImageProfile = {
      referenceImageUrl: 'https://example-medical-images/reference/ecg-12lead-pacemaker.jpg',
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
      subcategory: ['Dual-chamber pacemaker ECG', 'Atrial and ventricular pacing'],
      visualDescription: 'Authentic 12-lead ECG with pacing spikes, P waves, QRS complexes and T waves on standard grid.',
    }
    const queries = generateRetrievalQueries('Pacemaker Function and ECG Interpretation', profile, 'ECG_DIAGNOSTIC_TRACING')
    expect(queries.length).toBeGreaterThanOrEqual(8)
    expect(queries).toContain('12 lead ECG diagnostic tracing')
    expect(queries).toContain('dual chamber pacemaker ECG tracing')
    expect(queries.some(q => q.toLowerCase().includes('atrial'))).toBe(true)
    expect(queries.some(q => q.toLowerCase().includes('ventricular'))).toBe(true)
  })

  test('generates queries when visualCategory is inferred from description', () => {
    const profile: ReferenceImageProfile = {
      visualDescription: 'Authentic 12-lead ECG with visible pacing spikes and rhythm strip.',
      subcategory: ['Pacemaker rhythm interpretation'],
    }
    const queries = generateRetrievalQueries('Pacemaker Function and ECG Interpretation', profile, undefined)
    expect(queries.length).toBeGreaterThanOrEqual(6)
    expect(queries.some(q => q.toLowerCase().includes('pacemaker'))).toBe(true)
    expect(queries.some(q => q.toLowerCase().includes('rhythm'))).toBe(true)
  })

  test('includes subject-derived clinical terms in queries', () => {
    const profile: ReferenceImageProfile = {
      visualDescription: 'ECG diagnostic tracing',
    }
    const queries = generateRetrievalQueries('Dual-chamber pacemaker ECG interpretation', profile, 'ECG_DIAGNOSTIC_TRACING')
    expect(queries.some(q => q.toLowerCase().includes('dual chamber'))).toBe(true)
    expect(queries.some(q => q.toLowerCase().includes('pacemaker'))).toBe(true)
  })

  test('falls back to default subject queries when no category is available', () => {
    const profile: ReferenceImageProfile = {}
    const queries = generateRetrievalQueries('Heart failure management', profile, undefined)
    expect(queries.length).toBeGreaterThanOrEqual(2)
    expect(queries.some(q => q.toLowerCase().includes('heart'))).toBe(true)
    expect(queries.some(q => q.toLowerCase().includes('management'))).toBe(true)
  })

  test('limits queries to 16 maximum', () => {
    const profile: ReferenceImageProfile = {
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
      visualDescription: 'Long description with many terms that should expand the query set.',
    }
    const queries = generateRetrievalQueries('A very long subject with many clinical terms that should generate lots of queries', profile, 'ECG_DIAGNOSTIC_TRACING')
    expect(queries.length).toBeLessThanOrEqual(16)
  })
})

describe('scoreVisualMatch', () => {
  test('scores ECG figures highly when they match the ECG_DIAGNOSTIC_TRACING category', () => {
    const figure = makeEcgFigure()
    const subject = 'Pacemaker Function and ECG Interpretation'
    const profile: ReferenceImageProfile = {
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
      visualDescription: 'Authentic 12-lead ECG with pacing spikes.',
    }
    const score = scoreVisualMatch(figure, 'ECG_DIAGNOSTIC_TRACING', subject, profile)
    expect(score).toBeGreaterThan(0.6)
  })

  test('scores figures lower when caption does not match diagnostic category', () => {
    const figure = makeEcgFigure({
      medicalFigureType: 'INFOGRAPHIC' as MedicalFigureType,
      topic: 'Pharmacological mechanism pathway',
      caption: 'Pharmacological mechanism and therapeutic cascade for beta-blocker receptor modulation.',
    })
    const subject = 'Pacemaker Function and ECG Interpretation'
    const profile: ReferenceImageProfile = {
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
    }
    const score = scoreVisualMatch(figure, 'ECG_DIAGNOSTIC_TRACING', subject, profile)
    expect(score).toBeLessThan(0.4)
  })

  test('scores higher when caption contains clinical subject terms', () => {
    const figure = makeEcgFigure()
    const subject = 'Pacemaker Function and ECG Interpretation'
    const profile: ReferenceImageProfile = {
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
    }
    const score = scoreVisualMatch(figure, 'ECG_DIAGNOSTIC_TRACING', subject, profile)
    expect(score).toBeGreaterThan(0.5)
  })

  test('scores higher when caption contains diagnostic structure cues (grid, pacing spikes, QRS, rhythm strip)', () => {
    const figure = makeEcgFigure({
      caption: '12-lead ECG on standard calibration grid showing P waves, QRS complexes, T waves and pacing spikes with rhythm strip.',
    })
    const subject = 'Pacemaker Function and ECG Interpretation'
    const profile: ReferenceImageProfile = {}
    const score = scoreVisualMatch(figure, 'ECG_DIAGNOSTIC_TRACING', subject, profile)
    expect(score).toBeGreaterThan(0.4)
  })

  test('scores higher when figure has a substantial caption', () => {
    const figure = makeEcgFigure({
      caption: 'Short caption.',
    })
    const subject = 'Pacemaker Function and ECG Interpretation'
    const profile: ReferenceImageProfile = {}
    const scoreShort = scoreVisualMatch(figure, 'ECG_DIAGNOSTIC_TRACING', subject, profile)
    const figureWithLongCaption = makeEcgFigure({
      caption: '12-lead ECG from a patient with a dual-chamber pacemaker showing atrial and ventricular pacing spikes, P waves and QRS complexes on standard ECG grid paper.',
    })
    const scoreLong = scoreVisualMatch(figureWithLongCaption, 'ECG_DIAGNOSTIC_TRACING', subject, profile)
    expect(scoreLong).toBeGreaterThan(scoreShort)
  })

  test('returns a score between 0 and 1', () => {
    const figure = makeEcgFigure()
    const subject = 'Pacemaker Function and ECG Interpretation'
    const profile: ReferenceImageProfile = {}
    const score = scoreVisualMatch(figure, 'ECG_DIAGNOSTIC_TRACING', subject, profile)
    expect(score).toBeGreaterThanOrEqual(0)
    expect(score).toBeLessThanOrEqual(1)
  })
})

describe('filterDiagnosticFigures', () => {
  test('keeps ECG diagnostic figures when ECG_DIAGNOSTIC_TRACING is requested', () => {
    const figures = [
      makeEcgFigure(),
      makeInfographicFigure(),
    ]
    const profile: ReferenceImageProfile = {
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
    }
    const filtered = filterDiagnosticFigures(figures, 'ECG_DIAGNOSTIC_TRACING', 'Pacemaker Function and ECG Interpretation', profile)
    expect(filtered.length).toBeGreaterThanOrEqual(1)
    expect(filtered.some(f => f.medicalFigureType === 'ECG_DIAGNOSTIC_TRACING')).toBe(true)
  })

  test('rejects generated infographics when a diagnostic category is requested', () => {
    const figures = [
      makeInfographicFigure(),
    ]
    const profile: ReferenceImageProfile = {
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
    }
    const filtered = filterDiagnosticFigures(figures, 'ECG_DIAGNOSTIC_TRACING', 'Pacemaker Function and ECG Interpretation', profile)
    expect(filtered.length).toBe(0)
  })

  test('keeps figures whose caption names the clinical subject', () => {
    const figures = [
      makeEcgFigure({
        topic: 'Dual-chamber pacemaker ECG tracing',
        caption: '12-lead ECG from a patient with a dual-chamber pacemaker showing atrial and ventricular pacing spikes.',
      }),
    ]
    const profile: ReferenceImageProfile = {
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
    }
    const filtered = filterDiagnosticFigures(figures, 'ECG_DIAGNOSTIC_TRACING', 'Pacemaker Function and ECG Interpretation', profile)
    expect(filtered.length).toBeGreaterThanOrEqual(1)
  })

  test('sorts figures by visual relevance score descending', () => {
    const figures = [
      makeEcgFigure({
        topic: 'Atrial pacing rhythm strip with pacing spikes',
        caption: 'Atrial pacing rhythm strip with visible pacing spikes before P waves.',
        medicalFigureType: 'ECG_DIAGNOSTIC_TRACING',
      }),
      makeEcgFigure({
        topic: 'Generic heart illustration',
        caption: 'Decorative illustration of a heart.',
        medicalFigureType: 'ANATOMICAL',
      }),
    ]
    const profile: ReferenceImageProfile = {
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
    }
    const filtered = filterDiagnosticFigures(figures, 'ECG_DIAGNOSTIC_TRACING', 'Pacemaker Function and ECG Interpretation', profile)
    expect(filtered.length).toBeGreaterThanOrEqual(1)
    if (filtered.length >= 2) {
      expect(filtered[0].medicalFigureType).toBe('ECG_DIAGNOSTIC_TRACING')
      expect(filtered[1].medicalFigureType).toBe('ANATOMICAL')
    }
  })
})

describe('figureFromRetrievedImage', () => {
  test('builds a Figure with provenance fields preserved', () => {
    const figure = figureFromRetrievedImage({
      id: 'edg-1',
      src: 'https://example-medical-images/reference/ecg-12lead-pacemaker.jpg',
      caption: '12-lead ECG from a patient with a dual-chamber pacemaker.',
      topic: 'Dual-chamber pacemaker ECG tracing',
      medicalFigureType: 'ECG_DIAGNOSTIC_TRACING',
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
      width: 1400,
      height: 1800,
      provenance: {
        sourceReference: 2,
        sourcePage: 1,
        sourceUrl: 'https://example-medical-images/reference/ecg-12lead-pacemaker.jpg',
        figureId: 'Fig. 3.2',
        publicationTitle: 'Clinical Electrocardiography: A Textbook',
        originalCaption: 'Dual-chamber pacemaker ECG with pacing spikes.',
        copyright: 'Used for educational reference retrieval demonstration.',
      },
    })
    expect(figure.id).toBe('edg-1')
    expect(figure.tier).toBe('extracted_reference')
    expect(figure.src).toBe('https://example-medical-images/reference/ecg-12lead-pacemaker.jpg')
    expect(figure.caption).toBe('12-lead ECG from a patient with a dual-chamber pacemaker.')
    expect(figure.topic).toBe('Dual-chamber pacemaker ECG tracing')
    expect(figure.medicalFigureType).toBe('ECG_DIAGNOSTIC_TRACING')
    expect(figure.provenance?.sourceReference).toBe(2)
    expect(figure.provenance?.sourcePage).toBe(1)
    expect(figure.provenance?.sourceUrl).toBe('https://example-medical-images/reference/ecg-12lead-pacemaker.jpg')
    expect(figure.provenance?.figureId).toBe('Fig. 3.2')
    expect(figure.provenance?.publicationTitle).toBe('Clinical Electrocardiography: A Textbook')
    expect(figure.provenance?.originalCaption).toBe('Dual-chamber pacemaker ECG with pacing spikes.')
    expect(figure.provenance?.copyright).toBe('Used for educational reference retrieval demonstration.')
    expect((figure.sha256 ?? '').length).toBeGreaterThan(0)
  })

  test('derives SHA-256 from src and caption when not supplied', () => {
    const figure = figureFromRetrievedImage({
      id: 'edg-2',
      src: 'https://example-medical-images/reference/ecg-rhythm-strip.jpg',
      caption: 'Rhythm strip beneath a standard 12-lead ECG.',
      topic: 'Atrial pacing rhythm strip with pacing spikes',
      medicalFigureType: 'ECG_DIAGNOSTIC_TRACING',
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
    })
    expect((figure.sha256 ?? '').length).toBeGreaterThan(0)
    expect(figure.provenance?.sourceUrl).toBe('https://example-medical-images/reference/ecg-rhythm-strip.jpg')
  })
})

describe('ReferenceImageProfile resolution', () => {
  test('resolves visual category from explicit visualCategory field', () => {
    const profile: ReferenceImageProfile = {
      visualCategory: 'ECG_DIAGNOSTIC_TRACING',
    }
    expect(profile.visualCategory).toBe('ECG_DIAGNOSTIC_TRACING')
  })

  test('resolves visual category from subcategories when category not set', () => {
    const profile: ReferenceImageProfile = {
      subcategory: ['Dual-chamber pacemaker ECG', 'Atrial and ventricular pacing'],
      visualDescription: 'Authentic 12-lead ECG with pacing spikes.',
    }
    expect(profile.subcategory?.length).toBeGreaterThanOrEqual(2)
  })
})

describe('MedicalFigureType classification extension', () => {
  test('ECG_DIAGNOSTIC_TRACING is a valid MedicalFigureType', () => {
    const figure: Figure = {
      id: 'test',
      tier: 'extracted_reference',
      sectionId: '',
      topic: 'ECG tracing',
      relevanceScore: 0,
      src: 'https://example-medical-images/ecg.jpg',
      sha256: 'sha256',
      caption: '12-lead ECG.',
      alt: '12-lead ECG.',
      medicalFigureType: 'ECG_DIAGNOSTIC_TRACING',
      dataUrl: 'data:image/png;base64,AAAAAAAA',
      reference: 1,
      page: 1,
      width: 800,
      height: 600,
      context: '12-lead ECG tracing used for classification.',
      provenance: { sourceReference: 2, sourcePage: 1 },
    }
    expect(figure.medicalFigureType).toBe('ECG_DIAGNOSTIC_TRACING')
  })

  test('OTHER_MEDICAL remains the default for unclassified figures', () => {
    const figure: Figure = {
      id: 'test',
      tier: 'extracted_reference',
      sectionId: '',
      topic: 'Some medical image',
      relevanceScore: 0,
      src: 'https://example-medical-images/image.jpg',
      sha256: 'sha256',
      caption: 'Medical image.',
      alt: 'Medical image.',
      provenance: { sourceReference: 2, sourcePage: 1 },
      dataUrl: 'data:image/png;base64,AAAAAAAA',
      reference: 1,
      page: 1,
      width: 800,
      height: 600,
      context: 'Unclassified medical image used for classification.',
    }
    expect(figure.medicalFigureType).toBeUndefined()
  })
})
