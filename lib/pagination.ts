import { CANONICAL_SECTION_ORDER } from './section-structure'
import { clampPageCount, LANGUAGES, type DocSection, type Figure, type GeneratedDocument, type Language, type ProductType } from './types'

export type McqItem = { question: string; options: string[]; answer: string; explanation: string }

export type Piece =
  | { kind: 'cover' }
  | { kind: 'lead'; text: string }
  | { kind: 'infographic' }
  | { kind: 'section'; heading: string; step?: number; first?: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'table'; label: string; rows: [string, string][] }
  | { kind: 'quote'; text: string; page?: number }
  | { kind: 'diagram'; heading: string; items: string[]; variant: number }
  | { kind: 'figure'; figure: Figure; caption: string; alt: string }
  | { kind: 'warning'; title: string; items: string[] }
  | { kind: 'summary'; points: string[]; flags: string[]; clinical: string }
  | { kind: 'monitoring'; rows: [string, string, string][] }
  | { kind: 'mcq'; items: McqItem[] }
  | { kind: 'points'; title: string; items: string[] }
  | { kind: 'references' }

const KEY_POINTS: Record<Language, string> = { en: 'Key points', ar: 'النقاط الرئيسية', fr: 'Points clés' }

const SECTION_LABELS: Record<Language, { glance: string; drugs: string; danger: string; interactions: string; monitoring: string; measured: string; timing: string; target: string; flags: string; clinical: string; mcq: string; options: string[]; fallbackAnswer: string }> = {
  en: { glance: 'Snapshot', drugs: 'Agent', danger: 'Do not use / caution', interactions: 'Interaction', monitoring: 'Therapeutic monitoring', measured: 'What to measure', timing: 'When', target: 'Target / threshold', flags: 'Red flags', clinical: 'Clinical takeaway', mcq: 'Self-test answers', options: ['A)', 'B)', 'C)', 'D)'], fallbackAnswer: 'A' },
  ar: { glance: 'لمحة', drugs: 'العامل', danger: 'موانع الاستعمال / تحذير', interactions: 'التفاعل', monitoring: 'المتابعة العلاجية', measured: 'ما يُقاس', timing: 'متى', target: 'الهدف / الحد', flags: 'الإشارات الحمراء', clinical: 'الخلاصة السريرية', mcq: 'إجابات الاختبار', options: ['أ)', 'ب)', 'ج)', 'د)'], fallbackAnswer: 'أ' },
  fr: { glance: 'Aperçu', drugs: 'Agent', danger: 'Contre-indication / prudence', interactions: 'Interaction', monitoring: 'Suivi thérapeutique', measured: 'À mesurer', timing: 'Quand', target: 'Cible / seuil', flags: 'Signaux d’alerte', clinical: 'À retenir', mcq: 'Réponses au QCM', options: ['A)', 'B)', 'C)', 'D)'], fallbackAnswer: 'A' },
}

const sectionLabels = (language: Language) => SECTION_LABELS[language] ?? SECTION_LABELS.en

/** Fill 92–96% of each A4 text area; the 26 mm bottom padding keeps the 20 mm footer clear. */
const FOOTER_CLEARANCE_FACTOR = 0.94

const splitSentences = (value: string) =>
  value
    .split(/(?<=[.!?؟。])\s+/u)
    .map((s) => s.trim())
    .filter(Boolean)

const shorten = (value: string, max: number) => {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean
}

const MONITOR_PATTERN = /\b(daily|weekly|monthly|every|hourly|baseline|before|after|continuous|once|twice|periodic|routine|hours?|days?)\b/i
const TARGET_PATTERN = /\b(range|target|threshold|level|normal|therapeutic|trough|peak|\d+\s*(mg|ng|µg|mmol|ml|iu))\b/i
const DANGER_PATTERN = /\b(contraindicat\w*|avoid|warning|danger|emergency|overdose|toxic\w*|fatal|severe)\b|خطر|تحذير|تجنب|تسمم/i

function monitoringRows(sentences: string[], _language: Language): [string, string, string][] {
  return sentences.slice(0, 6).map((sentence) => {
    const parts = sentence.split(/\s*[;|]\s*/).map((part) => part.trim()).filter(Boolean)
    const timing = parts.find((part) => MONITOR_PATTERN.test(part)) ?? '—'
    const target = parts.find((part) => TARGET_PATTERN.test(part)) ?? '—'
    return [shorten(parts[0] ?? sentence, 70), shorten(timing, 44), shorten(target, 44)] as [string, string, string]
  })
}

function parseMcqs(body: string, language: Language): McqItem[] {
  const l = sectionLabels(language)
  const lines = body.split(/\n+/).map((line) => line.trim()).filter(Boolean)
  const starts = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => /^(?:q|س|question|سؤال)\s*\d+\b|^\d+[.،:)]\s*/i.test(line))
  if (starts.length >= 2) {
    return starts.slice(0, 10).map((start, index) => {
      const block = lines.slice(start.index, starts[index + 1]?.index ?? lines.length).join(' ')
      const answerMatch = /(?:(?:answer|réponse|الإجابة)\s*[:：]\s*)([A-D]|[أبجد])(?=\s|$|[.,،:])/i.exec(block)
      const explanationMatch = /(?:explanation|explication|الشرح)\s*[:：]\s*([\s\S]+)/i.exec(block)
      const options: string[] = []
      const optionPattern = /([A-D]|[أبجد])\)\s*([^\n()]{3,180})/g
      let match: RegExpExecArray | null
      while ((match = optionPattern.exec(block))) options.push(`${match[1]}) ${match[2].trim()}`)
      const question = shorten(start.line.replace(/^(?:q|س|question|سؤال)\s*\d+\s*[.،:)]?\s*|^\d+\s*[.،:)]\s*/i, ''), 180)
      return {
        question: question || `${l.mcq} ${index + 1}`,
        options: options.slice(0, 4),
        answer: answerMatch?.[1] ?? l.fallbackAnswer,
        explanation: explanationMatch?.[1] ? shorten(explanationMatch[1], 240) : '',
      }
    })
  }
  const pool = splitSentences(body)
  return Array.from({ length: 10 }, (_, index) => {
    const correct = shorten(pool[index % Math.max(1, pool.length)] ?? l.mcq, 140)
    return {
      question: correct,
      options: l.options.map((prefix, offset) => `${prefix} ${shorten(pool[(index + offset) % Math.max(1, pool.length)] ?? l.mcq, 140)}`),
      answer: l.fallbackAnswer,
      explanation: shorten(pool[(index + 1) % Math.max(1, pool.length)] ?? '', 200),
    }
  })
}

export function pieceWeight(piece: Piece): number {
  switch (piece.kind) {
    case 'cover':
      return 1000
    case 'infographic':
      return 1400
    case 'lead':
      return 240 + piece.text.length * 1.25
    case 'section':
      return 190 + piece.heading.length * 1.7 + (piece.first?.length ?? 0) * 1.25
    case 'paragraph':
      return 30 + piece.text.length * 1.25
    case 'table':
      return 300 + piece.rows.reduce((sum, row) => sum + row[1].length * 1.05, 0)
    case 'quote':
      return 230 + piece.text.length * 1.2
    case 'diagram':
      return 920 + piece.items.length * 70
    case 'figure': {
      const aspect = Math.max(0.45, piece.figure.height / Math.max(1, piece.figure.width))
      return 760 + Math.round(420 * Math.min(1.6, aspect))
    }
    case 'warning':
      return 260 + piece.items.reduce((sum, item) => sum + 42 + item.length * 1.15, 0)
    case 'summary':
      return 300 + piece.points.reduce((sum, item) => sum + 42 + item.length * 1.2, 0) + piece.flags.reduce((sum, item) => sum + 42 + item.length * 1.2, 0)
    case 'monitoring':
      return 290 + piece.rows.reduce((sum, row) => sum + 62 + row.join('').length * 1.05, 0)
    case 'mcq':
      return 320 + piece.items.reduce((sum, item) => sum + 80 + item.options.join('').length * 0.95 + item.explanation.length * 1.05, 0)
    case 'points':
      return 210 + piece.items.reduce((sum, item) => sum + 56 + item.length * 1.35, 0)
    case 'references':
      return 620
  }
}

export function buildPieces(doc: GeneratedDocument, figures: Figure[], productType: ProductType, language: Language): Piece[] {
  const pieces: Piece[] = [{ kind: 'cover' }, { kind: 'infographic' }]
  const l = sectionLabels(language)
  const globalFigures = new Set<string>()

  doc.sections.forEach((section: DocSection, index) => {
    const id = CANONICAL_SECTION_ORDER[index] ?? 'definition'
    const sentences = splitSentences(section.body)
    const proseCount = Math.max(1, Math.ceil(sentences.length * 0.55))
    const prose = sentences.slice(0, proseCount)
    const detail = sentences.slice(proseCount)
    const content: Piece[] = []

    pieces.push({
      kind: 'section',
      heading: section.heading,
      step: productType === 'manual' ? index + 1 : undefined,
    })

    const sectionFigures: Piece[] = []
    for (const figureId of section.figureIds) {
      if (globalFigures.has(figureId)) continue
      const figure = figures.find((f) => f.id === figureId)
      if (!figure) continue
      globalFigures.add(figureId)
      const caption = doc.figureCaptions.find((c) => c.id === figureId)
      sectionFigures.push({
        kind: 'figure',
        figure,
        caption: caption?.caption ?? '',
        alt: caption?.alt ?? caption?.caption ?? figure.id,
      })
    }

    if (id === 'quick-summary') {
      const flags = (doc.sections[10]?.body ? splitSentences(doc.sections[10].body) : []).filter((sentence) => DANGER_PATTERN.test(sentence)).slice(0, 4)
      content.push({
        kind: 'summary',
        points: doc.takeaways.slice(0, 8),
        flags: flags.length ? flags : detail.slice(0, 3),
        clinical: doc.takeaways[0] ?? prose[0] ?? '',
      })
    } else if (id === 'self-test-mcq') {
      content.push({ kind: 'mcq', items: parseMcqs(section.body, language) })
    } else {
      for (let i = 0; i < prose.length; i += 3) content.push({ kind: 'paragraph', text: prose.slice(i, i + 3).join(' ') })

      const source = detail.length ? detail : prose
      const special: Piece[] = []
      if (id === 'at-a-glance') {
        special.push({ kind: 'table', label: l.glance, rows: source.slice(0, 8).map((sentence) => [shorten(sentence, 44), sentence]) })
      } else if (id === 'life-cycle-physiology') {
        special.push({ kind: 'diagram', heading: section.heading, items: source.slice(0, 4).map((sentence) => shorten(sentence, 36)), variant: 0 })
      } else if (id === 'drugs-pharmacological-agents') {
        special.push({ kind: 'table', label: l.drugs, rows: source.slice(0, 8).map((sentence) => [shorten(sentence, 44), sentence]) })
      } else if (id === 'contraindications-cautions') {
        special.push({ kind: 'warning', title: l.danger, items: source.slice(0, 6) })
      } else if (id === 'drug-interactions') {
        special.push({ kind: 'table', label: l.interactions, rows: source.slice(0, 5).map((sentence) => [shorten(sentence, 44), sentence]) })
        if (source.length > 5) special.push({ kind: 'warning', title: l.danger, items: source.slice(5, 9) })
      } else if (id === 'therapeutic-monitoring') {
        special.push({ kind: 'monitoring', rows: monitoringRows(source, language) })
      }

      if (special.length) {
        content.push(...special)
        if (detail.length >= 6) {
          content.push({ kind: 'points', title: KEY_POINTS[language] ?? KEY_POINTS.en, items: detail.slice(0, 8).map((sentence) => shorten(sentence, 130)) })
        }
      } else {
        const tableRows = detail.splice(0, 4)
        if (tableRows.length) {
          content.push({ kind: 'table', label: shorten(section.heading, 42), rows: tableRows.map((sentence) => [shorten(sentence, 44), sentence]) })
        }
        const quote = detail.shift()
        if (quote) content.push({ kind: 'quote', text: quote, page: section.sources[0]?.page })
        const diagramItems = detail.splice(0, 4)
        content.push({
          kind: 'diagram',
          heading: section.heading,
          items: (diagramItems.length ? diagramItems : prose.slice(0, 4)).map((sentence) => shorten(sentence, 36)),
          variant: index % 3,
        })
        if (detail.length >= 2) {
          content.push({ kind: 'points', title: KEY_POINTS[language] ?? KEY_POINTS.en, items: detail.map((sentence) => shorten(sentence, 130)).slice(0, 8) })
        }
      }
    }

    if (sectionFigures.length) content.splice(Math.min(1, content.length), 0, ...sectionFigures)
    pieces.push(...content)
  })

  const hasQuickSummary = doc.sections.some((section, index) => (CANONICAL_SECTION_ORDER[index] ?? '') === 'quick-summary')
  if (!hasQuickSummary && doc.takeaways.length) {
    pieces.push({ kind: 'points', title: KEY_POINTS[language] ?? KEY_POINTS.en, items: doc.takeaways.slice(0, 8) })
  }
  pieces.push({ kind: 'references' })
  return pieces
}

const splittable = (piece: Piece): piece is { kind: 'lead' | 'paragraph'; text: string } =>
  piece.kind === 'lead' || piece.kind === 'paragraph'

function splitText(text: string): [string, string] | null {
  const sentences = splitSentences(text)
  if (sentences.length >= 2) {
    const half = Math.ceil(sentences.length / 2)
    const a = sentences.slice(0, half).join(' ')
    const b = sentences.slice(half).join(' ')
    if (a.length >= 24 && b.length >= 24) return [a, b]
  }
  const words = text.split(/\s+/).filter(Boolean)
  if (words.length < 8) return null
  const half = Math.ceil(words.length / 2)
  return [words.slice(0, half).join(' '), words.slice(half).join(' ')]
}

function expandPieces(pieces: Piece[], count: number): Piece[] {
  const expanded = [...pieces]
  let guard = Math.max(80, count * 12)
  while (guard-- > 0) {
    const needMore = expanded.length < count
    let index = -1
    if (needMore) {
      index = expanded.findIndex((piece) => splittable(piece) && piece.text.length > 55)
    } else {
      let best = -1
      let bestLen = 900
      for (let i = 0; i < expanded.length; i++) {
        const piece = expanded[i]
        if (splittable(piece) && piece.text.length > bestLen) {
          best = i
          bestLen = piece.text.length
        }
      }
      index = best
    }
    if (index < 0) break
    const piece = expanded[index] as { kind: 'lead' | 'paragraph'; text: string }
    const parts = splitText(piece.text)
    if (!parts) break
    expanded.splice(index, 1, { kind: piece.kind, text: parts[0] }, { kind: 'paragraph', text: parts[1] })
  }
  return expanded
}

const FLOW_FIXED = new Set<Piece['kind']>(['cover', 'infographic', 'references'])
const flowMovable = (piece: Piece) => !FLOW_FIXED.has(piece.kind)

/** Keep the reading order while evening out the last few pieces between neighbours. */
function balanceFlow(pages: Piece[][], weights: number[]) {
  for (let pass = 0; pass < 4; pass++) {
    let changed = false
    for (let i = 0; i < pages.length - 1; i++) {
      const first = pages[i]
      const second = pages[i + 1]
      if (weights[i] > weights[i + 1] * 1.12) {
        let at = -1
        for (let j = first.length - 1; j >= 0; j--) if (flowMovable(first[j])) { at = j; break }
        if (at < 0) continue
        const [piece] = first.splice(at, 1)
        second.unshift(piece)
        const w = pieceWeight(piece)
        weights[i] -= w
        weights[i + 1] += w
        changed = true
      } else if (weights[i + 1] > weights[i] * 1.12) {
        const at = second.findIndex(flowMovable)
        if (at < 0) continue
        const [piece] = second.splice(at, 1)
        first.push(piece)
        const w = pieceWeight(piece)
        weights[i] += w
        weights[i + 1] -= w
        changed = true
      }
    }
    if (!changed) break
  }
}

export function paginate(pieces: Piece[], pageCount: number): { pages: Piece[][]; weights: number[]; average: number } {
  const count = clampPageCount(pageCount)
  const cover = pieces.find((piece) => piece.kind === 'cover') ?? null
  const infographic = pieces.find((piece) => piece.kind === 'infographic') ?? null
  const references = pieces.find((piece) => piece.kind === 'references') ?? null
  const keepGlance = count >= 2 && Boolean(infographic)
  const body = pieces.filter((piece) => piece !== cover && piece !== infographic && piece !== references && piece.kind !== 'lead')

  if (count === 1) {
    const only: Piece[] = [
      ...(cover ? [cover] : []),
      ...(infographic ? [infographic] : []),
      ...body,
      ...(references ? [references] : []),
    ]
    return { pages: [only], weights: [only.reduce((sum, piece) => sum + pieceWeight(piece), 0)], average: 0 }
  }

  const ordered: Piece[] = [
    ...(cover ? [cover] : []),
    ...(keepGlance && infographic ? [infographic] : []),
    ...body,
    ...(!keepGlance && infographic ? [infographic] : []),
    ...(references ? [references] : []),
  ]
  const expanded = expandPieces(ordered, count * 2)
  const costs = expanded.map(pieceWeight)
  const total = costs.reduce((sum, weight) => sum + weight, 0)
  const target = Math.max(total / count, 4350) * 0.96

  const pages: Piece[][] = Array.from({ length: count }, () => [])
  const weights = new Array<number>(count).fill(0)
  let pageIndex = 0
  let used = 0
  for (let i = 0; i < expanded.length; i++) {
    const remainingPieces = expanded.length - i
    const remainingPages = count - pageIndex
    if (pageIndex < count - 1 && pages[pageIndex].length > 0 && remainingPieces > remainingPages && used >= target) {
      pageIndex++
      used = 0
    }
    pages[pageIndex].push(expanded[i])
    weights[pageIndex] += costs[i]
    used += costs[i]
  }

  const last = pages[count - 1]
  for (let i = 0; i < count - 1; i++) {
    const at = pages[i].findIndex((piece) => piece.kind === 'references')
    if (at >= 0) {
      const [piece] = pages[i].splice(at, 1)
      last.unshift(piece)
      weights[i] -= pieceWeight(piece)
      weights[count - 1] += pieceWeight(piece)
    }
  }

  for (let i = 0; i < count; i++) {
    if (pages[i].length > 0) continue
    let donor = 0
    for (let j = 1; j < count; j++) if (pages[j].length > pages[donor].length) donor = j
    if (weights[donor] <= 3200) break
    let moved: Piece | undefined
    if (pages[donor].length > 1) {
      const at = pages[donor].findLastIndex(flowMovable)
      if (at >= 0) moved = pages[donor].splice(at, 1)[0]
    }
    if (!moved) break
    pages[i].push(moved)
    const w = pieceWeight(moved)
    weights[donor] -= w
    weights[i] += w
  }

  balanceFlow(pages, weights)
  return { pages, weights, average: total / count }
}

export const pageLabel = (language: Language) => LANGUAGES.find((l) => l.value === language)?.label ?? 'Publication'



