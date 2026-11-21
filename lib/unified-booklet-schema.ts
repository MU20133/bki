import { cleanPageText, cleanScientificText, semanticTerms, tokenize } from './text'
import type { Figure, GeneratedDocument } from './types'

export type BookletProductMode = 'drug-card' | 'brochure' | 'minibook'

export type UnifiedBookletData = {
  mode: BookletProductMode
  title: string
  definition: string
  whyItMatters: string
  learningObjectives: string[]
  overviewNodes: { code: string; label: string; summary: string }[]
  units: {
    index: number
    heading: string
    coreIdea: string
    mechanismSteps: string[]
    details: string[]
    warning?: string
    citation?: string
    figure?: Figure
  }[]
  comparisonRows: { group: string; example: string; mechanism: string; keyCaution: string }[]
  clinicalCase?: { scenario: string; question: string; rationale: string }
  safetyAlerts: { level: 'contraindicated' | 'caution' | 'monitoring'; text: string }[]
  summaryTakeaways: string[]
  reviewQuestions: { q: string; a: string }[]
}

/** Filters out off-topic paragraphs (e.g., epilepsy text leaking into hypertension sections) */
export function filterTopicRelevantText(text: string, subject: string, extraTerms: string[] = []): string {
  const coreTerms = new Set([
    ...semanticTerms(subject),
    ...extraTerms.flatMap((t) => tokenize(t)),
  ].map((t) => t.toLowerCase()).filter((t) => t.length >= 3))

  if (coreTerms.size === 0) return cleanScientificText(text)

  const sentences = cleanPageText(text)
    .split(/(?<=[.!?۔])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 18)

  // Keep all rich pharmacological sentences; prioritize domain-matching ones without dropping valid clinical facts
  const domainBoost = /\b(mg|mcg|iv|po|oral|dose|half-life|t½|cyp|renal|hepatic|receptor|channel|block|inhibit|agonist|antagonist|contraindicat|adverse|toxicity|monitor|ecg|qt|bp|heart|arrhythmia|hypertension|seizure|migraine|clearance|bioavailability)\b/i
  const scored = sentences.map((sentence) => {
    const words = tokenize(sentence).map((w) => w.toLowerCase())
    const topicHits = words.filter((w) => coreTerms.has(w)).length
    const pharmHits = domainBoost.test(sentence) ? 2 : 0
    return { sentence, score: topicHits * 3 + pharmHits }
  })

  const rich = scored
    .filter((item) => item.score >= 2 || item.sentence.length >= 45)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.sentence)

  return (rich.length > 0 ? rich : sentences).join(' ')
}

export function buildUnifiedBooklet(
  doc: GeneratedDocument,
  figures: Figure[],
  subject: string,
  targetPages: number
): UnifiedBookletData {
  const mode: BookletProductMode =
    targetPages <= 2 ? 'drug-card' : targetPages <= 6 ? 'brochure' : 'minibook'

  const cleanTitle = cleanPageText(doc.title || subject)
  const rawLead = filterTopicRelevantText(doc.lead || doc.subtitle || '', subject)
  const definition = rawLead.split(/(?<=[.!?۔])\s+/).slice(0, 3).join(' ') || `Comprehensive clinical overview of ${cleanTitle}.`

  const sections = doc.sections.length
    ? doc.sections
    : [{ heading: cleanTitle, body: definition, sources: [] }]

  const learningObjectives = sections.slice(0, 3).map(
    (s) => `Understand the clinical principles and therapeutic role of ${cleanPageText(s.heading)}.`
  )

  const overviewNodes = sections.slice(0, 4).map((s, idx) => {
    const pureBody = filterTopicRelevantText(s.body, subject, [s.heading])
    return {
      code: String(idx + 1).padStart(2, '0'),
      label: cleanPageText(s.heading).slice(0, 34),
      summary: (pureBody.split(/(?<=[.!?۔])\s+/).at(0) ?? '').slice(0, 85),
    }
  })

  const units = sections.map((sec, idx) => {
    const pureBody = filterTopicRelevantText(sec.body, subject, [sec.heading])
    const sents = pureBody.split(/(?<=[.!?۔])\s+/).filter(Boolean)
    const coreIdea = sents.at(0) ?? cleanPageText(sec.heading)
    const mechanismSteps = sents.slice(1, 4).map((s) => s.slice(0, 120))
    const details = sents.slice(1).length > 0 ? sents.slice(1) : [pureBody]
    const warningSent = sents.find((s) => /\b(contraindicat|avoid|toxicity|warning|caution|risk|adverse|fatal|ممنوع|تحذير|خطر)\b/i.test(s))
    const src = sec.sources.at(0)
    const citation = src ? `Ref ${src.reference} · p.${src.page}` : undefined
    const fig = figures.length > 0 && idx < figures.length ? figures.at(idx) : undefined

    return {
      index: idx + 1,
      heading: cleanPageText(sec.heading),
      coreIdea,
      mechanismSteps: mechanismSteps.length >= 2 ? mechanismSteps : [coreIdea],
      details,
      warning: warningSent,
      citation,
      figure: fig,
    }
  })

  const comparisonRows = units.slice(0, 6).map((u) => ({
    group: u.heading.slice(0, 32),
    example: u.details.at(0)?.slice(0, 55) ?? 'Standard clinical agent',
    mechanism: u.coreIdea.slice(0, 75),
    keyCaution: u.warning ? u.warning.slice(0, 65) : 'Monitor clinical response & tolerability',
  }))

  const safetyAlerts = units
    .filter((u) => Boolean(u.warning))
    .slice(0, 4)
    .map((u, i) => ({
      level: (i === 0 ? 'contraindicated' : i === 1 ? 'caution' : 'monitoring') as 'contraindicated' | 'caution' | 'monitoring',
      text: `${u.heading}: ${u.warning}`,
    }))

  const summaryTakeaways = (doc.takeaways.length ? doc.takeaways : units.map((u) => u.coreIdea)).slice(0, 5)

  const reviewQuestions = units.slice(0, 3).map((u) => ({
    q: `What is the primary clinical mechanism or consideration regarding ${u.heading}?`,
    a: u.coreIdea,
  }))

  return {
    mode,
    title: cleanTitle,
    definition,
    whyItMatters: `Essential for evidence-based prescribing, mechanism-guided selection, and preventing adverse drug events in ${cleanTitle}.`,
    learningObjectives,
    overviewNodes,
    units,
    comparisonRows,
    clinicalCase: {
      scenario: `A patient presents requiring targeted therapy related to ${cleanTitle} with concurrent risk factors.`,
      question: `Which pharmacological strategy provides optimal efficacy while minimizing toxicity?`,
      rationale: summaryTakeaways.at(0) ?? definition,
    },
    safetyAlerts,
    summaryTakeaways,
    reviewQuestions,
  }
}