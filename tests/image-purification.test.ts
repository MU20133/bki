import { describe, expect, test } from 'vitest'
import {
  applyImageAssignments,
  deriveVisualIntent,
  extractVisualNeeds,
  layoutParagraphTexts,
  purifyImages,
  scoreCandidate,
  validateCandidate,
  type ImageCandidate,
  type PurificationSectionInput,
  type RelevanceScorer,
} from '../lib/image-purification'
import type { GeneratedDocument } from '../lib/types'

const PNG = 'data:image/png;base64,' + 'iVBORw0KGgoAAAANSUhEUg'.repeat(12)
const sha = (char: string) => char.repeat(64)

const SECTION: PurificationSectionInput = {
  heading: 'Sodium channel blockade',
  body: [
    'Flecainide blocks the cardiac sodium channel and slows conduction through the ventricular myocardium.',
    'This sodium channel blockade widens the QRS complex and suppresses re-entrant ventricular arrhythmia.',
    'Flecainide is therefore reserved for structurally normal hearts with documented arrhythmia.',
    'Amiodarone prolongs the action potential and refractory period across atrial and ventricular tissue.',
    'Amiodarone also blocks potassium channels and produces a long QT interval.',
    'Amiodarone is used when ventricular arrhythmia persists despite first-line antiarrhythmic drug therapy.',
  ].join(' '),
}
const SECTIONS: PurificationSectionInput[] = [SECTION]
const TOPIC = 'Antiarrhythmic drug therapy: flecainide and amiodarone'

function candidate(overrides: Partial<ImageCandidate> & { id: string }): ImageCandidate {
  return {
    src: PNG,
    width: 800,
    height: 420,
    sha256: sha('a'),
    caption: 'Flecainide sodium channel blockade ECG tracing from the reference',
    context: 'Flecainide blocks the cardiac sodium channel and slows conduction.',
    ...overrides,
  }
}

const AMIODARONE = candidate({
  id: 'fig-amiodarone',
  sha256: sha('b'),
  caption: 'Amiodarone action potential and long QT interval ECG figure',
  context: 'Amiodarone prolongs the action potential and blocks potassium channels.',
})

describe('extractVisualNeeds', () => {
  test('derives topic vocabulary and one need per rendered paragraph', () => {
    const needs = extractVisualNeeds(TOPIC, SECTIONS)
    expect(needs.map((need) => need.paragraphId)).toEqual(['sec-01-p-01', 'sec-01-p-02'])
    expect(needs[0]).toMatchObject({ sectionId: 'sec-01', paragraphIndex: 0, needsIllustration: true })
    expect(needs[0].concept).toBeTruthy()
    expect(needs[0].kind).toBe('mechanism')
  })

  test('ignores function words so paragraph vocabulary stays specific', () => {
    const [first] = extractVisualNeeds(TOPIC, SECTIONS)
    expect(first.distinctiveTerms).toContain('sodium')
    expect(first.distinctiveTerms).not.toContain('the')
    expect(first.distinctiveTerms).not.toContain('for')
    expect(first.distinctiveTerms).not.toContain('with')
    // Topic words are carried by the topic, not by the paragraph gate.
    expect(first.distinctiveTerms).not.toContain('flecainid')
  })

  test('paragraph blocks match the renderer layout', () => {
    const paragraphs = layoutParagraphTexts(SECTION.body)
    expect(paragraphs).toHaveLength(extractVisualNeeds(TOPIC, SECTIONS).length)
    expect(paragraphs[0]).toContain('Flecainide')
    expect(deriveVisualIntent({ topic: TOPIC, sections: SECTIONS }).sections[0].paragraphs).toHaveLength(2)
  })

  test('question blocks and short paragraphs are not illustrated', () => {
    const needs = extractVisualNeeds('Antiplatelet therapy', [
      { heading: 'Self-test MCQs', body: SECTION.body },
      { heading: 'Definition', body: 'Brief intro.' },
    ])
    expect(needs.every((need) => !need.needsIllustration)).toBe(true)
    expect(needs.map((need) => need.reason)).toContain('question-or-reference-block')
    expect(needs.map((need) => need.reason)).toContain('paragraph-too-short')
  })
})

describe('validateCandidate', () => {
  test('flags an insecure remote URL and accepts a data URL as verified', () => {
    expect(validateCandidate(candidate({ id: 'a', src: 'http://example.org/x.png' })).ok).toBe(false)
    const https = validateCandidate(candidate({ id: 'b', src: 'https://example.org/x.png' }))
    expect(https.ok).toBe(true)
    if (https.ok) {
      expect(https.verified).toBe(false)
      expect(https.notes).toContain('unverified-asset')
    }
    expect(validateCandidate(candidate({ id: 'c' })).ok).toBe(true)
  })

  test('rejects placeholders, stock assets, uncleared rights and tiny assets', () => {
    for (const bad of [
      candidate({ id: 'ph', caption: 'Placeholder for flecainide figure' }),
      candidate({ id: 'wm', caption: 'Flecainide tracing iStockphoto' }),
      candidate({ id: 'rights', rightsCleared: false }),
      candidate({ id: 'tiny', width: 40, height: 30 }),
      candidate({ id: 'ratio', width: 2000, height: 120 }),
      candidate({ id: 'nocap', caption: '' }),
    ]) {
      expect(validateCandidate(bad).ok).toBe(false)
    }
  })
})

describe('scoreCandidate', () => {
  test('scores topic and paragraph separately and rejects generic overlap', () => {
    const [need] = extractVisualNeeds(TOPIC, SECTIONS)
    const onTopic = scoreCandidate(candidate({ id: 'on' }), TOPIC, need)
    expect(onTopic.topicScore).toBeGreaterThanOrEqual(0.34)
    expect(onTopic.paragraphScore).toBeGreaterThanOrEqual(0.25)
    expect(onTopic.passesParagraph).toBe(true)

    const generic = scoreCandidate(
      candidate({ id: 'generic', caption: 'Clinical antiarrhythmic drug therapy overview diagram', context: '' }),
      TOPIC,
      need,
    )
    expect(generic.topicScore).toBeGreaterThanOrEqual(0.34)
    expect(generic.passesParagraph).toBe(false)
  })

  test('an injected RelevanceScorer can only nudge, never rescue, a mismatch', () => {
    const [need] = extractVisualNeeds(TOPIC, SECTIONS)
    const offTopic = candidate({ id: 'off', caption: 'Acute appendicitis ultrasound', context: '' })
    const noop: RelevanceScorer = { score: () => null }
    const always: RelevanceScorer = { score: () => 1 }
    const baseline = scoreCandidate(offTopic, TOPIC, need, noop)
    const boosted = scoreCandidate(offTopic, TOPIC, need, always)

    expect(boosted.paragraphScore).toBeGreaterThan(baseline.paragraphScore)
    expect(boosted.topicScore).toBe(baseline.topicScore)
    expect(boosted.matchedTopicTerms).toHaveLength(0)
  })
})

describe('purifyImages', () => {
  test('binds specific images to the paragraph whose concept they illustrate', () => {
    const result = purifyImages(TOPIC, SECTIONS, [candidate({ id: 'fig-flecainide' }), AMIODARONE])

    expect(result.assignments).toHaveLength(2)
    const flecainide = result.assignments.find((assignment) => assignment.figureId === 'fig-flecainide')
    const amiodarone = result.assignments.find((assignment) => assignment.figureId === 'fig-amiodarone')
    expect(flecainide).toMatchObject({
      sectionId: 'sec-01',
      paragraphId: 'sec-01-p-01',
      paragraphIndex: 0,
      placement: 'after-paragraph',
      url: PNG,
    })
    expect(amiodarone?.paragraphId).toBe('sec-01-p-02')
    expect(flecainide!.topicScore).toBeGreaterThanOrEqual(0.34)
    expect(flecainide!.paragraphScore).toBeGreaterThanOrEqual(0.25)
    expect(flecainide!.source).toBeUndefined()
    expect(flecainide!.verified).toBe(true)
  })

  test('rejects an image that shares only the generic topic', () => {
    const result = purifyImages(TOPIC, SECTIONS, [
      candidate({ id: 'fig-generic', caption: 'Clinical antiarrhythmic drug therapy overview diagram', context: '' }),
    ])
    expect(result.assignments).toHaveLength(0)
    expect(result.rejected[0]).toMatchObject({ figureId: 'fig-generic' })
    expect(result.rejected[0].reasons).toContain('below-paragraph-threshold')
    expect(result.rejected[0].candidate.id).toBe('fig-generic')
  })

  test('rejects an off-topic image', () => {
    const result = purifyImages(TOPIC, SECTIONS, [
      candidate({ id: 'fig-appendix', caption: 'Appendicitis ultrasound image of the right lower quadrant', context: '' }),
    ])
    expect(result.assignments).toHaveLength(0)
    expect(result.rejected[0].reasons).toContain('below-topic-threshold')
  })

  test('rejects unusable, unlicensed, duplicated and placeholder assets with reasons', () => {
    const result = purifyImages(TOPIC, SECTIONS, [
      candidate({ id: 'fig-tiny', width: 40, height: 30 }),
      candidate({ id: 'fig-placeholder', caption: 'Placeholder for flecainide sodium channel figure' }),
      candidate({ id: 'fig-watermark', caption: 'Flecainide sodium channel blockade Shutterstock stockphoto' }),
      candidate({ id: 'fig-uncleared', caption: 'Flecainide sodium channel tracing', rightsCleared: false }),
      candidate({ id: 'fig-no-caption', caption: '' }),
      candidate({ id: 'fig-dupe', sha256: sha('a') }),
      candidate({ id: 'fig-valid', sha256: sha('c'), caption: 'Flecainide sodium channel blockade ECG with widened QRS' }),
    ])

    const reasons = new Map(result.rejected.map((item) => [item.figureId, item.reasons]))
    expect(reasons.get('fig-tiny')).toContain('invalid-dimensions')
    expect(reasons.get('fig-placeholder')).toContain('placeholder')
    expect(reasons.get('fig-watermark')).toContain('safety-watermark')
    expect(reasons.get('fig-uncleared')).toContain('license-blocked')
    expect(reasons.get('fig-no-caption')).toContain('missing-metadata')
    expect(reasons.get('fig-dupe')).toContain('duplicate')
    expect(result.assignments.map((assignment) => assignment.figureId)).toEqual(['fig-valid'])
    expect(result.diagnostics.candidates).toBe(7)
    expect(result.diagnostics.assigned).toBe(1)
  })

  test('rejects near-duplicate captions for different URLs', () => {
    const result = purifyImages(TOPIC, SECTIONS, [
      candidate({ id: 'fig-a', sha256: undefined, src: PNG + 'A'.repeat(30) }),
      candidate({
        id: 'fig-b',
        sha256: undefined,
        src: PNG + 'B'.repeat(44),
        caption: 'Flecainide sodium channel blockade ECG tracing from the reference material',
      }),
    ])
    expect(result.assignments).toHaveLength(1)
    expect(result.rejected.map((item) => item.reasons)).toContainEqual(['duplicate'])
  })

  test('never assigns the same image twice', () => {
    const result = purifyImages(
      TOPIC,
      [...SECTIONS, { heading: 'Ventricular arrhythmia', body: SECTIONS[0].body }],
      [candidate({ id: 'fig-only' }), candidate({ id: 'fig-only-copy', sha256: sha('a'), caption: 'Flecainide sodium channel blockade repeat figure' })],
    )
    expect(result.assignments).toHaveLength(1)
    expect(result.assignments[0].figureId).toBe('fig-only')
  })

  test('respects maxPerSection', () => {
    const result = purifyImages(TOPIC, SECTIONS, [candidate({ id: 'f1' }), AMIODARONE], { maxPerSection: 1 })
    expect(result.assignments).toHaveLength(1)
    expect(result.rejected.some((item) => item.reasons.includes('section-limit'))).toBe(true)
  })

  test('returns no assignment when there are no candidates', () => {
    const result = purifyImages(TOPIC, SECTIONS, [])
    expect(result.assignments).toHaveLength(0)
    expect(result.rejected).toHaveLength(0)
    expect(result.diagnostics).toMatchObject({ candidates: 0, valid: 0, assigned: 0, paragraphSlots: 2 })
  })

  test('returns no assignment when no paragraph needs a visual', () => {
    const result = purifyImages('Antiplatelet therapy', [{ heading: 'Self-test MCQs', body: SECTION.body }], [candidate({ id: 'f1' })])
    expect(result.assignments).toHaveLength(0)
    expect(result.rejected[0].reasons).toContain('no-visual-intent')
  })
})

describe('applyImageAssignments', () => {
  test('writes section figure ids, captions and paragraph bindings into the document', () => {
    const doc: GeneratedDocument = {
      title: 'Antiarrhythmics',
      subtitle: '',
      lead: '',
      sections: SECTIONS.map((section) => ({ heading: section.heading, body: section.body, sources: [], figureIds: [] })),
      takeaways: [],
      figureCaptions: [],
      ref2Evidence: [],
    }
    const result = purifyImages(TOPIC, SECTIONS, [candidate({ id: 'fig-flecainide' })])
    const bound = applyImageAssignments(doc, result)

    expect(bound.sections[0].figureIds).toEqual(['fig-flecainide'])
    expect(bound.sections[0].figureBindings?.[0]).toMatchObject({ figureId: 'fig-flecainide', paragraphIndex: 0 })
    expect(bound.imageAssignments).toHaveLength(1)
    expect(bound.figureCaptions.find((caption) => caption.id === 'fig-flecainide')?.caption).toContain('Flecainide')
  })
})
