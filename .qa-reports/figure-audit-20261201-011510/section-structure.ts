import { cleanScientificText, MIN_FIGURES, MAX_FIGURES, normalize } from './text'

export { MIN_FIGURES, MAX_FIGURES }

export type CanonicalSectionId =
  | 'definition'
  | 'at-a-glance'
  | 'life-cycle-physiology'
  | 'etiology-causes'
  | 'classification-nomenclature'
  | 'mechanism-of-action'
  | 'drugs-pharmacological-agents'
  | 'pharmacokinetics-adme'
  | 'pharmacodynamics'
  | 'therapeutic-indications'
  | 'contraindications-cautions'
  | 'adverse-drug-reactions'
  | 'drug-interactions'
  | 'therapeutic-monitoring'
  | 'special-populations'
  | 'overdose-toxicity'
  | 'quick-summary'
  | 'self-test-mcq'

export const CANONICAL_SECTION_ORDER: CanonicalSectionId[] = [
  'definition',
  'at-a-glance',
  'life-cycle-physiology',
  'etiology-causes',
  'classification-nomenclature',
  'mechanism-of-action',
  'drugs-pharmacological-agents',
  'pharmacokinetics-adme',
  'pharmacodynamics',
  'therapeutic-indications',
  'contraindications-cautions',
  'adverse-drug-reactions',
  'drug-interactions',
  'therapeutic-monitoring',
  'special-populations',
  'overdose-toxicity',
  'quick-summary',
  'self-test-mcq',
]

export const SECTION_COUNT = CANONICAL_SECTION_ORDER.length
/** Extract a smaller candidate pool first, then rank it down to 3-6 figures. */
export const FIGURE_CANDIDATE_LIMIT = 45

const TITLES: Record<string, Record<CanonicalSectionId, string>> = {
  en: {
    definition: 'Definition',
    'at-a-glance': 'At a Glance / Visual Infographic',
    'life-cycle-physiology': 'Life Cycle or Physiology',
    'etiology-causes': 'Etiology and Causes',
    'classification-nomenclature': 'Classification and Nomenclature',
    'mechanism-of-action': 'Mechanism of Action',
    'drugs-pharmacological-agents': 'Drugs / Pharmacological Agents',
    'pharmacokinetics-adme': 'Pharmacokinetics (ADME)',
    pharmacodynamics: 'Pharmacodynamics',
    'therapeutic-indications': 'Therapeutic Indications',
    'contraindications-cautions': 'Contraindications and Cautions',
    'adverse-drug-reactions': 'Adverse Drug Reactions',
    'drug-interactions': 'Drug Interactions',
    'therapeutic-monitoring': 'Therapeutic Monitoring',
    'special-populations': 'Special Populations',
    'overdose-toxicity': 'Overdose and Toxicity Management',
    'quick-summary': 'Quick Summary',
    'self-test-mcq': 'Self-test: 10 MCQs with Answer and Explanation',
  },
  ar: {
    definition: 'التعريف',
    'at-a-glance': 'لمحة سريعة / إنفوجرافيك بصري',
    'life-cycle-physiology': 'دورة الحياة أو الفسيولوجيا',
    'etiology-causes': 'الأسباب والمسببات',
    'classification-nomenclature': 'التقسيمات والمسميات',
    'mechanism-of-action': 'ميكانيكية العمل',
    'drugs-pharmacological-agents': 'الأدوية / العوامل الدوائية',
    'pharmacokinetics-adme': 'الحركية الدوائية (ADME)',
    pharmacodynamics: 'الديناميكية الدوائية',
    'therapeutic-indications': 'الدواعي العلاجية',
    'contraindications-cautions': 'المحاذير وموانع الاستعمال',
    'adverse-drug-reactions': 'الأعراض الجانبية',
    'drug-interactions': 'التفاعلات الدوائية',
    'therapeutic-monitoring': 'المتابعة العلاجية',
    'special-populations': 'الفئات الخاصة',
    'overdose-toxicity': 'التسمم وإدارته',
    'quick-summary': 'الخلاصة السريعة',
    'self-test-mcq': 'اختبار ذاتي: 10 أسئلة MCQ مع الإجابة والشرح',
  },
  fr: {
    definition: 'Définition',
    'at-a-glance': 'Aperçu visuel / Infographie',
    'life-cycle-physiology': 'Cycle de vie ou physiologie',
    'etiology-causes': 'Étiologie et causes',
    'classification-nomenclature': 'Classification et nomenclature',
    'mechanism-of-action': "Mécanisme d'action",
    'drugs-pharmacological-agents': 'Médicaments / Agents pharmacologiques',
    'pharmacokinetics-adme': 'Pharmacocinétique (ADME)',
    pharmacodynamics: 'Pharmacodynamique',
    'therapeutic-indications': 'Indications thérapeutiques',
    'contraindications-cautions': 'Contre-indications et précautions',
    'adverse-drug-reactions': 'Effets indésirables',
    'drug-interactions': 'Interactions médicamenteuses',
    'therapeutic-monitoring': 'Suivi thérapeutique',
    'special-populations': 'Populations particulières',
    'overdose-toxicity': 'Surdosage et prise en charge de la toxicité',
    'quick-summary': 'Résumé clinique rapide',
    'self-test-mcq': 'Auto-évaluation : 10 QCM avec réponse et explication',
  },
}

const ALIASES: Record<CanonicalSectionId, string[]> = {
  definition: ['definition', 'overview', 'introduction', 'التعريف', 'نظرة عامة', 'المقدمة', 'définition', 'aperçu'],
  'at-a-glance': ['at a glance', 'infographic', 'visual overview', 'لمحة', 'إنفوجرافيك', 'نظرة سريعة', 'aperçu visuel', 'infographie'],
  'life-cycle-physiology': ['life cycle', 'physiology', 'pathogen', 'vector life cycle', 'دورة الحياة', 'الفسيولوجيا', 'العامل الناقل', 'cycle de vie', 'physiologie'],
  'etiology-causes': ['etiology', 'causes', 'risk factors', 'pathogenesis', 'الأسباب', 'المسببات', 'عوامل الخطر', 'étiologie', 'causes'],
  'classification-nomenclature': ['classification', 'nomenclature', 'categories', 'types', 'التقسيمات', 'التصنيف', 'التسمية', 'classification', 'nomenclature'],
  'mechanism-of-action': ['mechanism of action', 'mechanism', 'mode of action', 'آلية العمل', 'ميكانيكية العمل', "mécanisme d'action"],
  'drugs-pharmacological-agents': ['drugs', 'pharmacological agents', 'medications', 'agents', 'الأدوية', 'العوامل الدوائية', 'médicaments'],
  'pharmacokinetics-adme': ['pharmacokinetics', 'adme', 'absorption', 'distribution', 'metabolism', 'excretion', 'الحركية الدوائية', 'الامتصاص', 'التوزع', 'الإطراح', 'pharmacocinétique'],
  pharmacodynamics: ['pharmacodynamics', 'therapeutic effects', 'الديناميكية الدوائية', 'التأثيرات', 'pharmacodynamique'],
  'therapeutic-indications': ['indications', 'therapeutic uses', 'uses', 'clinical uses', 'الدواعي', 'دواعي الاستعمال', 'الاستخدامات', 'indications'],
  'contraindications-cautions': ['contraindications', 'cautions', 'precautions', 'warnings', 'موانع الاستعمال', 'المحاذير', 'الاحتياطات', 'contre-indications', 'précautions'],
  'adverse-drug-reactions': ['adverse reactions', 'side effects', 'adr', 'toxicity', 'الأعراض الجانبية', 'التأثيرات الضارة', 'effets indésirables'],
  'drug-interactions': ['interactions', 'drug interactions', 'التفاعلات', 'التداخلات الدوائية', 'interactions médicamenteuses'],
  'therapeutic-monitoring': ['monitoring', 'follow up', 'follow-up', 'therapeutic drug monitoring', 'المتابعة', 'المتابعة العلاجية', 'suivi thérapeutique'],
  'special-populations': ['special populations', 'pregnancy', 'lactation', 'elderly', 'renal', 'hepatic', 'الفئات الخاصة', 'الحمل', 'الإرضاع', 'كبار السن', 'populations particulières'],
  'overdose-toxicity': ['overdose', 'toxicity management', ' poisoning', 'الجرعة الزائدة', 'التسمم', 'surdosage'],
  'quick-summary': ['quick summary', 'summary', 'key points', 'الخلاصة', 'الملخص', 'النقاط الرئيسية', 'résumé'],
  'self-test-mcq': ['self-test', 'mcq', 'self test', 'questions', 'اختبار ذاتي', 'أسئلة', 'qcm', 'auto-évaluation'],
}

const FALLBACK_LEADS: Record<string, Record<CanonicalSectionId, string>> = {
  en: {
    definition: 'Definition and clinical scope of the topic.',
    'at-a-glance': 'The essential facts of the topic at a glance.',
    'life-cycle-physiology': 'The underlying life cycle or physiological pathway.',
    'etiology-causes': 'Etiology, causes and predisposing factors.',
    'classification-nomenclature': 'Classification and accepted nomenclature.',
    'mechanism-of-action': 'How the process or drug produces its effect.',
    'drugs-pharmacological-agents': 'Pharmacological agents relevant to the topic.',
    'pharmacokinetics-adme': 'Absorption, distribution, metabolism and excretion.',
    pharmacodynamics: 'Pharmacodynamic effects and dose-response relations.',
    'therapeutic-indications': 'Therapeutic indications and clinical uses.',
    'contraindications-cautions': 'Contraindications and cautions before use.',
    'adverse-drug-reactions': 'Adverse drug reactions and their frequency.',
    'drug-interactions': 'Clinically significant drug interactions.',
    'therapeutic-monitoring': 'What to measure, when, and the target range.',
    'special-populations': 'Use in pregnancy, lactation, older adults, and renal or hepatic impairment.',
    'overdose-toxicity': 'Recognition and management of overdose and toxicity.',
    'quick-summary': 'Key points, red flags and the clinical takeaway.',
    'self-test-mcq': 'Ten self-test questions with answers and explanations.',
  },
  ar: {
    definition: 'التعريف بالنطاق السريري للموضوع.',
    'at-a-glance': 'أهم الحقائق حول الموضوع في لمحة سريعة.',
    'life-cycle-physiology': 'دورة الحياة أو المسار الفسيولوجي الأساسي.',
    'etiology-causes': 'الأسباب والمسببات وعوامل الاستعداد.',
    'classification-nomenclature': 'التقسيمات والمسميات المعتمدة.',
    'mechanism-of-action': 'الآلية التي ينتج بها العامل تأثيره.',
    'drugs-pharmacological-agents': 'العوامل الدوائية المرتبطة بالموضوع.',
    'pharmacokinetics-adme': 'الامتصاص والتوزع والاستقلاب والإطراح.',
    pharmacodynamics: 'التأثيرات الديناميكية الدوائية وعلاقة الجرعة بالتأثير.',
    'therapeutic-indications': 'الدواعي العلاجية والاستخدامات السريرية.',
    'contraindications-cautions': 'موانع الاستعمال والمحاذير قبل الاستخدام.',
    'adverse-drug-reactions': 'الأعراض الجانبية وتواترها.',
    'drug-interactions': 'التفاعلات الدوائية ذات الأهمية السريرية.',
    'therapeutic-monitoring': 'ما يُقاس، ومتى، والنطاق المستهدف.',
    'special-populations': 'الاستخدام في الحمل والإرضاع وكبار السن والقصور الكلوي والكبدي.',
    'overdose-toxicity': 'التعرف على الجرعة الزائدة والتسمم وإدارتهما.',
    'quick-summary': 'النقاط الرئيسية والإشارات الحمراء والخلاصة السريرية.',
    'self-test-mcq': 'عشرة أسئلة اختبار ذاتي مع الإجابة والشرح.',
  },
  fr: {
    definition: 'Définition et portée clinique du sujet.',
    'at-a-glance': 'Les faits essentiels du sujet en un coup d’œil.',
    'life-cycle-physiology': 'Le cycle de vie ou la voie physiologique sous-jacente.',
    'etiology-causes': 'Étiologie, causes et facteurs prédisposants.',
    'classification-nomenclature': 'Classification et nomenclature acceptée.',
    'mechanism-of-action': 'Mécanisme par lequel l’agent produit son effet.',
    'drugs-pharmacological-agents': 'Agents pharmacologiques concernés.',
    'pharmacokinetics-adme': 'Absorption, distribution, métabolisme et excrétion.',
    pharmacodynamics: 'Effets pharmacodynamiques et relation dose-effet.',
    'therapeutic-indications': 'Indications thérapeutiques et usages cliniques.',
    'contraindications-cautions': 'Contre-indications et précautions avant emploi.',
    'adverse-drug-reactions': 'Effets indésirables et leur fréquence.',
    'drug-interactions': 'Interactions médicamenteuses cliniquement significatives.',
    'therapeutic-monitoring': 'Ce qui est mesuré, quand, et la cible.',
    'special-populations': 'Grossesse, allaitement, personnes âgées, insuffisance rénale ou hépatique.',
    'overdose-toxicity': 'Reconnaissance et prise en charge du surdosage.',
    'quick-summary': 'Points clés, signaux d’alerte et à retenir cliniquement.',
    'self-test-mcq': 'Dix questions d’auto-évaluation avec réponse et explication.',
  },
}

/** English evidence-routing vocabulary; analysis stays in English even for Arabic/French output. */
export const SECTION_EVIDENCE_TERMS: Record<CanonicalSectionId, string[]> = {
  definition: ['defined', 'definition', 'is a', 'refers to', 'scope', 'overview'],
  'at-a-glance': ['summary', 'key', 'clinical', 'features', 'typical', 'common'],
  'life-cycle-physiology': ['life cycle', 'vector', 'parasite', 'physiology', 'stage', 'transmission', 'pathway'],
  'etiology-causes': ['cause', 'caused', 'etiology', 'risk', 'predispos', 'associated'],
  'classification-nomenclature': ['classified', 'classification', 'type', 'subtype', 'named', 'category'],
  'mechanism-of-action': ['mechanism', 'binds', 'inhibit', 'activate', 'receptor', 'action'],
  'drugs-pharmacological-agents': ['drug', 'agent', 'dose', 'mg', 'therapy', 'medication'],
  'pharmacokinetics-adme': ['absorption', 'distribution', 'metabolism', 'excretion', 'half-life', 'clearance', 'bioavailability'],
  pharmacodynamics: ['effect', 'response', 'potency', 'efficacy', 'curves', 'therapeutic effect'],
  'therapeutic-indications': ['indicated', 'indication', 'treat', 'treatment', 'used for', 'approved'],
  'contraindications-cautions': ['contraindicat', 'avoid', 'caution', 'precaution', 'not use', 'warning'],
  'adverse-drug-reactions': ['adverse', 'side effect', 'reaction', 'nausea', 'toxicity', 'incidence'],
  'drug-interactions': ['interaction', 'interact', 'combination', 'potentiate', 'antagon', 'concomitant'],
  'therapeutic-monitoring': ['monitor', 'measure', 'level', 'target', 'interval', 'frequency', 'range'],
  'special-populations': ['pregnan', 'lactam', 'breastfeed', 'elderly', 'renal', 'hepatic', 'child', 'impair'],
  'overdose-toxicity': ['overdose', 'toxicity', 'poison', 'antidote', 'management', 'emergency'],
  'quick-summary': ['key point', 'summary', 'clinical', 'red flag', 'takeaway', 'important'],
  'self-test-mcq': ['study', 'evidence', 'clinical', 'mechanism', 'treatment', 'effect'],
}

export function canonicalSectionLead(language: string, id: CanonicalSectionId): string {
  return (FALLBACK_LEADS[language] ?? FALLBACK_LEADS.en)[id]
}

export function sectionTitle(language: string, id: CanonicalSectionId): string {
  return (TITLES[language] ?? TITLES.en)[id]
}

export function canonicalSectionTitles(language: string): string[] {
  return CANONICAL_SECTION_ORDER.map((id) => sectionTitle(language, id))
}

function headingScore(heading: string, id: CanonicalSectionId) {
  const value = normalize(heading)
  if (!value) return 0
  const names = [sectionTitle('en', id), sectionTitle('ar', id), sectionTitle('fr', id), ...ALIASES[id]]
    .map(normalize)
    .filter(Boolean)
  if (names.some((name) => name === value)) return 100
  if (names.some((name) => name.includes(value) || value.includes(name))) return 60
  const words = new Set(value.split(' ').filter((word) => word.length > 2))
  let best = 0
  for (const name of names) {
    const other = new Set(name.split(' ').filter((word) => word.length > 2))
    const shared = [...words].filter((word) => other.has(word)).length
    best = Math.max(best, (shared / Math.max(1, Math.min(words.size, other.size))) * 40)
  }
  return best
}

function evidenceSentences(text: string) {
  const seen = new Set<string>()
  return cleanScientificText(text)
    .split(/(?<=[.!?؟。])\s+/u)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 40)
    .filter((sentence) => {
      const key = normalize(sentence).slice(0, 180)
      if (!key || seen.has(key)) return false
      seen.add(key)
      return true
    })
}

export type CanonicalizableSection = {
  heading: string
  body: string
  sources: { reference: 1 | 2; page: number }[]
  figureIds: string[]
}

/**
 * Maps any model output onto the exact 18 canonical sections in order.
 * Content is matched by meaning; unmatched content fills the remaining slots
 * and empty slots receive evidence-based, language-specific text.
 */
export function canonicalizeSections<T extends CanonicalizableSection>(sections: T[], language: string, evidenceText = ''): T[] {
  const source = (Array.isArray(sections) ? sections : []).filter((section) => section && typeof section.heading === 'string')
  const taken = new Set<number>()
  const assigned: (T | undefined)[] = new Array<T | undefined>(SECTION_COUNT)

  CANONICAL_SECTION_ORDER.forEach((id, index) => {
    let bestIndex = -1
    let bestScore = 0
    source.forEach((section, position) => {
      if (taken.has(position)) return
      const score = headingScore(section.heading, id)
      if (score > bestScore) {
        bestScore = score
        bestIndex = position
      }
    })
    if (bestIndex >= 0 && bestScore >= 12) {
      assigned[index] = source[bestIndex]
      taken.add(bestIndex)
    }
  })

  const leftovers = source.map((section, position) => ({ section, position })).filter((entry) => !taken.has(entry.position))
  for (let index = 0; index < SECTION_COUNT; index++) {
    if (!assigned[index] && leftovers.length) assigned[index] = leftovers.shift()!.section
  }

  const usedBodies = new Set(source.map((section) => normalize(section.body ?? '').slice(0, 180)).filter(Boolean))
  const pool = evidenceSentences(evidenceText).filter((sentence) => !usedBodies.has(normalize(sentence).slice(0, 180)))
  const base = source[0] ?? ({ heading: '', body: '', sources: [], figureIds: [] } as unknown as T)
  const leads = FALLBACK_LEADS[language] ?? FALLBACK_LEADS.en
  let cursor = 0

  return CANONICAL_SECTION_ORDER.map((id, index) => {
    const matched = assigned[index]
    let body = matched ? cleanScientificText(matched.body ?? '') : ''
    const bodyKey = normalize(body).slice(0, 180)
    if (!body || usedBodies.has(bodyKey)) {
      const supporting: string[] = []
      while (supporting.length < 3 && cursor < pool.length) {
        const sentence = pool[cursor++]
        if (sentence) supporting.push(sentence)
      }
      body = [leads[id], ...supporting].filter(Boolean).join(' ')
    }
    usedBodies.add(normalize(body).slice(0, 180))
    return {
      ...(matched ?? base),
      heading: sectionTitle(language, id),
      body,
      sources: matched ? matched.sources : [],
      figureIds: matched ? [...new Set(matched.figureIds)] : [],
    } as T
  })
}

export function isAtAGlanceSection(index: number, heading: string, language: string) {
  if (index === 1) return true
  const h = heading.toLowerCase()
  return h.includes('at a glance') || h.includes('infographic') || heading.includes('لمحة') || heading.includes('إنفوجرافيك') || h.includes('aperçu visuel')
}

export function isLifeCyclePhysiologySection(index: number, heading: string) {
  if (index === 2) return true
  const h = heading.toLowerCase()
  return h.includes('life cycle') || h.includes('physiology') || heading.includes('دورة الحياة') || heading.includes('الفسيولوجيا') || h.includes('cycle de vie') || h.includes('physiologie')
}

export function isQuickSummarySection(index: number, heading: string) {
  if (index === 16) return true
  const h = heading.toLowerCase()
  return h.includes('quick summary') || heading.includes('خلاصة') || h.includes('résumé clinique')
}

export function isSelfTestSection(index: number, heading: string) {
  if (index === 17) return true
  const h = heading.toLowerCase()
  return h.includes('self-test') || h.includes('mcq') || heading.includes('اختبار ذاتي') || h.includes('auto-évaluation') || h.includes('qcm')
}

