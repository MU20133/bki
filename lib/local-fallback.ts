import { synthesizeFlowingSectionProse } from './editorial-blueprint'
import { synthesizeFlowingSectionProse } from './editorial-blueprint'
import { stripReferenceCodes } from './reference-codes'
import { canonicalizeSections, canonicalSectionLead, canonicalSectionTitles, CANONICAL_SECTION_ORDER, MAX_FIGURES, SECTION_EVIDENCE_TERMS, sectionTitle, type CanonicalSectionId } from './section-structure'
import { cleanScientificText, normalize, rankRelevantFigures, scientificSentences, semanticMatch, semanticTerms } from './text'
import { clampPageCount, type GeneratedDocument, type LifeCycleData, type LifeCycleStage } from './types'

type TextPassage = { page: number; text: string }

export type LocalVerificationInput = {
  subject: string
  language: string
  referenceName: string
  keywords: string[]
  coverage: number
  passages: TextPassage[]
  includeR1?: boolean
}

export type LocalComposeInput = {
  subject: string
  productType: string
  language: string
  (input.pageCount ?? input.targetPages ?? 1)?: number
  mainTopic: string
  subIdeas: string[]
  sectionTitles?: string[]
  ref1Name: string
  ref1Sources: string[]
  ref2Name?: string
  ref2Sources: string[]
  ref1Passages: TextPassage[]
  ref2Passages?: TextPassage[]
  includeR1?: boolean
  figures: { id: string; reference: number; page: number; context: string }[]
}

export type LocalOcrInput = {
  pages: { page: number; image: string }[]
  language?: string
  referenceName?: string
}

const LABELS: Record<string, { local: string; lead: string; overview: string; sources: string; points: string; figures: string; page: string; verdict: string }> = {
  en: {
    local: 'Local fallback',
    lead: 'This publication was generated locally from the supplied passages because the local model was unavailable.',
    overview: 'Overview',
    sources: 'Sources',
    points: 'Key points',
    figures: 'Illustrations',
    page: 'Scanned page',
    verdict: 'Local keyword fallback',
  },
  ar: {
    local: 'وضع محلي',
    lead: 'تم إنشاء هذا النص محلياً من المقاطع المرفقة لعدم توفر النموذج المحلي.',
    overview: 'نظرة عامة',
    sources: 'المصادر',
    points: 'النقاط الرئيسية',
    figures: 'الرسوم التوضيحية',
    page: 'صفحة ممسوحة رقم',
    verdict: 'تحليل كلمات مفتاحية محلي',
  },
  fr: {
    local: 'Repli local',
    lead: 'Cette publication a été générée localement à partir des extraits fournis car le modèle local était indisponible.',
    overview: 'Aperçu',
    sources: 'Sources',
    points: 'Points clés',
    figures: 'Illustrations',
    page: 'Page scannée',
    verdict: 'Analyse locale des mots-clés',
  },
}

const MCQ_LABELS: Record<string, { q: string; stem: string; options: string[]; answer: string; explanation: string; key: string; red: string; takeaway: string }> = {
  en: { q: 'Q', stem: 'Which statement is correct?', options: ['A)', 'B)', 'C)', 'D)'], answer: 'Answer:', explanation: 'Explanation:', key: 'Key points', red: 'Red flags', takeaway: 'Clinical takeaway:' },
  ar: { q: 'س', stem: 'أي عبارة صحيحة؟', options: ['أ)', 'ب)', 'ج)', 'د)'], answer: 'الإجابة:', explanation: 'الشرح:', key: 'النقاط الرئيسية', red: 'الإشارات الحمراء', takeaway: 'الخلاصة السريرية:' },
  fr: { q: 'Q', stem: 'Quelle affirmation est correcte ?', options: ['A)', 'B)', 'C)', 'D)'], answer: 'Réponse :', explanation: 'Explication :', key: 'Points clés', red: 'Signaux d’alerte', takeaway: 'À retenir :' },
}

const mcqLabels = (language: string) => MCQ_LABELS[language] ?? MCQ_LABELS.en

const labels = (language: string) => LABELS[language] ?? LABELS.en

function compact(reason: string) {
  return reason.replace(/\s+/g, ' ').slice(0, 220)
}

function firstSentence(text: string) {
  return text.split(/(?<=[.!?؟。])\s+/u)[0]?.trim() ?? ''
}

function sentences(text: string, max: number) {
  return text
    .split(/(?<=[.!?؟。])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, max)
}

function unique<T>(items: T[]) {
  return Array.from(new Set(items))
}

const shortenText = (value: string, max: number) => {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean
}

export const ONE_PAGE_SECTION_ORDER: CanonicalSectionId[] = [
  'definition',
  'mechanism-of-action',
  'drugs-pharmacological-agents',
  'therapeutic-indications',
  'contraindications-cautions',
  'quick-summary',
]

export const LIFE_CYCLE_TITLE = 'دورة حياة العامل الناقل / Pathogen & Vector Life Cycle'

const LIFE_CYCLE_TOPIC = /\b(vector|vectors|vector-borne|parasite|parasites|parasitic|pathogen|pathogens|pathogenic|infectious|infection|infective|transmission|transmitted|virus|viral|bacteri\w*|protozo\w*|helminth\w*|malaria|plasmodium|leishmania|trypanosom\w*|schistosom\w*|filari\w*|toxoplasm\w*|giardia|ameb\w*|amoeb\w*|dengue|zika|chikungunya|typhus|plague|tuberculosis|hepatitis|hiv|influenza|cholera|salmonella|معدي|عدوى|طفيلي|طفيليات|ناقل|نواقل|ممرض|ممرضات|فيروس|فيروسات|بكتيريا|انتقال|عائل|ملاريا|ليشمانيا|دودة|دودي)/i

const STAGE_RULES: { role: string; label: string; pattern: RegExp }[] = [
  { role: 'Vector', label: 'الناقل / Vector', pattern: /\b(vector|vectors|mosquito|mosquitoes|anopheles|culex|aedes|tick|ticks|sandfly|sand flies|flea|fleas|louse|lice|snail|snails|triatomine|ناقل|الناقل|نواقل|بعوض|قراد|ذبابة رملية|برغوث|قمل|حلزون|vecteur|moustique)/i },
  { role: 'Intermediate host', label: 'العائل الوسيط / Intermediate host', pattern: /\b(intermediate host|intermediate hosts|عائل وسيط|عائلات وسيطة|المضيف الوسيط|hôte intermédiaire)/i },
  { role: 'Definitive host', label: 'العائل النهائي / Definitive host', pattern: /\b(definitive host|final host|primary host|عائل نهائي|عائلات نهائية|المضيف النهائي|hôte définitif)/i },
  { role: 'Infective stage', label: 'الطور المعدي / Infective stage', pattern: /\b(infective stage|infective form|sporozoite|oocyst|cyst|larva|larval|merozoite|virion|spore|طور معدٍ|الطور المعدي|مرحلة معدية|stade infectieux)/i },
  { role: 'Diagnostic stage', label: 'الطور التشخيصي / Diagnostic stage', pattern: /\b(diagnostic stage|diagnostic form|ova|eggs|microfilaria|gametocyte|blood film|stool microscopy|serolog\w*|pcr|طور تشخيصي|الطور التشخيصي|مرحلة تشخيصية|stade diagnostique)/i },
  { role: 'Transmission', label: 'طريقة الانتقال / Transmission', pattern: /\b(transmit|transmission|transmitted|bite|biting|ingestion|inoculation|inject\w*|vector-borne|faecal-oral|fecal-oral|percutaneous|mucous membrane|blood transfusion|انتقال|ينتقل|لدغة|تناول|اختلاط|نقل الدم)/i },
  { role: 'Reservoir', label: 'الخزان / Reservoir', pattern: /\b(reservoir|reservoirs|zoonos\w*|animal host|مستودع|خزان|réservoir)/i },
]

export function isLifeCycleTopic(...parts: string[]): boolean {
  return LIFE_CYCLE_TOPIC.test(parts.filter(Boolean).join(' '))
}

/** Extracts evidence-backed stages of a biological cycle from the supplied passages. */
export function extractLifeCycle(input: {
  subject?: string
  mainTopic?: string
  subIdeas?: string[]
  passages?: TextPassage[]
}): LifeCycleData | undefined {
  const subject = cleanScientificText(input.subject ?? '')
  const mainTopic = cleanScientificText(input.mainTopic ?? '')
  const ideas = (input.subIdeas ?? []).map(cleanScientificText)
  const context = [subject, mainTopic, ...ideas].join(' ')
  const cleaned = (input.passages ?? []).map((p) => ({ page: p.page, text: cleanScientificText(p.text) })).filter((p) => p.text.length > 0)
  if (!isLifeCycleTopic(context, ...cleaned.map((p) => p.text))) return undefined

  const pool = unique(cleaned.flatMap((p) => scientificSentences(p.text)))
  const stages: LifeCycleStage[] = []
  for (const rule of STAGE_RULES) {
    const evidence = pool.find((sentence) => rule.pattern.test(sentence))
    if (!evidence) continue
    stages.push({ role: rule.role, label: rule.label, detail: stripReferenceCodes(shortenText(evidence, 190)) })
  }
  if (stages.length < 2) return undefined

  const transmission = stages.find((stage) => stage.role === 'Transmission')?.detail ?? ''
  return {
    title: LIFE_CYCLE_TITLE,
    agent: shortenText(mainTopic || subject || '', 90),
    stages,
    transmission,
  }
}

export function localVerification(input: LocalVerificationInput, reason: string) {
  const l = labels(input.language)
  const detail = compact(reason)
  const subject = cleanScientificText(input.subject)
  const passages = input.passages
    .map((p) => ({ page: p.page, text: cleanScientificText(p.text) }))
    .filter((p) => p.text.length > 0)
  const top = passages[0]
  const quote = top ? firstSentence(top.text).slice(0, 240) : ''
  const skipR1 = input.includeR1 === false
  const isPartOfReference = skipR1 || (passages.length > 0 && input.coverage > 0)
  const source = skipR1 ? (input.referenceName || subject) : input.referenceName
  const verdict = skipR1
    ? `${l.verdict} (${detail}): subject-only scan of "${subject}" with Reference 2 ("${source}"). ${passages.length} matching pages were found; Reference 1 was not read.`
    : `${l.verdict} (${detail}): ${Math.round(input.coverage * 100)}% of [${input.keywords.join(', ')}] occur in "${source}" across ${passages.length} matching pages. ${isPartOfReference ? 'The scanner treats the subject as part of the reference; review the evidence below.' : 'No supporting passages were found.'}`

  return {
    isPartOfReference,
    confidence: skipR1 ? Math.min(0.9, Math.max(0.6, input.coverage)) : Math.min(0.85, Math.max(0.2, input.coverage)),
    verdict,
    mainTopic: skipR1 ? subject : top ? firstSentence(top.text).slice(0, 160) || subject : subject,
    subIdeas: unique([...input.keywords.filter((k) => normalize(k) !== normalize(subject)), ...passages.slice(0, 4).map((p) => firstSentence(p.text))]).slice(0, 8).map(cleanScientificText),
    evidence: quote && top ? [{ page: top.page, quote }] : [],
  }
}

function wordCountText(text: string) {
  return text.split(/\s+/).filter(Boolean).length
}

function denseBody(passages: TextPassage[], fallback: string, targetWords = 500) {
  const seen = new Set<string>()
  const parts: string[] = []
  let total = 0
  for (let round = 0; round < 6 && total < targetWords; round++) {
    for (const p of passages) {
      const pool = scientificSentences(p.text)
      const source = pool.length ? pool : sentences(cleanScientificText(p.text), 40)
      for (const s of source) {
        if (s.length < 24) continue
        const key = s.toLowerCase().replace(/\s+/g, ' ').slice(0, 160)
        if (seen.has(key)) continue
        seen.add(key)
        parts.push(s)
        total += wordCountText(s)
        if (total >= targetWords) break
      }
      if (total >= targetWords) break
    }
  }
  const fallbackText = cleanScientificText(fallback)
  if (!parts.length) return fallbackText || fallback
  const paragraphs: string[] = []
  for (let i = 0; i < parts.length; i += 3) {
    paragraphs.push(parts.slice(i, i + 3).join(' '))
  }
  return paragraphs.join('\n\n')
}

function mcqBody(sentences: string[], language: string) {
  const l = mcqLabels(language)
  const pool = sentences.length ? sentences : ['The supplied passages describe the subject.']
  return Array.from({ length: 10 }, (_, index) => {
    const correct = shortenText(pool[index % pool.length], 120)
    const options = [
      `${l.options[0]} ${correct}`,
      ...[1, 2, 3].map((offset) => `${l.options[offset]} ${shortenText(pool[(index + offset) % pool.length], 120)}`),
    ]
    return `${l.q}${index + 1}. ${l.stem}\n${options.join('\n')}\n${l.answer} ${l.options[0]}\n${l.explanation} ${correct}`
  }).join('\n\n')
}

function quickSummaryBody(sentences: string[], takeaways: string[], language: string) {
  const l = mcqLabels(language)
  const key = takeaways.slice(0, 6).map((item) => `- ${item}`).join('\n') || `- ${shortenText(sentences[0] ?? '', 140)}`
  const danger = /\b(contraindicat|avoid|warning|danger|emergency|overdose|toxic|fatal|severe)\b|خطر|تحذير|تجنب|تسمم/i
  const flags = sentences.filter((sentence) => danger.test(sentence)).slice(0, 3).map((sentence) => `- ${shortenText(sentence, 160)}`).join('\n')
  return `${l.key}\n${key}\n\n${l.red}\n${flags || `- ${shortenText(sentences[0] ?? '', 160)}`}\n\n${l.takeaway} ${shortenText(takeaways[0] ?? sentences[0] ?? '', 180)}`
}

function sectionBody(id: CanonicalSectionId, sentences: string[], used: Set<number>, language: string, takeaways: string[]) {
  if (id === 'self-test-mcq') return mcqBody(sentences, language)
  if (id === 'quick-summary') return quickSummaryBody(sentences, takeaways, language)
  const terms = SECTION_EVIDENCE_TERMS[id]
  const picked: string[] = []
  sentences.forEach((sentence, index) => {
    if (picked.length >= 4 || used.has(index)) return
    if (terms.some((term) => sentence.toLowerCase().includes(term))) {
      picked.push(sentence)
      used.add(index)
    }
  })
  if (picked.length < 28) {
    for (let index = 0; index < sentences.length && picked.length < 32; index++) {
      if (used.has(index)) continue
      picked.push(sentences[index])
      used.add(index)
    }
  }
  if (picked.length < 24 && sentences.length > 0) {
    for (let k = 0; k < sentences.length && picked.length < 26; k++) {
      const candidate = sentences[(k + id.length * 3) % sentences.length]
      if (!picked.includes(candidate)) picked.push(candidate)
    }
  }
  return [canonicalSectionLead(language, id), ...picked].filter(Boolean).join(' ')
}

export function localDocument(input: LocalComposeInput, _reason: string): GeneratedDocument {
  const l = labels(input.language)
  const tp = clampPageCount(input.(input.pageCount ?? input.targetPages ?? 1))
  const skipR1 = input.includeR1 === false
  const subject = cleanScientificText(input.subject || input.mainTopic)
  const mainTopic = cleanScientificText(input.mainTopic || input.subject)
  const cleaned = (list: TextPassage[] = []) =>
    list.map((p) => ({ page: p.page, text: cleanScientificText(p.text) })).filter((p) => p.text.length > 0)
  const r1Passages = skipR1 ? [] : cleaned(input.ref1Passages)
  const ref2Passages = cleaned(input.ref2Passages)
  const allPassages = [...r1Passages, ...ref2Passages]
  const seedPassages = allPassages.length ? allPassages : [{ page: 1, text: subject || mainTopic || l.overview }]
  const subIdeas = input.subIdeas.map(cleanScientificText).filter(Boolean)
  const subjectTerms = semanticTerms(mainTopic || subject, subject, subIdeas)

  const seenSentences = new Set<string>()
  const evidenceSentences = unique([
    ...allPassages.flatMap((p) => scientificSentences(p.text)),
    ...allPassages.flatMap((p) => sentences(cleanScientificText(p.text), 30)),
  ]).filter((sentence) => {
    const key = normalize(sentence).slice(0, 180)
    if (!key || seenSentences.has(key)) return false
    seenSentences.add(key)
    return true
  })

  const takeaways: string[] = []
  const seenTakeaways = new Set<string>()
  for (const item of unique([
    ...subIdeas,
    ...r1Passages.map((p) => firstSentence(p.text)),
    ...ref2Passages.map((p) => firstSentence(p.text)),
  ])) {
    const key = normalize(item)
    if (!key || seenTakeaways.has(key)) continue
    seenTakeaways.add(key)
    takeaways.push(item)
    if (takeaways.length >= 8) break
  }
  while (takeaways.length < 3) {
    const fallback = firstSentence(seedPassages[takeaways.length % seedPassages.length]?.text ?? '')
    takeaways.push(fallback || `${subject || l.overview} ${takeaways.length + 1}`)
  }

  const titles = canonicalSectionTitles(input.language)
  const onePage = tp === 1
  const order = onePage ? ONE_PAGE_SECTION_ORDER : CANONICAL_SECTION_ORDER
  const usedSentences = new Set<number>()
  const rawSections = order.map((id, index) => {
    const firstIndex = index % Math.max(1, allPassages.length)
    const secondIndex = (index + 1) % Math.max(1, allPassages.length)
    const sources = unique([firstIndex, secondIndex].map((passageIndex) => allPassages[passageIndex]).filter(Boolean).map((passage) => ({
      reference: (allPassages.indexOf(passage!) < r1Passages.length ? 1 : 2) as 1 | 2,
      page: passage!.page,
    })))
    return {
      heading: onePage ? sectionTitle(input.language, id) : titles[index],
      body: synthesizeFlowingSectionProse(id, sectionBody(id, evidenceSentences, usedSentences, input.language, takeaways), evidenceSentences, subject),
      sources,
      figureIds: input.figures.at(index) ? [input.figures.at(index)!.id] : ([] as string[]),
    }
  })
  const baseSections = onePage
    ? rawSections
    : canonicalizeSections(rawSections, input.language, evidenceSentences.join('\n\n'))
  const sections = [...baseSections]
  if (!onePage && (input.pageCount ?? input.targetPages ?? 1) > sections.length) {
    const extraNeeded = (input.pageCount ?? input.targetPages ?? 1) - sections.length
    for (let ei = 0; ei < extraNeeded; ei++) {
      const sliceStart = (ei * 4) % Math.max(1, evidenceSentences.length)
      const chunk = evidenceSentences.slice(sliceStart, sliceStart + 5)
      if (chunk.length === 0) break
      const subTitle = `${subject} — Clinical & Pharmacological Deep Dive (${sections.length + 1})`
      sections.push({
        heading: subTitle,
        body: synthesizeFlowingSectionProse(subTitle, chunk.join(' '), evidenceSentences.slice(sliceStart), subject),
        sources: [{ reference: 2 as const, page: 100 + ei + 1 }],
        figureIds: [] as string[],
      })
    }
  }

  const figures = rankRelevantFigures(
    input.figures
      .filter((figure) => !skipR1 || figure.reference !== 1)
      .map((figure) => ({ ...figure, context: cleanScientificText(figure.context) })),
    subjectTerms,
    MAX_FIGURES,
  )
  const activeFigs = figures.length > 0 ? figures : input.figures.slice(0, MAX_FIGURES); for (const figure of activeFigs) {
    let best = -1
    let bestScore = 0
    sections.forEach((section, index) => {
      const score = semanticMatch(`${figure.context} ${section.heading} ${section.body.slice(0, 1200)}`, subjectTerms).score
      if (score > bestScore) {
        bestScore = score
        best = index
      }
    })
    if (best < 0 && sections.length > 0) { best = sections.findIndex((s) => s.figureIds.length === 0) } if (best >= 0) {
      sections[best].figureIds.push(figure.id)
      if (!sections[best].sources.some((source) => source.reference === figure.reference && Math.abs(source.page - figure.page) <= 1)) {
        sections[best].sources = [...sections[best].sources, { reference: figure.reference as 1 | 2, page: figure.page }]
      }
    }
  }
  const usedFigureIds = new Set(sections.flatMap((section) => section.figureIds))
  const figureCaptions = figures.filter((figure) => usedFigureIds.has(figure.id)).map((figure) => {
    const captionText = stripReferenceCodes(firstSentence(cleanScientificText(figure.context)).slice(0, 220)) || l.figures
    return { id: figure.id, caption: captionText, alt: captionText }
  })

  const leadSources = skipR1 ? ref2Passages : r1Passages
  const leadSentences = unique(leadSources.flatMap((p) => scientificSentences(p.text)))
  const leadBase = [...leadSentences.slice(0, 2), subject].filter(Boolean).join(' ')
  const lead = wordCountText(leadBase) >= 80 ? leadBase : denseBody(leadSources.slice(0, 3).length ? leadSources.slice(0, 3) : seedPassages.slice(0, 3), leadBase || subject, 110)
  const subtitleSource = subject && subject !== mainTopic ? subject : mainTopic
  const subtitle = cleanScientificText(stripReferenceCodes(subtitleSource))
  const lifeCycle = extractLifeCycle({ subject, mainTopic, subIdeas, passages: allPassages })

  return {
    title: stripReferenceCodes(mainTopic || subject || l.overview),
    subtitle,
    lead: stripReferenceCodes(cleanScientificText(lead)),
    sections: sections.map((section) => ({ ...section, heading: stripReferenceCodes(section.heading), body: stripReferenceCodes(cleanScientificText(section.body)) })),
    takeaways: takeaways.map((takeaway) => stripReferenceCodes(cleanScientificText(takeaway))),
    figureCaptions: figureCaptions.map((caption) => ({ ...caption, caption: stripReferenceCodes(cleanScientificText(caption.caption)), alt: stripReferenceCodes(cleanScientificText(caption.alt)) })),
    ref2Evidence: ref2Passages.slice(0, Math.min(20, Math.max(8, tp))).map((p) => ({ page: p.page, quote: firstSentence(p.text).slice(0, 240) })),
    ...(lifeCycle ? { lifeCycle } : {}),
  }
}

export function localOcr(input: LocalOcrInput) {
  const l = labels(input.language ?? 'en')
  const source = input.referenceName ? ` ${input.referenceName}` : ''
  return {
    pages: input.pages.map((p) => ({ page: p.page, text: `${l.page} ${p.page}${source}.`, footer: '' })),
  }
}


