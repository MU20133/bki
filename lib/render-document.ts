
import {
  clampPageCount,
  DEFAULT_THEME,
  isHexColor,
  LANGUAGES,
  PRODUCT_TYPES,
  type DesignSpec,
  type Figure,
  type GeneratedDocument,
  type Language,
  type LifeCycleData,
  type ProductType,
  type ThemeColors,
} from './types'
import { buildPieces, paginate, type Piece } from './pagination'
import { renderBarChartSvg, renderMindMapSvg } from './generated-visuals'
import { splitCardZones } from './page-layout'
import { stripReferenceCodes } from './reference-codes'
import { cleanReferenceLine, isHandbookCitation, PRIMARY_ACADEMIC_REFERENCE, sanitizeReferenceText } from './reference-sources'
import { cleanPageText, cleanScientificText, isFrontMatterLine, normalizeTypography } from './text'
import { BRAND_QR_DATA_URL, BRAND_QR_PATH } from './brand-qr'
import { LIFE_CYCLE_TITLE } from './local-fallback'
import { ONE_PAGE_BACKGROUND, ONE_PAGE_PALETTE, renderOnePageHtml } from './one-page-template'

export const isOnePageTarget = (pages: number) => pages === 1
export const backgroundForPages = (pages: number, fallback: string) => (isOnePageTarget(pages) ? ONE_PAGE_BACKGROUND : fallback)
export { ONE_PAGE_PALETTE }

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const text = (s: string) => esc(normalizeTypography(stripReferenceCodes(cleanScientificText(s))))
const label = (s: string) => esc(normalizeTypography(s))

const SERIF_HINT = /(times|georgia|garamond|minion|baskerville|caslon|serif|palatino|cambria|book|roman|merriweather|playfair|lora)/i
const ARABIC_FONT = '"Noto Naskh Arabic", "Noto Sans Arabic", "Segoe UI", Tahoma, Arial, sans-serif'

function fontStack(name: string) {
  if (!name.trim()) return 'Georgia, "Times New Roman", serif'
  const generic = SERIF_HINT.test(name) && !/sans/i.test(name) ? 'Georgia, "Times New Roman", serif' : '"Helvetica Neue", Arial, sans-serif'
  return `"${name.replace(/"/g, '')}", ${generic}`
}

const FOOTER_TOPIC_LABEL = 'TOPIC'
const FOOTER_OWNER = '@DRUG_EXPLORATION'
const FOOTER_PLATFORM = 'TELEGRAM'
const REFERENCES_LABEL = 'References'
const OVERVIEW_LABEL = 'Overview'
const CLINICAL_LABEL = 'Clinical takeaway'
const CONTENTS_LABEL = 'Contents'
const FROM_TEXT_LABEL = 'From the topic text'

const LABELS: Record<Language, {
  glance: string
  glanceKicker: string
  points: string
  overview: string
  clinical: string
  contents: string
  fromText: string
  warning: string
  flags: string
  mcq: string
  answer: string
  explanation: string
  measured: string
  timing: string
  target: string
}> = {
  en: { glance: 'At a glance', glanceKicker: 'The topic in eight frames', points: 'Key points', overview: OVERVIEW_LABEL, clinical: CLINICAL_LABEL, contents: CONTENTS_LABEL, fromText: FROM_TEXT_LABEL, warning: 'Do not use / caution', flags: 'Red flags', mcq: 'Self-test questions', answer: 'Answer:', explanation: 'Explanation:', measured: 'What to measure', timing: 'When', target: 'Target / threshold' },
  ar: { glance: 'نظرة سريعة', glanceKicker: 'الموضوع في ثماني بطاقات', points: 'النقاط الرئيسية', overview: 'نظرة عامة', clinical: 'خلاصة سريرية', contents: 'المحتويات', fromText: 'من نص الموضوع', warning: 'موانع الاستعمال / تحذير', flags: 'الإشارات الحمراء', mcq: 'أسئلة الاختبار الذاتي', answer: 'الإجابة:', explanation: 'الشرح:', measured: 'ما يُقاس', timing: 'متى', target: 'الهدف / الحد' },
  fr: { glance: 'En bref', glanceKicker: 'Le sujet en huit panneaux', points: 'Points clés', overview: 'Aperçu', clinical: 'À retenir', contents: 'Sommaire', fromText: 'D’après le texte du sujet', warning: 'Contre-indication / prudence', flags: 'Signaux d’alerte', mcq: 'Questions d’auto-évaluation', answer: 'Réponse :', explanation: 'Explication :', measured: 'À mesurer', timing: 'Quand', target: 'Cible / seuil' },
}

const labelsFor = (language: Language) => LABELS[language] ?? LABELS.en

const shorten = (value: string, max: number) => {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean
}

const firstSentence = (value: string) =>
  value
    .split(/(?<=[.!?؟。])\s+/u)
    .map((s) => s.trim())
    .find(Boolean) ?? ''

function diagramHtml(piece: Extract<Piece, { kind: 'diagram' }>, dir: 'ltr' | 'rtl') {
  const heading = stripReferenceCodes(cleanScientificText(piece.heading))
  const items = (piece.items.length ? piece.items : [heading])
    .map((item) => stripReferenceCodes(cleanScientificText(item)))
    .filter((item) => item && item !== heading)
  const visible = (items.length ? items : [heading]).slice(0, 4)
  const arrow = dir === 'rtl' ? '←' : '→'

  if (piece.variant === 0) {
    const nodes = visible
      .map(
        (item, i) =>
          `${i ? `<span class="loop-arrow" aria-hidden="true">${arrow}</span>` : ''}<article class="loop-node"><span class="loop-num">${String(i + 1).padStart(2, '0')}</span><span class="loop-icon" aria-hidden="true">${['◆', '◉', '▲', '●'][i % 4]}</span><div class="loop-copy">${label(item)}</div></article>`,
      )
      .join('')
    return `<div class="flow flow-loop" dir="${dir}" role="img" aria-label="${label(heading)}"><div class="loop-head"><span class="loop-kicker">Life cycle / pathway loop</span><span class="loop-title">${label(heading)}</span></div><div class="loop-track">${nodes}</div><div class="loop-return" aria-hidden="true"><span class="loop-return-arrow">↺</span><span class="loop-return-label">Continuous pathway</span></div></div>`
  }

  if (piece.variant === 1) {
    const tones = ['matrix-tone-primary', 'matrix-tone-accent', 'matrix-tone-secondary', 'matrix-tone-accent']
    const cards = visible
      .map(
        (item, i) =>
          `<article class="matrix-card ${tones[i % tones.length]}"><span class="matrix-icon" aria-hidden="true">${['◆', '●', '▲', '■'][i % 4]}</span><span class="matrix-label">${String.fromCharCode(65 + i)}</span><div class="matrix-copy">${label(item)}</div></article>`,
      )
      .join('')
    return `<div class="flow flow-matrix" dir="${dir}" role="img" aria-label="${label(heading)}"><div class="matrix-head"><span class="matrix-kicker">Split clinical matrix</span><span class="matrix-title">${label(heading)}</span><span class="matrix-legend"><span class="matrix-dot matrix-tone-primary"></span><span class="matrix-dot matrix-tone-accent"></span><span class="matrix-dot matrix-tone-secondary"></span></span></div><div class="matrix-grid">${cards}</div></div>`
  }

  const callouts = visible
    .map(
      (item, i) =>
        `<article class="callout"><span class="callout-tag">${String(i + 1).padStart(2, '0')}</span><div class="callout-copy">${label(item)}</div></article>`,
    )
    .join('')
  return `<div class="flow flow-callouts" dir="${dir}" role="img" aria-label="${label(heading)}"><div class="callout-head"><span class="callout-kicker">High-yield visual callouts</span><span class="callout-title">${label(heading)}</span></div><div class="callout-body"><span class="callout-rail" aria-hidden="true"></span><div class="callout-list">${callouts}</div></div></div>`
}

const LIFE_CYCLE_TONES: Record<string, string> = {
  Vector: 'lc-tone-primary',
  Reservoir: 'lc-tone-primary',
  Transmission: 'lc-tone-primary',
  'Intermediate host': 'lc-tone-accent',
  'Definitive host': 'lc-tone-accent',
  'Infective stage': 'lc-tone-secondary',
  'Diagnostic stage': 'lc-tone-secondary',
}

function lifeCycleHtml(lifeCycle: LifeCycleData, dir: 'ltr' | 'rtl') {
  const stages = lifeCycle.stages.slice(0, 6)
  if (stages.length < 2) return ''
  const arrow = dir === 'rtl' ? '←' : '→'
  const steps = stages
    .map((stage, i) => {
      const tone = LIFE_CYCLE_TONES[stage.role] ?? 'lc-tone-primary'
      return `${i ? `<span class="lc-arrow" aria-hidden="true">${arrow}</span>` : ''}<article class="lc-stage ${tone}"><span class="lc-badge">${i + 1}</span><span class="lc-role">${label(stage.role)}</span><div class="lc-label">${label(stage.label)}</div><div class="lc-detail">${text(stage.detail)}</div></article>`
    })
    .join('')
  const agent = stripReferenceCodes(cleanScientificText(lifeCycle.agent))
  const transmission = stripReferenceCodes(cleanScientificText(lifeCycle.transmission))
  return `<div class="flow life-cycle" dir="${dir}" role="img" aria-label="${esc(LIFE_CYCLE_TITLE)}"><div class="lc-head"><span class="lc-kicker">Vector &amp; agent life cycle</span><span class="lc-title">${esc(LIFE_CYCLE_TITLE)}</span></div>${agent ? `<div class="lc-agent"><span class="lc-agent-label">Agent</span><div class="lc-agent-copy">${label(agent)}</div></div>` : ''}<div class="lc-track">${steps}</div>${transmission && !stages.some((stage) => stage.role === 'Transmission') ? `<div class="lc-transmission"><span class="lc-transmission-label">Transmission</span><div class="lc-transmission-copy">${label(transmission)}</div></div>` : ''}</div>`
}

const contrastOn = (hex: string) => {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return '#FFFFFF'
  const values = [0, 2, 4].map((start) => parseInt(match[1].slice(start, start + 2), 16) / 255)
  const luminance = 0.2126 * values[0] + 0.7152 * values[1] + 0.0722 * values[2]
  return luminance > 0.55 ? '#111111' : '#FFFFFF'
}

export const softTint = (hex: string, amount = 0.08) => {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!match) return '#F7F7F7'
  const rgb = [0, 2, 4].map((start, i) => Math.round(parseInt(match[1].slice(start, start + 2), 16) * amount + 255 * (1 - amount)))
  return `#${rgb.map((value) => Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

function glanceHtml(doc: GeneratedDocument, subject: string, language: Language, dir: 'ltr' | 'rtl') {
  const l = labelsFor(language)
  const cards = Array.from({ length: 8 }, (_, index) => {
    const section = doc.sections[index]
    const heading = section ? stripReferenceCodes(section.heading) : index < doc.takeaways.length ? stripReferenceCodes(doc.takeaways[index]) : `${subject || doc.title} ${index + 1}`
    const detail = section ? firstSentence(stripReferenceCodes(section.body)) : stripReferenceCodes(doc.takeaways[index] ?? doc.lead)
    const cleanHeading = cleanPageText(heading)
    const cleanDetail = cleanPageText(detail)
    return `<article class="glance-card"><div class="glance-card-head"><h3>${label(shorten(cleanHeading, 58))}</h3><span class="glance-num">${String(index + 1).padStart(2, '0')}</span></div><p>${label(shorten(cleanDetail, 210))}</p></article>`
  }).join('')
  return `<section class="glance" data-kind="glance"><div class="glance-head"><h2>${esc(l.glance)}</h2><p class="glance-kicker">${esc(l.glanceKicker)}</p></div><div class="glance-grid">${cards}</div></section>`
}

export type RenderOptions = {
  doc: GeneratedDocument
  design: DesignSpec
  figures: Figure[]
  productType: ProductType
  language: Language
  ref1Name: string
  ref1Sources?: string[]
  includeR1?: boolean
  ref2Name?: string
  ref2Sources?: string[]
  subject?: string
  /** Exact number of A4 sheets in every output. */
  targetPages: number
  figureSrc?: (figure: Figure) => string
  /** Interactive theme; defaults to the palette read from the design sample. */
  theme?: ThemeColors
}

export function renderDocumentHtml({
  doc,
  design,
  figures,
  productType,
  language,
  ref1Sources = [],
  includeR1 = true,
  ref2Sources = [],
  subject,
  figureSrc,
  targetPages,
  theme = DEFAULT_THEME,
}: RenderOptions) {
  if (isOnePageTarget(targetPages)) {
    return renderOnePageHtml({ doc, language, includeR1, ref1Sources, ref2Sources, subject })
  }
  const p = design.palette
  const headFont = language === 'ar' ? ARABIC_FONT : fontStack(design.headingFont)
  const bodyFont = language === 'ar' ? ARABIC_FONT : fontStack(design.bodyFont)
  const primary = isHexColor(theme.primary) ? theme.primary : p.primary
  const secondary1 = isHexColor(theme.secondary1) ? theme.secondary1 : p.accent
  const secondary2 = isHexColor(theme.secondary2) ? theme.secondary2 : p.muted
  const pageCount = clampPageCount(targetPages)
  const fontFaces = Object.entries(design.fonts ?? {})
    .map(([n, u]) => `@font-face{font-family:"${n.replace(/"/g, '')}";src:url("${u}");font-display:block}`)
    .join('')
  const dir = LANGUAGES.find((l) => l.value === language)?.dir ?? 'ltr'
  const productLabel = PRODUCT_TYPES.find((t) => t.value === productType)?.label ?? 'Brochure'
  const src = figureSrc ?? ((f: Figure) => f.dataUrl)
  const l = labelsFor(language)
  const topicTitle = stripReferenceCodes(subject || doc.title) || stripReferenceCodes(doc.title)
  const classification = normalizeTypography(design.headerText.trim() || productLabel)

  const cleanRefName = (source: string) =>
    sanitizeReferenceText(source)
      .replace(/\bpp?\.\s*\d+(?:\s*[-–]\s*\d+)?\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s,;:.()\-–—"']+|[\s,;:.()\-–—"']+$/g, '')
      .trim()

  const primarySource = includeR1
    ? ref1Sources[0] || PRIMARY_ACADEMIC_REFERENCE
    : ref2Sources.find((source) => source && !isHandbookCitation(source))
  const primaryName = primarySource ? cleanRefName(primarySource) : ''
  const referenceEntries = primaryName && !/\.(?:pdf|docx?|pptx?)\b/i.test(primaryName) && !/^pp?\.\s*\d+$/i.test(primaryName)
    ? [{ name: primaryName, reference: includeR1 ? 1 as const : 2 as const }]
    : []

  const referencesHtml = referenceEntries.length
    ? `<section class="refs" data-kind="references"><h2 class="refs-title">${REFERENCES_LABEL}</h2><ol class="refs-list">${referenceEntries
        .map((entry) => {
          const pages = Array.from(
            new Set(doc.sections.flatMap((section) => section.sources.filter((source) => source.reference === entry.reference).map((source) => source.page))),
          ).sort((a, b) => a - b)
          return `<li><span class="refs-name">${text(entry.name)}</span>${pages.length ? `<span class="refs-pages">pp. ${pages.join(', ')}</span>` : ''}</li>`
        })
        .join('')}</ol></section>`
    : ''

  const referenceLineText = primarySource ? cleanReferenceLine([primarySource]) : ''
  const referenceLine = referenceLineText ? `<div class="tail-reference">${label(referenceLineText)}</div>` : ''
  const qrSrc = design.footer?.logo?.trim() || BRAND_QR_PATH
  const footerHtml = (pageNumber: number) =>
    `<footer class="tail">${referenceLine}<div class="tail-rule"></div><div class="tail-main"><div class="tail-left"><span class="tail-label">${FOOTER_TOPIC_LABEL}</span><span class="tail-topic">${text(topicTitle)}</span><span class="tail-page">${pageNumber}</span></div><div class="tail-right"><div class="tail-identity"><span class="tail-owner">${FOOTER_OWNER}</span><span class="tail-platform">${FOOTER_PLATFORM}</span></div><img class="tail-qr" src="${esc(qrSrc)}" data-fallback="${BRAND_QR_DATA_URL}" onerror="this.onerror=null;this.src=this.dataset.fallback" alt=""/></div></div></footer>`
  const headerHtml = `<div class="page-head"><span class="head-topic">${text(topicTitle)}</span><span class="head-class">${text(classification)}</span></div>`

  const pieces = buildPieces(doc, figures, productType, language)
  const { pages } = paginate(pieces, pageCount)

  const numbers = new Map<Piece, { section?: number; figure?: number; listNumbers?: number[] }>()
  let sectionNumber = 0
  let figureNumber = 0
  let listNumber = 0
  for (const page of pages) {
    for (const piece of page) {
      if (piece.kind === 'section') numbers.set(piece, { section: ++sectionNumber })
      else if (piece.kind === 'figure' || piece.kind === 'diagram') numbers.set(piece, { figure: ++figureNumber })
      else if (piece.kind === 'points') numbers.set(piece, { listNumbers: piece.items.map(() => ++listNumber) })
    }
  }

  const renderPiece = (piece: Piece): string => {
    switch (piece.kind) {
      case 'cover': {
        const contents = doc.sections
          .map((section, index) => `<li><span class="toc-num">${index + 1}</span><span>${text(stripReferenceCodes(section.heading))}</span></li>`)
          .join('')
        const cleanLead = stripReferenceCodes(cleanScientificText(doc.lead))
          .split(/(?<=[.!?؟。])\s+/u)
          .map((sentence) => sentence.trim())
          .filter((sentence) => sentence.length > 24 && !isFrontMatterLine(sentence))
          .join(' ')
        const clinical = stripReferenceCodes(cleanScientificText(doc.takeaways[0] ?? firstSentence(cleanLead) ?? doc.title))
        return `<header class="cover"><div class="cover-banner"><span class="cover-kind">${esc(productLabel)}</span><span class="cover-class">${text(classification)}</span></div><div class="cover-main"><h1>${text(doc.title)}</h1><section class="overview"><h2>${esc(l.overview)}</h2><p class="lead">${cleanLead ? label(cleanLead) : text(topicTitle)}</p></section><aside class="clinical"><span class="clinical-label">${esc(l.clinical)}</span><p>${text(clinical)}</p></aside><section class="toc"><h2>${esc(l.contents)}</h2><ol>${contents}</ol></section></div></header>`
      }
      case 'lead':
        return ''
      case 'infographic':
        return glanceHtml(doc, topicTitle, language, dir)
      case 'section':
        return `<section class="block"><span class="step">${numbers.get(piece)?.section ?? piece.step ?? 1}</span><h2>${text(piece.heading)}</h2>${piece.first ? `<p>${text(piece.first)}</p>` : ''}${piece.evidence ? `<p class="evidence-note">Evidence limited/conflicting</p>` : ''}</section>`
      case 'paragraph':
        return `<p>${text(piece.text)}</p>`
      case 'table':
        return `<table class="cmp"><thead><tr><th>${text(piece.label)}</th><th>${esc(l.fromText)}</th></tr></thead><tbody>${piece.rows
          .map((row) => `<tr><td>${text(row[0])}</td><td>${text(row[1])}</td></tr>`)
          .join('')}</tbody></table>`
      case 'quote':
        return `<blockquote class="excerpt"><p>${text(piece.text)}</p><cite>${esc(l.fromText)}${piece.page ? ` · p. ${piece.page}` : ''}</cite></blockquote>`
      case 'diagram': {
        const n = numbers.get(piece)?.figure ?? 1
        const heading = stripReferenceCodes(cleanScientificText(piece.heading))
        const lifeCycle = piece.variant === 0 && doc.lifeCycle && doc.lifeCycle.stages.length >= 2 ? doc.lifeCycle : undefined
        const graphic = lifeCycle ? lifeCycleHtml(lifeCycle, dir) : diagramHtml(piece, dir)
        const caption = lifeCycle ? LIFE_CYCLE_TITLE : heading
        return `<figure class="fig${lifeCycle ? ' fig-life-cycle' : ''}" data-figure-id="fig-${n}"><div class="fig-head"><span class="fig-id">Figure ${n}</span><span class="fig-source">${label(shorten(caption, 44))}</span></div><div class="fig-frame fig-frame--diagram">${graphic}</div><figcaption>Figure ${n}: ${text(caption)}</figcaption></figure>`
      }
      case 'chart': {
        const n = numbers.get(piece)?.figure ?? 1
        const chartHeading = stripReferenceCodes(cleanScientificText(piece.heading))
        return `<figure class="fig" data-figure-id="fig-${n}"><div class="fig-head"><span class="fig-id">Figure ${n}</span><span class="fig-source">${label(shorten(chartHeading, 44))}</span></div><div class="fig-frame">${renderBarChartSvg(piece.series, { title: chartHeading, unit: piece.unit })}</div><figcaption>Figure ${n}: ${text(chartHeading)}</figcaption></figure>`
      }
      case 'mindmap': {
        const n = numbers.get(piece)?.figure ?? 1
        const mindHeading = stripReferenceCodes(cleanScientificText(piece.heading))
        return `<figure class="fig" data-figure-id="fig-${n}"><div class="fig-head"><span class="fig-id">Figure ${n}</span><span class="fig-source">${label(shorten(mindHeading, 44))}</span></div><div class="fig-frame fig-frame--diagram">${renderMindMapSvg(piece.root, piece.branches, { title: mindHeading })}</div><figcaption>Figure ${n}: ${text(mindHeading)}</figcaption></figure>`
      }

      case 'figure': {
        const n = numbers.get(piece)?.figure ?? 1
        return `<figure class="fig" data-figure-id="fig-${n}"><div class="fig-head"><span class="fig-id">Figure ${n}</span><span class="fig-source">${label(shorten(stripReferenceCodes(piece.caption || piece.alt), 56))}</span></div><div class="fig-frame"><img src="${esc(src(piece.figure))}" alt="${text(piece.alt)}"/></div><figcaption>${text(piece.caption)}</figcaption></figure>`
      }
      case 'warning':
        return `<aside class="warning"><h2>${text(piece.title)}</h2><ul>${piece.items
          .map((item) => `<li>${text(item)}</li>`)
          .join('')}</ul></aside>`
      case 'summary':
        return `<aside class="summary"><div class="summary-head"><h2>${text(l.points)}</h2><span class="summary-clinical-label">${esc(l.clinical)}</span></div><ol>${piece.points
          .map((point) => `<li>${text(point)}</li>`)
          .join('')}</ol><div class="summary-flags"><h3>${text(l.flags)}</h3><ul>${piece.flags
          .map((flag) => `<li>${text(flag)}</li>`)
          .join('')}</ul></div><p class="summary-clinical"><strong>${esc(l.clinical)}:</strong> ${text(piece.clinical)}</p></aside>`
      case 'monitoring':
        return `<table class="monitor"><thead><tr><th>${text(l.measured)}</th><th>${text(l.timing)}</th><th>${text(l.target)}</th></tr></thead><tbody>${piece.rows
          .map((row) => `<tr>${row.map((cell) => `<td>${text(cell)}</td>`).join('')}</tr>`)
          .join('')}</tbody></table>`
      case 'mcq':
        return `<aside class="mcq">${piece.title ? `<h2>${text(piece.title)}</h2>` : ''}${piece.items
          .map(
            (item, index) =>
              `<article class="mcq-item"><h3>${index + 1}. ${text(item.question)}</h3><ol class="mcq-options">${item.options
                .map((option) => `<li>${text(option)}</li>`)
                .join('')}</ol><p class="mcq-answer"><strong>${esc(l.answer)}</strong> ${text(item.answer)}</p>${item.explanation ? `<p class="mcq-explain"><strong>${esc(l.explanation)}</strong> ${text(item.explanation)}</p>` : ''}</article>`,
          )
          .join('')}</aside>`
      case 'points': {
        const listNumbers = numbers.get(piece)?.listNumbers ?? piece.items.map((_, i) => i + 1)
        return `<aside class="points"><h2>${text(piece.title)}</h2><ol>${piece.items
          .map((item, i) => `<li><span class="li-num">${listNumbers[i] ?? i + 1}.</span> ${text(item)}</li>`)
          .join('')}</ol></aside>`
      }
      case 'references':
        return ''
    }
  }

  function visualKindAttr(piece: Piece): string {
  switch (piece.kind) {
    case 'figure': return 'image'
    case 'infographic': return 'infographic'
    case 'diagram': return 'infographic'
    case 'chart': return 'chart'
    case 'mindmap': return 'mind-map'
    default: return 'infographic'
  }
}

/** Render a visual piece, tagging it with its kind for the single-card layout. */
function renderVisualPiece(piece: Piece, render: (p: Piece) => string): string {
  if (piece.kind === 'figure' || piece.kind === 'infographic' || piece.kind === 'diagram' || piece.kind === 'chart' || piece.kind === 'mindmap') {
    const kind = visualKindAttr(piece)
    return '<div class="visual-slot" data-visual-kind="' + kind + '">' + render(piece) + '</div>'
  }
  return render(piece)
}
const pageHtml = (page: Piece[], index: number) => {
    const isLast = index === pageCount - 1
    // Single full-width card per page: the top zone is text only and the bottom
    // zone holds the visuals (at most one clinical/explanatory image plus the
    // generated infographic furniture). Nothing floats inside the text block.
    const split = splitCardZones(page)
    const top = split.text.map(renderPiece).join('')
    const bottom = split.visuals.map((piece) => renderVisualPiece(piece, renderPiece)).join('')
    const bottomHtml = bottom ? '<div class="page-bottom" data-visual-zone="1"><div class="visual-grid">' + bottom + '</div></div>' : ''
    return '<section class="page' + (isLast ? ' last' : '') + (bottomHtml ? '' : ' no-visuals') + '" data-page="' + (index + 1) + '" data-total="' + pageCount + '">' + (index > 0 ? headerHtml : '') + '<div class="page-card"><div class="page-top">' + top + '</div>' + bottomHtml + '</div>' + footerHtml(index + 1) + '</section>'
  }

  return `<!doctype html>
<html lang="${language}" dir="${dir}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${text(doc.title)}</title>
<style>${fontFaces}
  :root{--bg:#FFFFFF;--text:${p.text};--muted:${p.muted};--line:#E5E7EB;--tint:rgba(17,17,17,0.03);--primary:${primary};--accent:${secondary1};--secondary2:${secondary2};--head:${headFont};--body:${bodyFont}}
  @page{size:A4;margin:0}
  *{box-sizing:border-box}
  html,body{margin:0;background:var(--bg);color:var(--text);-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{font-family:var(--body)}
  .sheet{width:210mm;margin:0 auto}
  .page{position:relative;width:210mm;height:297mm;padding:14mm 14mm 26mm 14mm;box-sizing:border-box;page-break-after:always;break-after:page;overflow:hidden;background:var(--bg)}
  .page:last-child{page-break-after:auto;break-after:auto}
  .page-head{position:absolute;top:0;left:0;right:0;height:14mm;background:var(--bg);color:var(--text);display:flex;align-items:center;justify-content:space-between;gap:6mm;padding:0 14mm;border-bottom:1px solid var(--line);font-family:var(--body);font-size:9px;letter-spacing:.05em;z-index:2}
  .page-head .head-topic{font-weight:700;min-width:0;white-space:normal;overflow-wrap:break-word;word-wrap:break-word;word-break:break-word;line-height:1.25}
  .page-head .head-class{flex:0 0 auto;text-align:end;opacity:.95}
  .stack{height:100%;min-height:0;display:flex;flex-direction:column;justify-content:space-between;gap:1.4mm;overflow:hidden}
  /* Single full-width card per page: text-only top zone, visuals-only bottom zone. */
  .page-card{width:100%;max-width:100%;height:100%;max-height:100%;display:flex;flex-direction:column;gap:2.4mm;min-height:0;overflow:hidden;break-inside:avoid;page-break-inside:avoid}
  .page-top{width:100%;max-width:100%;min-width:0;flex:0 1 auto;max-height:60%;min-height:0;display:flex;flex-direction:column;gap:1.6mm;overflow:hidden}
  .page-top figure.fig,.page-top img,.page-top .bento-fig,.page-top .ai-svg-box{display:none !important}
  .page-bottom{width:100%;max-width:100%;min-width:0;flex:1 1 auto;max-height:60%;min-height:0;display:flex;flex-direction:column;gap:1.6mm;overflow:hidden}
  /* A page with no visuals gives the whole card to its text. */
  .page.no-visuals .page-top{max-height:100%;flex:1 1 auto}
  /* The visual zone can never grow past its share of the sheet: each visual gets
     an equal slice and scales its artwork to fit instead of pushing into the footer. */
  .page-bottom>.visual-grid{display:flex;flex-direction:column;gap:1.6mm;min-height:0;height:100%;width:100%;overflow:hidden}
  .page-bottom .visual-slot{flex:1 1 0;min-height:0;display:flex;flex-direction:column;overflow:hidden;width:100%}
  .page-bottom .visual-slot>figure.fig,.page-bottom .visual-slot>.flow,.page-bottom .visual-slot>.glance{flex:1 1 auto;min-height:0;width:100%;overflow:hidden}
  .page-bottom figure.fig{height:100%;min-height:0}
  .page-bottom .fig-frame{flex:1 1 auto;min-height:0;overflow:hidden}
  .page-bottom .fig-frame--diagram{overflow:hidden}
  .page-bottom figure.fig img{max-height:100%;max-width:100%;width:auto;height:auto}
  .page-bottom .fig-frame svg{max-height:100%;max-width:100%;width:auto;height:auto;display:block;margin:0 auto}
  .page-bottom figcaption{flex:0 0 auto;max-height:2.6em;overflow:hidden}
  .page-bottom .page-card{display:none}
  .page-bottom>*{width:100%;max-width:100%}
  .page-card>.page-top,.page-card>.page-bottom{width:100%;max-width:100%}
  .page-card figure.fig,.page-card figure.fig img,.page-card img{max-width:100%}
  .page-card figure.fig{width:100%;margin:0;max-width:100%}
  .page-card figure.fig .fig-frame{width:100%;max-width:100%}
  .page-card .fig-source{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .stack>*{flex:0 0 auto;min-width:0}
  .cover{min-height:0;display:flex;flex-direction:column;gap:2mm}
  .cover-banner{flex:0 0 auto;background:var(--bg);color:var(--text);padding:4mm 6mm;display:flex;align-items:center;justify-content:space-between;gap:4mm;border-inline-start:3px solid var(--accent)}
  .cover-kind{font-size:11px;letter-spacing:.16em;font-weight:700}
  .cover-class{font-size:11px;letter-spacing:.1em;opacity:.9;text-align:end}
  .cover-main{min-height:0;display:flex;flex-direction:column;gap:2mm}
  h1{font-family:var(--head);font-size:22px;font-weight:700;line-height:1.18;margin:0 0 1.5mm;text-wrap:balance;text-align:center;color:var(--primary)}
  .subtitle{font-size:11.5px;line-height:1.4;margin:0;color:var(--muted)}
  .overview h2,.toc h2{font-family:var(--head);color:var(--text);font-size:14px;line-height:1.2;margin:0 0 1mm}
  .lead{font-size:11.5px;line-height:1.36;margin:0;padding-inline-start:3mm;border-inline-start:3px solid var(--accent);text-wrap:pretty}
  .clinical{border:1px solid var(--line);border-inline-start:3px solid var(--accent);padding:2mm 3mm;background:var(--tint);break-inside:avoid;page-break-inside:avoid}
  .clinical-label{display:inline-flex;align-items:center;padding:.6mm 1.8mm;border-radius:1mm;background:var(--bg);color:var(--text);font-size:8.5px;letter-spacing:.12em;font-weight:700;margin-bottom:1mm}
  .clinical p{margin:0;font-size:11px;line-height:1.36}
  .toc{min-height:0}
  .toc ol{margin:0;padding:0;list-style:none;columns:2;column-gap:8mm;font-size:10px;line-height:1.35}
  .toc li{display:flex;gap:2mm;break-inside:avoid;page-break-inside:avoid;margin-bottom:.8mm}
  .toc-num{flex:0 0 auto;font-weight:700;color:var(--text);font-variant-numeric:tabular-nums}
  .glance{min-height:0;display:flex;flex-direction:column;gap:1.6mm}
  .glance-head{display:flex;align-items:baseline;justify-content:space-between;gap:4mm;padding:0 1mm 1.2mm;border-bottom:3px solid var(--accent)}
  .glance-head h2{font-family:var(--head);font-size:17px;line-height:1.15;margin:0;color:var(--text)}
  .glance-kicker{font-size:8.5px;letter-spacing:.12em;margin:0;color:var(--text);text-align:end}
  .glance-grid{min-height:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(4,minmax(0,1fr));gap:1.6mm}
  .glance-card{position:relative;overflow:hidden;border:1px solid var(--line);border-inline-start:3px solid var(--accent);padding:2mm 3mm;background:var(--tint);break-inside:avoid;page-break-inside:avoid;min-width:0;display:flex;flex-direction:column;gap:.6mm}
  .glance-card-head{display:flex;align-items:flex-start;justify-content:space-between;gap:2mm;min-width:0}
  .glance-num{flex:0 0 auto;font-family:var(--head);font-size:14px;font-weight:700;color:var(--text);line-height:1.1}
  .glance-card h3{font-family:var(--head);font-size:11px;line-height:1.25;margin:0;color:var(--text);white-space:normal;word-wrap:break-word;overflow-wrap:break-word;word-break:break-word;min-width:0}
  .glance-card p{font-size:9px;line-height:1.28;margin:0;color:var(--text);white-space:normal;word-wrap:break-word;overflow-wrap:break-word;word-break:break-word;min-width:0}
  h2{font-family:var(--head);color:var(--text);font-size:15px;font-weight:700;line-height:1.2;margin:0 0 1mm;text-wrap:balance}
  p{margin:0;font-size:11.5px;line-height:1.34;text-wrap:pretty;break-inside:avoid;page-break-inside:avoid}
  .block{position:relative;break-inside:avoid;page-break-inside:avoid;padding-inline-start:9mm}
  .evidence-note{display:inline-block;margin-top:.6mm;padding:.4mm 1.6mm;border:1px dashed var(--line);background:var(--tint);color:var(--muted);font-size:8.5px;letter-spacing:.04em;font-style:italic}
  .step{position:absolute;top:0;inset-inline-start:0;display:inline-flex;align-items:center;justify-content:center;width:7mm;height:7mm;border:3px solid var(--accent);border-radius:50%;background:var(--bg);color:var(--text);font-weight:700;font-size:10.5px}
  table.cmp{width:100%;table-layout:fixed;border-collapse:collapse;font-size:10px;line-height:1.3;break-inside:avoid;page-break-inside:avoid}
  table.cmp th{background:var(--bg);color:var(--text);text-align:start;padding:1.4mm 2mm;font-weight:700;letter-spacing:.02em;white-space:normal;word-wrap:break-word;overflow-wrap:break-word;word-break:break-word}
  table.cmp td{border:1px solid var(--line);padding:1.4mm 2mm;vertical-align:top;white-space:normal;word-wrap:break-word;overflow-wrap:break-word;word-break:break-word}
  table.cmp td:first-child{font-weight:700;color:var(--text);width:32%}
  blockquote.excerpt{margin:0;border:1px solid var(--line);border-inline-start:3px solid var(--accent);background:var(--tint);padding:2mm 3mm;break-inside:avoid;page-break-inside:avoid}
  blockquote.excerpt p{font-size:11px;line-height:1.36;font-style:italic}
  blockquote.excerpt cite{display:inline-block;margin-top:1mm;padding:.5mm 1.4mm;border-radius:1mm;background:var(--bg);color:var(--text);font-size:8.5px;letter-spacing:.08em;font-style:normal}
  figure.fig{margin:4px auto;max-width:100%;width:100%;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;gap:.8mm;break-inside:avoid;page-break-inside:avoid}
  .fig-head{display:flex;align-items:center;justify-content:space-between;gap:3mm;width:100%;font-size:9px;line-height:1.2}
  .fig-frame{display:flex;align-items:center;justify-content:center;width:100%;max-width:100%;height:auto;max-height:none;padding:1.5mm;border:1px solid var(--line);background:var(--bg);overflow:hidden;break-inside:avoid;page-break-inside:avoid}
  .fig-frame--diagram{max-height:none;align-items:stretch;padding:2mm;overflow:visible}
  figure.fig img{width:auto;max-width:100%;max-height:220px;object-fit:contain;display:block;margin:0 auto}
  figcaption{font-size:9px;color:var(--muted);margin:0;text-align:center;max-width:100%;line-height:1.3;font-style:italic;break-inside:avoid;page-break-inside:avoid;white-space:normal;word-wrap:break-word;overflow-wrap:break-word;word-break:break-word}
  .fig-id{font-weight:700;color:var(--text)}
  .fig-source{color:var(--muted);font-variant-numeric:tabular-nums;white-space:normal;word-wrap:break-word;overflow-wrap:break-word;word-break:break-word;max-width:70%;text-align:end}
  .flow{display:flex;flex-direction:column;gap:2mm;width:100%;max-width:100%;min-width:0;font-family:var(--body);break-inside:avoid;page-break-inside:avoid}
  .flow *{min-width:0;white-space:normal;word-break:break-word;word-wrap:break-word;overflow-wrap:anywhere;unicode-bidi:plaintext}
  .lc-detail,.loop-copy,.matrix-copy,.callout-copy,.lc-transmission-copy{word-break: break-word; white-space: normal; overflow-wrap: anywhere}
  .loop-head,.matrix-head,.callout-head,.lc-head{display:flex;flex-direction:column;gap:.4mm;padding:1.8mm 3mm;border-radius:2mm 2mm 0 0;background:var(--bg);border-bottom:1px solid var(--line);color:var(--text)}
  .loop-kicker,.matrix-kicker,.callout-kicker,.lc-kicker{display:block;font-size:8px;letter-spacing:.14em;font-weight:700;opacity:.92}
  .loop-title,.matrix-title,.callout-title,.lc-title{display:block;font-family:var(--head);font-size:11px;font-weight:700;line-height:1.2}
  .matrix-head{flex-direction:row;align-items:center;justify-content:space-between;gap:2mm;flex-wrap:wrap}
  .matrix-legend{display:inline-flex;gap:1mm;align-items:center}
  .matrix-dot{display:inline-block;width:2.4mm;height:2.4mm;border:1px solid var(--line);border-radius:50%;background:var(--bg)}
  .matrix-dot.matrix-tone-primary{background:var(--bg)}
  .matrix-dot.matrix-tone-accent{background:var(--bg)}
  .matrix-dot.matrix-tone-secondary{background:var(--bg)}
  .flow-loop{gap:1.5mm}
  .loop-track{display:flex;flex-wrap:wrap;align-items:stretch;gap:1.5mm;padding:2mm 1mm 0}
  .loop-node{position:relative;flex:1 1 21%;display:flex;flex-direction:column;gap:1mm;padding:5mm 2.4mm 2.4mm;border:1px solid var(--line);border-radius:6mm 2mm 6mm 2mm;background:var(--bg);break-inside:avoid;page-break-inside:avoid}
  .loop-num{position:absolute;top:-3mm;inset-inline-start:2mm;display:inline-flex;align-items:center;justify-content:center;min-width:6mm;height:6mm;padding:0 1mm;border-radius:50%;background:var(--bg);color:var(--text);font-size:9px;font-weight:700;font-variant-numeric:tabular-nums}
  .loop-icon{font-size:12px;line-height:1;color:var(--muted)}
  .loop-copy{font-size:9.5px;line-height:1.3;color:var(--text)}
  .loop-arrow,.lc-arrow{align-self:center;flex:0 0 auto;font-size:15px;font-weight:700;line-height:1;color:var(--muted)}
  .loop-return{display:flex;align-items:center;justify-content:center;gap:2mm;padding:1mm 0 0;color:var(--muted)}
  .loop-return-arrow{font-size:14px;font-weight:700}
  .loop-return-label{font-size:8px;letter-spacing:.12em;}
  .matrix-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2mm;padding:2mm 0 0;position:relative}
  .matrix-grid::after{content:'';position:absolute;top:2mm;bottom:2mm;left:50%;border-inline-start:1px dashed var(--line);opacity:.6;pointer-events:none}
  .matrix-card{position:relative;display:flex;flex-direction:column;gap:1mm;min-width:0;padding:2.6mm 3mm 2.6mm 11mm;border:1px solid var(--line);border-radius:2mm 6mm 2mm 6mm;background:var(--tint);overflow:hidden;break-inside:avoid;page-break-inside:avoid}
  .matrix-icon{position:absolute;top:2.5mm;inset-inline-start:2.5mm;display:inline-flex;align-items:center;justify-content:center;width:6.5mm;height:6.5mm;border-radius:50%;font-size:10px;line-height:1}
  .matrix-tone-primary .matrix-icon{background:var(--bg);color:var(--text)}
  .matrix-tone-accent .matrix-icon{background:var(--bg);color:var(--text)}
  .matrix-tone-secondary .matrix-icon{background:var(--bg);color:var(--text)}
  .matrix-label{font-family:var(--head);font-size:10px;font-weight:700;color:var(--text)}
  .matrix-copy{font-size:9.5px;line-height:1.3;color:var(--text)}
  .callout-body{display:flex;gap:2.5mm;padding:2mm 2.5mm;background:var(--tint);border:1px solid var(--line);border-top:0;border-radius:0 0 2mm 2mm}
  .callout-rail{flex:0 0 3px;border-inline-start:3px solid var(--accent);background:var(--bg)}
  .callout-list{flex:1 1 auto;display:flex;flex-direction:column;gap:1.5mm;min-width:0}
  .callout{display:flex;align-items:flex-start;gap:2mm;padding:1.8mm 2.2mm;border-inline-start:1px solid var(--line);background:var(--bg);border-radius:1mm;break-inside:avoid;page-break-inside:avoid}
  .callout-tag{flex:0 0 auto;display:inline-flex;align-items:center;justify-content:center;min-width:6mm;padding:.6mm 1mm;border-radius:1mm;background:var(--bg);color:var(--text);font-size:9px;font-weight:700}
  .callout-copy{font-size:9.5px;line-height:1.3;color:var(--text)}
  .life-cycle{gap:1.6mm}
  .lc-agent,.lc-transmission{display:flex;align-items:flex-start;gap:2mm;padding:1.6mm 2.4mm;border:1px solid var(--line);border-radius:1.5mm;background:var(--tint)}
  .lc-agent-label,.lc-transmission-label{flex:0 0 auto;padding:.5mm 1.6mm;border-radius:1mm;background:var(--bg);color:var(--text);font-size:8px;font-weight:700;letter-spacing:.08em;}
  .lc-agent-copy,.lc-transmission-copy{font-size:9.5px;line-height:1.3;color:var(--text)}
  .lc-track{display:flex;flex-wrap:wrap;align-items:stretch;gap:1.4mm;padding:1.5mm 0 0}
  .lc-stage{position:relative;flex:1 1 21%;display:flex;flex-direction:column;gap:.8mm;padding:5mm 2.4mm 2.4mm;border:1px solid var(--line);border-radius:5mm 2mm 5mm 2mm;break-inside:avoid;page-break-inside:avoid}
  .lc-badge{position:absolute;top:-3mm;inset-inline-start:2mm;display:inline-flex;align-items:center;justify-content:center;min-width:6mm;height:6mm;padding:0 1mm;border-radius:50%;font-size:9px;font-weight:700;font-variant-numeric:tabular-nums}
  .lc-role{font-size:8px;letter-spacing:.1em;font-weight:700}
  .lc-label{font-family:var(--head);font-size:10px;font-weight:700;line-height:1.2}
  .lc-detail{font-size:9px;line-height:1.28;color:var(--text)}
  .lc-tone-primary{background:var(--bg);border-color:var(--text)}
  .lc-tone-primary .lc-badge{background:var(--bg);color:var(--text)}
  .lc-tone-primary .lc-role{color:var(--text)}
  .lc-tone-accent{background:var(--tint);border-color:var(--text)}
  .lc-tone-accent .lc-badge{background:var(--bg);color:var(--text)}
  .lc-tone-accent .lc-role{color:var(--text)}
  .lc-tone-secondary{background:var(--tint);border-color:var(--line)}
  .lc-tone-secondary .lc-badge{background:var(--bg);color:var(--text)}
  .lc-tone-secondary .lc-role{color:var(--muted)}
  .points{margin-top:0;border:1px solid var(--line);border-inline-start:3px solid var(--accent);padding:2mm 3mm;background:var(--tint);break-inside:avoid;page-break-inside:avoid}
  .points h2{color:var(--text)}
  .points ol{margin:0;padding-inline-start:5mm;list-style:none}
  .points li{margin-bottom:.8mm;font-size:10.5px;line-height:1.3;white-space:normal;word-wrap:break-word;overflow-wrap:break-word;word-break:break-word}
  .li-num{font-weight:700;color:var(--text);font-variant-numeric:tabular-nums}
  .warning{margin-top:0;border:1px solid var(--line);border-inline-start:3px solid var(--accent);padding:2mm 3mm;background:var(--tint);break-inside:avoid;page-break-inside:avoid}
  .warning h2{font-size:13px;margin-bottom:.8mm}
  .warning ul,.summary ul,.summary ol,.mcq-options{margin:0;padding-inline-start:5mm}
  .warning li,.summary li,.mcq-options li{font-size:10px;line-height:1.32;margin-bottom:.7mm;white-space:normal;word-wrap:break-word;overflow-wrap:break-word}
  .summary{margin-top:0;border:1px solid var(--line);border-inline-start:3px solid var(--accent);border-radius:2mm;padding:2mm 3mm;background:var(--tint);break-inside:avoid;page-break-inside:avoid}
  .summary-head{display:flex;align-items:baseline;justify-content:space-between;gap:3mm;margin-bottom:1mm}
  .summary-head h2{margin:0}
  .summary-clinical-label{font-size:8px;letter-spacing:.1em;color:var(--text);font-weight:700}
  .summary-flags{margin-top:1.4mm;padding:1.4mm 2mm;border:1px solid var(--secondary2);background:var(--bg)}
  .summary-flags h3{margin:0 0 .8mm;font-size:10px;color:var(--secondary2)}
  .summary-clinical{margin:1.4mm 0 0;font-size:10px;line-height:1.32}
  table.monitor{width:100%;table-layout:fixed;border-collapse:collapse;font-size:9.5px;line-height:1.3;break-inside:avoid;page-break-inside:avoid}
  table.monitor th{background:var(--bg);color:var(--text);text-align:start;padding:1.2mm 1.6mm;font-weight:700}
  table.monitor td{border:1px solid var(--line);padding:1.2mm 1.6mm;vertical-align:top;white-space:normal;word-wrap:break-word;overflow-wrap:break-word}
  table.monitor td:first-child{width:52%;font-weight:700;color:var(--text)}
  .mcq{margin-top:0;display:flex;flex-direction:column;gap:1.2mm}
  .mcq-item{border:1px solid var(--line);border-inline-start:3px solid var(--accent);padding:1.6mm 2.4mm;background:var(--bg);break-inside:avoid;page-break-inside:avoid}
  .mcq-item h3{font-size:10.5px;line-height:1.3;margin:0 0 .8mm;color:var(--text)}
  .mcq-answer,.mcq-explain{margin:.7mm 0 0;font-size:9.5px;line-height:1.3}
  .mcq-answer strong,.mcq-explain strong{color:var(--text)}
  footer.tail{position:absolute;left:14mm;right:14mm;bottom:0;height:20mm;display:flex;flex-direction:column;justify-content:flex-end;gap:.6mm;font-family:var(--body);font-size:9px;color:var(--muted);direction:ltr;text-align:start;background:#FFFFFF;z-index:3}
  footer .tail-reference{position:relative;clear:both;flex:0 0 auto;width:100%;font-size:8px;font-style:italic;line-height:1.25;color:var(--muted);white-space:normal;word-wrap:break-word;overflow-wrap:break-word;word-break:break-word;padding-inline-start:1mm;margin:0}
  footer .tail-rule{position:relative;clear:both;flex:0 0 auto;border-top:3px solid var(--accent);width:100%;margin-top:0}
  footer .tail-main{flex:1 1 auto;min-height:0;display:flex;align-items:center;justify-content:space-between;gap:3mm}
  footer .tail-left{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:.3mm;min-width:0;flex:1 1 auto}
  footer .tail-label{font-size:8px;letter-spacing:.16em;color:var(--muted);line-height:1}
  footer .tail-topic{font-family:var(--head);font-weight:700;font-size:10px;color:var(--text);line-height:1.2;max-width:100%;white-space:normal;word-wrap:break-word;overflow-wrap:break-word;word-break:break-word}
  footer .tail-page{font-size:10px;font-weight:600;color:var(--text);font-variant-numeric:tabular-nums;line-height:1}
  footer .tail-right{display:flex;flex-direction:row;align-items:center;justify-content:flex-end;gap:2mm;flex:0 0 auto;overflow:visible}
  footer .tail-identity{display:flex;flex-direction:column;align-items:flex-end;justify-content:center;gap:.3mm;flex:0 0 auto}
  footer .tail-owner{font-weight:700;color:var(--secondary2);font-size:10px;letter-spacing:.02em;line-height:1.15;white-space:nowrap}
  footer .tail-platform{font-size:8px;letter-spacing:.18em;color:var(--muted);line-height:1;white-space:nowrap}
  footer .tail-qr{flex:0 0 auto;display:block;width:42px;height:42px;min-width:42px;object-fit:contain;object-position:center;overflow:visible}
  .refs{position:relative;clear:both;left:auto;right:auto;bottom:auto;max-height:none;overflow:visible;border-top:1px solid var(--line);padding-top:1.5mm;margin-top:12px;break-inside:avoid;page-break-inside:avoid;z-index:1}
  .refs-title{font-family:var(--head);font-size:11px;font-weight:700;color:var(--text);margin:0 0 .8mm;letter-spacing:.04em}
  .refs-list{margin:0;padding-inline-start:5mm;list-style:decimal}
  .refs-list li{margin-bottom:.5mm;font-size:8.5px;line-height:1.3;color:var(--muted);break-inside:avoid;page-break-inside:avoid;white-space:normal;word-wrap:break-word;overflow-wrap:break-word;word-break:break-word}
  .refs-name{color:var(--text);word-wrap:break-word;overflow-wrap:break-word}
  .refs-pages{margin-inline-start:2mm;color:var(--text);font-variant-numeric:tabular-nums}
  @media screen{.page{box-shadow:0 0 0 1px var(--line);margin:0 auto 10px}}
  @media print{.page{box-shadow:none;margin:0}.block,.warning,.summary,.monitor,.mcq-item,table.cmp,figure.fig,blockquote.excerpt,.points{break-inside:avoid;page-break-inside:avoid}p,li{orphans:3;widows:3}}
</style>
</head>
<body class="${productType}">
<div class="sheet" data-total-pages="${pageCount}">${pages.map(pageHtml).join('')}</div>
</body>
</html>`
}
