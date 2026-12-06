import { describe, expect, test } from 'vitest'
import {
  captionFromContext,
  isBoilerplateCaption,
  purifyImages,
  type ImageCandidate,
} from '../lib/image-purification'

/**
 * Regression guard for the real-world drop: every figure cropped from a PDF is
 * captioned with the page text it sits on. That text starts with the running
 * header, so all captions were identical and the near-duplicate rule rejected
 * 16 of 19 genuinely different images as "duplicates".
 */

const HEADER =
  'ANTIARRHYTHMIC DRUGS (VAUGHAN WILLIAMS) PHARMACOLOGY TOPIC Antiarrhythmic Drugs (Vaughan Williams) 2 At a glance CLASS I'

const src = (i: number) =>
  'data:image/png;base64,' +
  ['iVBORw0KGgoAAAANSUhEUg', 'JVBERi0xLjQKJcOkw7zDtsO4', 'R0lGODlhAQABAIAAAP', 'UklGRiIAAABXRUJQVlA4IBYAAAAwAQCdASoBAAEAAUAmJaQAA3AA'][i % 4] +
  'A'.repeat(220 + i * 13)

const BODY_A =
  'Flecainide blocks the cardiac sodium channel and slows ventricular conduction. Sodium channel blockade widens the QRS complex during sinus rhythm. Flecainide is reserved for structurally normal hearts with documented arrhythmia.'
const BODY_B =
  'Amiodarone prolongs the action potential and blocks potassium channels in ventricular tissue. Potassium channel blockade extends repolarisation and the refractory period. Amiodarone treats rhythm control in structural heart disease.'
const BODY_C =
  'Quinidine and procainamide are Class IA sodium channel blockers that prolong the QT interval. Class IA agents treat atrial and ventricular arrhythmias. QT prolongation requires monitoring for torsades de pointes.'

const SECTIONS = [
  { sectionId: 'sec-01', heading: 'Sodium channel blockade', body: BODY_A },
  { sectionId: 'sec-02', heading: 'Potassium channel blockade', body: BODY_B },
  { sectionId: 'sec-03', heading: 'Class IA agents', body: BODY_C },
]

const TOPIC = 'Antiarrhythmic drug therapy: flecainide and amiodarone'

describe('boilerplate captions', () => {
  test('a running header is recognised as boilerplate, a real caption is not', () => {
    expect(isBoilerplateCaption(HEADER)).toBe(true)
    expect(isBoilerplateCaption('@DRUG_EXPLORATION TELEGRAM 12')).toBe(true)
    expect(isBoilerplateCaption('Flecainide sodium channel blockade in ventricular myocardium.')).toBe(false)
  })

  test('caption derivation skips the header and keeps the informative sentence', () => {
    const caption = captionFromContext(`${HEADER} Flecainide blocks the cardiac sodium channel and slows ventricular conduction.`)
    expect(caption).toContain('Flecainide blocks')
    expect(isBoilerplateCaption(caption)).toBe(false)
  })

  test('distinct images sharing one page header are all kept', () => {
    const candidates: ImageCandidate[] = [BODY_A, BODY_B, BODY_C].map((body, index) => ({
      id: `FIG-${index + 1}`,
      src: src(index),
      width: 800,
      height: 460,
      // identical, boilerplate caption on every candidate
      caption: HEADER,
      context: body,
    }))

    const result = purifyImages(TOPIC, SECTIONS, candidates, { maxImages: 10, maxPerSection: 2 })

    expect(result.rejected.filter((item) => item.reasons.includes('duplicate'))).toHaveLength(0)
    expect(result.assignments).toHaveLength(3)
    // one image per section, bound to that section's paragraph
    expect(new Set(result.assignments.map((assignment) => assignment.sectionId)).size).toBe(3)
  })

  test('the same asset is still rejected as a duplicate regardless of caption', () => {
    const shared: ImageCandidate = {
      id: 'FIG-A',
      src: src(1),
      width: 800,
      height: 460,
      caption: 'Flecainide sodium channel blockade ECG tracing',
      context: BODY_A,
      sha256: 'c'.repeat(64),
    }
    const copy: ImageCandidate = {
      ...shared,
      id: 'FIG-B',
      caption: 'Amiodarone action potential review figure',
      context: BODY_B,
    }
    const result = purifyImages(TOPIC, SECTIONS, [shared, copy], { maxImages: 10, maxPerSection: 2 })
    expect(result.assignments).toHaveLength(1)
    expect(result.rejected.some((item) => item.reasons.includes('duplicate'))).toBe(true)
  })
})
