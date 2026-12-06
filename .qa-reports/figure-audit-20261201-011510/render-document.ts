
import { renderMindMapSvg, renderMechanismFlowSvg, renderOverviewMapSvg } from './ai-svg-diagrams'
import { renderIllustrativeCurveSvg } from './modular-visuals'
import { buildDeepEvidenceAndInfographics } from './deep-reference-miner'
import { matchFiguresToUnits } from './figure-layout-engine'
import { renderVisualBentoHtml } from './visual-bento-renderer'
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
  if (!name.trim()) return '"Segoe UI", "Helvetica Neue", Arial, sans-serif'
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
  ar: { glance: ' ', glanceKicker: '   ', points: ' ', overview: ' ', clinical: ' ', contents: '', fromText: '  ', warning: '  / ', flags: ' ', mcq: '  ', answer: ':', explanation: ':', measured: ' ', timing: '', target: ' / ' },
  fr: { glance: 'En bref', glanceKicker: 'Le sujet en huit panneaux', points: 'Points cls', overview: 'Aperu', clinical: ' retenir', contents: 'Sommaire', fromText: 'Daprs le texte du sujet', warning: 'Contre-indication / prudence', flags: 'Signaux dalerte', mcq: 'Questions dauto-valuation', answer: 'Rponse :', explanation: 'Explication :', measured: ' mesurer', timing: 'Quand', target: 'Cible / seuil' },
}

const labelsFor = (language: Language) => LABELS[language] ?? LABELS.en

const shorten = (value: string, max: number) => {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}...` : clean
}

const firstSentence = (value: string) =>
  value
    .split(/(?<=[.!?])\s+/u)
    .map((s) => s.trim())
    .find(Boolean) ?? ''

function diagramHtml(piece: Extract<Piece, { kind: 'diagram' }>, dir: 'ltr' | 'rtl') {
  const heading = stripReferenceCodes(cleanScientificText(piece.heading))
  const items = (piece.items.length ? piece.items : [heading])
    .map((item) => stripReferenceCodes(cleanScientificText(item)))
    .filter((item) => item && item !== heading)
  const visible = (items.length ? items : [heading]).slice(0, 4)
  const arrow = dir === 'rtl' ? '' : ''

  if (piece.variant === 0) {
    const nodes = visible
      .map(
        (item, i) =>
          `${i ? `<span class="loop-arrow" aria-hidden="true">${arrow}</span>` : ''}<article class="loop-node"><span class="loop-num">${String(i + 1).padStart(2, '0')}</span><span class="loop-icon" aria-hidden="true">${['', '', '', ''][i % 4]}</span><div class="loop-copy">${label(item)}</div></article>`,
      )
      .join('')
    return `<div class="flow flow-loop" dir="${dir}" role="img" aria-label="${label(heading)}"><div class="loop-head"><span class="loop-kicker">Life cycle / pathway loop</span><span class="loop-title">${label(heading)}</span></div><div class="loop-track">${nodes}</div><div class="loop-return" aria-hidden="true"><span class="loop-return-arrow"></span><span class="loop-return-label">Continuous pathway</span></div></div>`
  }

  if (piece.variant === 1) {
    const tones = ['matrix-tone-primary', 'matrix-tone-accent', 'matrix-tone-secondary', 'matrix-tone-accent']
    const cards = visible
      .map(
        (item, i) =>
          `<article class="matrix-card ${tones[i % tones.length]}"><span class="matrix-icon" aria-hidden="true">${['', '', '', ''][i % 4]}</span><span class="matrix-label">${String.fromCharCode(65 + i)}</span><div class="matrix-copy">${label(item)}</div></article>`,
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

function lifeCycleHtml(_lc?: unknown, _dir?: string) { return ""; }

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
  customReferenceName?: string
  logoDataUrl?: string
  figureSrc?: (figure: Figure) => string
  /** Interactive theme; defaults to the palette read from the design sample. */
  theme?: ThemeColors
}

function toAnalyticalCurveSvg(src: string, caption: string, primary: string, accent: string, sec2: string): string {
  if (!src || !src.startsWith('data:image/svg+xml')) return src;
  let dec = '';
  try { dec = decodeURIComponent(src.replace(/^data:image\/svg\+xml[^,]*,/, '')); } catch { return src; }
  if (!/DIAGRAM|ROADMAP|MECHANISM|PATHWAY/i.test(dec)) return src;

  const clean = (s: string) => s.replace(/[^\x20-\x7E]/g, ' ').replace(/\s+/g, ' ').trim();
  const escX = (s: string) => clean(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const rawTexts = Array.from(dec.matchAll(/<text[^>]*>([^<]+)<\/text>/g))
    .map((m) => clean(m[1]).replace(/\.\.\.+$/, ''))
    .filter((t) => t.length > 5 && !/^(DIAGRAM|ROADMAP|MECHANISM|PATHWAY|Stage|\d+)$/i.test(t));

  const pts = (rawTexts.length ? rawTexts : [clean(caption) || 'Clinical Response & Therapeutic Curve']).slice(0, 4);
  const n = pts.length;
  const W = 960, H = 330;
  const coords = pts.map((_, i) => ({
    x: Math.round(130 + (i * (700 / Math.max(1, n - 1)))),
    y: Math.round(215 - (i * (115 / Math.max(1, n - 1))) + (i % 2 === 0 ? 12 : -10))
  }));

  let pathD = `M ${coords[0].x} ${coords[0].y}`;
  for (let i = 1; i < coords.length; i++) {
    const cx = Math.round((coords[i - 1].x + coords[i].x) / 2);
    pathD += ` C ${cx} ${coords[i - 1].y}, ${cx} ${coords[i].y}, ${coords[i].x} ${coords[i].y}`;
  }
  const areaD = `${pathD} L ${coords[n - 1].x} 245 L ${coords[0].x} 245 Z`;

  const gridLines = [70, 115, 160, 205, 245].map((gy, idx) =>
    `<line x1="70" y1="${gy}" x2="910" y2="${gy}" stroke="#E5E0D8" stroke-width="1" stroke-dasharray="${idx === 4 ? '0' : '4,4'}"/>` +
    `<text x="58" y="${gy + 4}" text-anchor="end" font-family="Arial,sans-serif" font-size="11" fill="#7A828A">${(4 - idx) * 25}%</text>`
  ).join('');

  const nodesSvg = coords.map((pt, i) => {
    const words = pts[i].split(' ').filter(Boolean);
    const l1 = words.slice(0, 4).join(' ');
    const l2 = words.slice(4, 8).join(' ');
    const boxW = 200;
    const bx = Math.min(W - boxW - 20, Math.max(75, pt.x - boxW / 2));
    const by = i % 2 === 0 ? Math.max(54, pt.y - 68) : Math.min(252, pt.y + 18);
    return `
      <line x1="${pt.x}" y1="${pt.y}" x2="${pt.x}" y2="245" stroke="${accent}" stroke-width="1.5" stroke-dasharray="3,3"/>
      <circle cx="${pt.x}" cy="${pt.y}" r="9" fill="${primary}" stroke="#FFFFFF" stroke-width="3"/>
      <text x="${pt.x}" y="${pt.y + 4}" text-anchor="middle" font-family="Arial,sans-serif" font-size="10" font-weight="bold" fill="#FFFFFF">${i + 1}</text>
      <rect x="${bx}" y="${by}" width="${boxW}" height="46" rx="6" fill="#FFFFFF" stroke="${primary}" stroke-width="1.5"/>
      <text x="${bx + 10}" y="${by + 19}" font-family="Arial,sans-serif" font-size="12.5" font-weight="bold" fill="#1F2428">${escX(l1)}</text>
      <text x="${bx + 10}" y="${by + 36}" font-family="Arial,sans-serif" font-size="11.5" fill="#5A626A">${escX(l2)}</text>`;
  }).join('');

  const titleText = escX(clean(caption).slice(0, 68) || 'CLINICAL RESPONSE & MECHANISM CURVE');
  const svg = `<svg xmlns="http://w3.org" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <defs><linearGradient id="cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="${primary}" stop-opacity="0.28"/><stop offset="100%" stop-color="${primary}" stop-opacity="0.02"/></linearGradient></defs>
    <rect width="${W}" height="${H}" rx="12" fill="#FBFBF9" stroke="#E2DCD5" stroke-width="2"/>
    <rect width="${W}" height="42" rx="12" fill="${primary}"/><rect y="30" width="${W}" height="12" fill="${primary}"/>
    <text x="20" y="27" font-family="Arial,sans-serif" font-size="14" font-weight="bold" fill="#FFFFFF">${titleText}</text>
    <text x="${W - 20}" y="26" text-anchor="end" font-family="Arial,sans-serif" font-size="11" font-weight="bold" fill="#FFFFFF">CLINICAL CURVE</text>
    ${gridLines}
    <path d="${areaD}" fill="url(#cg)"/>
    <path d="${pathD}" fill="none" stroke="${primary}" stroke-width="4" stroke-linecap="round"/>
    ${nodesSvg}
    <text x="490" y="316" text-anchor="middle" font-family="Arial,sans-serif" font-size="11.5" font-weight="bold" fill="#5A626A">Sequential Clinical Progression &amp; Therapeutic Efficacy</text>
  </svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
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
  customReferenceName,
  logoDataUrl,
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
  const src = figureSrc ?? ((f: Figure) => (f && f.dataUrl?.startsWith("data:image/") ? f.dataUrl : ""))
  const l = labelsFor(language)
  const topicTitle = stripReferenceCodes(subject || doc.title) || stripReferenceCodes(doc.title)
  const classification = normalizeTypography(design.headerText.trim() || productLabel)

  const cleanRefName = (source: string) =>
    sanitizeReferenceText(source)
      .replace(/\bpp?\.\s*\d+(?:\s*[-]\s*\d+)?\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .replace(/^[\s,;:.()\-"']+|[\s,;:.()\-"']+$/g, '')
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

  const effectiveRefText = customReferenceName?.trim()
    ? customReferenceName.trim()
    : (primarySource ? cleanReferenceLine([primarySource]) : '')
  const qrSrc = "/fixed.png"
  const hasRefZone = Boolean(effectiveRefText || qrSrc)
  const refAboveRuleHtml = effectiveRefText
    ? `<div class="tail-ref-zone"><span class="tail-reference">${label(effectiveRefText)}</span></div>`
    : ''
  const footerHtml = (pageNumber: number) =>
    `<footer class="tail">${refAboveRuleHtml}<div class="tail-rule"></div><div class="tail-main"><div class="tail-left"><div class="tail-topic-row"><span class="tail-label">${FOOTER_TOPIC_LABEL}</span><span class="tail-page">${String(pageNumber).padStart(2, '0')} / ${String(pageCount).padStart(2, '0')}</span></div><span class="tail-topic">${text(topicTitle)}</span></div><div class="tail-right"><span class="tail-owner">${FOOTER_OWNER}</span><span class="tail-platform">${FOOTER_PLATFORM}</span></div><img class="tail-qr" src="/fixed.png" alt="Logo"/></div></div></footer>`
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
          .split(/(?<=[.!?])\s+/u)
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
        return `<section class="block"><span class="step">${numbers.get(piece)?.section ?? piece.step ?? 1}</span><h2>${text(piece.heading)}</h2>${piece.first ? `<p>${text(piece.first)}</p>` : ''}</section>`
      case 'paragraph':
        return `<p>${text(piece.text)}</p>`
      case 'table':
        return `<table class="cmp"><thead><tr><th>${text(piece.label)}</th><th>${esc(l.fromText)}</th></tr></thead><tbody>${piece.rows
          .map((row) => `<tr><td>${text(row[0])}</td><td>${text(row[1])}</td></tr>`)
          .join('')}</tbody></table>`
      case 'quote':
        return `<blockquote class="excerpt"><p>${text(piece.text)}</p><cite>${esc(l.fromText)}${piece.page ? ` &middot; p. ${piece.page}` : ''}</cite></blockquote>`
      case 'diagram': {
        const n = numbers.get(piece)?.figure ?? 1
        const heading = stripReferenceCodes(cleanScientificText(piece.heading))
        const lifeCycle = piece.variant === 0 && doc.lifeCycle && doc.lifeCycle.stages.length >= 2 ? doc.lifeCycle : undefined
        const graphic = lifeCycle ? lifeCycleHtml(lifeCycle, dir) : (piece.variant === 0 ? renderMindMapSvg(heading, piece.items, { primary, secondary1, secondary2 }) : piece.variant === 1 ? renderMechanismFlowSvg(piece.items, { primary, secondary1, secondary2 }) : renderOverviewMapSvg(heading, piece.items, { primary, secondary1, secondary2 }))
        const caption = lifeCycle ? LIFE_CYCLE_TITLE : heading
        return `<figure class="fig${lifeCycle ? ' fig-life-cycle' : ''}" data-figure-id="fig-${n}"><div class="fig-head"><span class="fig-id">Figure ${n}</span><span class="fig-source">${label(shorten(caption, 44))}</span></div><div class="fig-frame fig-frame--diagram">${graphic}</div><figcaption>Figure ${n}: ${text(caption)}</figcaption></figure>`
      }
      case 'figure': {
        const n = numbers.get(piece)?.figure ?? 1
        const imgUrl = src(piece.figure); if (!imgUrl || imgUrl.length < 60) return ""; return `<figure class="fig" data-figure-id="fig-${n}"><div class="fig-head"><span class="fig-id">Figure ${n}</span><span class="fig-source">${label(shorten(stripReferenceCodes(piece.caption || piece.alt), 56))}</span></div><div class="fig-frame">${imgUrl.startsWith("data:image/svg+xml;utf8,") ? decodeURIComponent(imgUrl.slice(24)) : `<img src="${esc(imgUrl)}" alt="${text(piece.alt)}"/>`}</div><figcaption>${text(piece.caption)}</figcaption></figure>`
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
        return `<aside class="mcq"><h2>${text(l.mcq)}</h2>${piece.items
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

  const deepEvidenceMap = buildDeepEvidenceAndInfographics(doc, figures, { primary, secondary1, secondary2 }, doc.title)
  const scheduledFigs = matchFiguresToUnits(doc.sections.map((s, i) => ({ index: i + 1, heading: s.heading, coreIdea: s.body.slice(0, 180), details: [] })), figures)
  const pageHtml = (page: Piece[], index: number) => {
    const isLast = index === pageCount - 1
    const textPieces = page.filter((x) => x.kind !== 'figure' && x.kind !== 'diagram' && x.kind !== 'infographic')
    const visualPieces = page.filter((x) => x.kind === 'figure' || x.kind === 'diagram' || x.kind === 'infographic');
    const secPiece = [...textPieces, ...pages.slice(0, index).flat()].reverse().find((tp) => tp.kind === 'section') as { title?: string } | undefined;
    const rawSecTitle = cleanScientificText(secPiece?.title || ''); const exactHeading = (rawSecTitle && !/PHARMACOLOGY\s*·\s*DRUG/i.test(rawSecTitle)) ? rawSecTitle : 'Clinical Unit ' + (index + 1) + ': Core Pharmacotherapy';
    const pointItems = textPieces.flatMap((tp) => tp.kind === 'points' ? tp.items : tp.kind === 'summary' ? tp.points : tp.kind === 'paragraph' ? tp.text.split(/(?<=[.!?])\s+/).filter((s) => s.length > 18) : []).map((s) => cleanScientificText(s).slice(0, 72)).filter(Boolean).slice(0, 5);
    const curvePositions = [1, Math.max(2, Math.floor(pageCount * 0.45)), Math.max(3, Math.floor(pageCount * 0.78))];
    const curveSlot = curvePositions.indexOf(index);
    const curveKinds = ['supply-demand-balance', 'nitrate-tolerance', 'dapt-bleeding-thrombosis'] as const;
    let autoVisualHtml = '';
    if (visualPieces.length === 0 && !isLast && index > 0 && pointItems.length >= 2) {
      if (curveSlot !== -1) {
        autoVisualHtml = `<figure class="fig"><div class="fig-head"><span class="fig-id">${text(exactHeading)}</span><span class="fig-source">Quantitative Curve (${curveSlot + 1}/3)</span></div><div class="fig-frame">${renderIllustrativeCurveSvg(curveKinds[curveSlot], primary, exactHeading)}</div><figcaption>${text(exactHeading)}</figcaption></figure>`;
      } else {
        const mode = index % 3;
        const svgGraphic = mode === 0
          ? renderMechanismFlowSvg(pointItems.slice(0, 4), { primary, secondary1, secondary2 })
          : mode === 1
          ? renderOverviewMapSvg(exactHeading, pointItems.slice(0, 4), { primary, secondary1, secondary2 })
          : renderMindMapSvg(exactHeading, pointItems.slice(0, 5), { primary, secondary1, secondary2 });
        const kindLabel = mode === 0 ? 'Clinical & Mechanism Flowchart' : mode === 1 ? 'Structured Infographic Map' : 'Conceptual Synthesis Map';
        autoVisualHtml = `<figure class="fig"><div class="fig-head"><span class="fig-id">${text(exactHeading)}</span><span class="fig-source">${kindLabel}</span></div><div class="fig-frame fig-frame--diagram">${svgGraphic}</div><figcaption>${text(exactHeading)}</figcaption></figure>`;
      }
    }
    return `<section class="page${isLast ? ' last' : ''}" data-page="${index + 1}" data-total="${pageCount}">${index > 0 ? headerHtml : ''}<div class="stack"><div class="content-flow">${textPieces.map(renderPiece).join('')}${!isLast ? (deepEvidenceMap.get((index % Math.max(1, doc.sections.length)) + 1)?.infographicHtml ?? '') : referencesHtml}</div>${(() => {
  const renderedExtracted = visualPieces.map(renderPiece).join('').trim();
  if (renderedExtracted) return `<div class="full-width-visuals">${renderedExtracted}</div>`;
  const unitIdx = (index % Math.max(1, doc.sections.length)) + 1;
  const matchedFig = scheduledFigs.get(unitIdx)?.figure ?? deepEvidenceMap.get(unitIdx)?.matchedFigure ?? undefined;
  const matchedUrl = matchedFig ? src(matchedFig) : '';
  if (matchedFig && matchedUrl && matchedUrl.length >= 60 && !isLast && index > 0) {
    return `<div class="full-width-visuals"><figure class="fig"><div class="fig-head"><span class="fig-id">${text(exactHeading)}</span><span class="fig-source">Matched Reference Illustration (R${matchedFig.reference} p.${matchedFig.page})</span></div><div class="fig-frame">${matchedUrl.startsWith("data:image/svg+xml;utf8,") ? decodeURIComponent(matchedUrl.slice(24)) : `<img src="${esc(matchedUrl)}" alt="${text(exactHeading)}"/>`}</div><figcaption>${text(cleanScientificText(matchedFig.context || exactHeading).slice(0, 120))}</figcaption></figure></div>`;
  }
  return autoVisualHtml;
})()}</div>${footerHtml(index + 1)}</section>`
  }

  return `<!doctype html>
<html lang="${language}" dir="${dir}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${text(doc.title)}</title>
<style>${fontFaces}
  :root{--bg:#FBFBF9;--surface:#FFFFFF;--card-tint:#F4EFEA;--text:#1F2428;--muted:#5A626A;--line:#E2DCD5;--primary:${primary};--accent:${secondary1};--secondary2:${secondary2};--head:${headFont};--body:${bodyFont}}
  @page{size:A4;margin:0}
  *{box-sizing:border-box}
  html,body{margin:0;padding:0;background:var(--bg);color:var(--text);-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{font-family:var(--body)}
  .sheet{width:210mm;margin:0 auto}
  .page{position:relative;width:210mm;height:297mm;padding:11mm 14mm 38mm 14mm;display:flex;flex-direction:column;background:var(--bg);page-break-after:always;break-after:page;overflow:hidden;box-sizing:border-box}
  .page:last-child{page-break-after:auto;break-after:auto}
  .page-head{flex:0 0 auto;height:9mm;display:flex;align-items:center;justify-content:space-between;border-bottom:1.5px solid var(--accent);margin-bottom:3mm;font-size:8.5pt;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
  .page-head .head-topic{font-weight:700;color:var(--primary)}
  .stack{flex:1 1 auto;display:flex;flex-direction:column;justify-content:flex-start;gap:3.5mm;min-height:0;max-height:234mm;overflow:hidden}
  .content-flow{display:flex;flex-direction:column;gap:3mm;width:100%;flex:0 1 auto}
  .cover{display:flex;flex-direction:column;gap:3mm;width:100%}
  .cover-banner{background:var(--primary);color:#FFFFFF;padding:5mm 6mm;border-radius:3mm;display:flex;flex-direction:column;gap:1.5mm;border-bottom:4px solid var(--accent)}
  .cover-kind{font-size:8.5pt;letter-spacing:.18em;text-transform:uppercase;color:var(--secondary2);font-weight:700}
  .cover-class{display:none}
  h1{font-family:var(--head);font-size:22pt;font-weight:800;line-height:1.15;margin:0;color:var(--primary);text-align:start;letter-spacing:-0.01em}
  .cover-main{display:flex;flex-direction:column;gap:3mm}
  .overview{background:var(--surface);border:1px solid var(--line);border-radius:2.5mm;padding:3mm 4mm}
  .overview h2{font-family:var(--head);font-size:12pt;font-weight:700;color:var(--primary);margin:0 0 1.5mm}
  .lead{font-size:10pt;line-height:1.5;margin:0;color:var(--text)}
  .clinical{background:var(--secondary2);color:#FFFFFF;padding:3.5mm 4.5mm;border-radius:2.5mm;display:flex;flex-direction:column;gap:1mm}
  .clinical-label{font-size:8.5pt;letter-spacing:.14em;text-transform:uppercase;font-weight:800;opacity:.95}
  .clinical p{margin:0;font-size:9.8pt;line-height:1.45;color:#FFFFFF}
  .toc{background:var(--card-tint);border:1px solid var(--line);border-radius:2.5mm;padding:3mm 4mm}
  .toc h2{font-family:var(--head);font-size:11pt;font-weight:700;color:var(--primary);margin:0 0 2mm}
  .toc ol{margin:0;padding:0;list-style:none;display:grid;grid-template-columns:repeat(2,1fr);gap:1.5mm 6mm;font-size:9.2pt}
  .toc li{display:flex;align-items:baseline;gap:2mm;line-height:1.35}
  .toc-num{font-weight:800;color:var(--accent)}
  .block{display:flex;align-items:center;gap:2.5mm;margin-top:1.5mm;padding-bottom:1mm;border-bottom:1.5px solid var(--line)}
  .step{display:inline-flex;align-items:center;justify-content:center;width:6.5mm;height:6.5mm;border-radius:50%;background:var(--primary);color:#FFFFFF;font-weight:700;font-size:9.5pt;flex:0 0 auto}
  h2{font-family:var(--head);font-size:13.5pt;font-weight:700;line-height:1.25;margin:0;color:var(--primary)}
  p{margin:0;font-size:10.2pt;line-height:1.52;color:var(--text);text-align:justify}
  .glance{display:flex;flex-direction:column;gap:2.5mm;width:100%}
  .glance-head{display:flex;align-items:baseline;justify-content:space-between;border-bottom:2px solid var(--accent);padding-bottom:1mm}
  .glance-head h2{font-size:13pt;color:var(--primary)}
  .glance-kicker{font-size:8.5pt;letter-spacing:.1em;text-transform:uppercase;color:var(--muted);margin:0}
  .glance-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:2.5mm}
  .glance-card{background:var(--surface);border:1px solid var(--line);border-inline-start:3.5px solid var(--accent);border-radius:2mm;padding:2.5mm 3mm;display:flex;flex-direction:column;gap:1mm}
  .glance-card-head{display:flex;justify-content:space-between;align-items:center;gap:2mm}
  .glance-card h3{font-size:10pt;font-weight:700;margin:0;color:var(--primary)}
  .glance-num{font-size:9pt;font-weight:800;color:var(--accent)}
  .glance-card p{font-size:9pt;line-height:1.38;text-align:start;color:var(--muted)}
  table.cmp,table.monitor{width:100%;border-collapse:collapse;font-size:9.2pt;background:var(--surface)}
  table.cmp th,table.monitor th{background:var(--primary);color:#FFFFFF;text-align:start;padding:2mm 2.5mm;font-weight:700}
  table.cmp td,table.monitor td{border:1px solid var(--line);padding:1.8mm 2.5mm;vertical-align:top;line-height:1.38}
  table.cmp tr:nth-child(even) td{background:var(--card-tint)}
  blockquote.excerpt{margin:0;background:var(--card-tint);border-inline-start:3.5px solid var(--accent);padding:2.5mm 3.5mm;border-radius:0 2mm 2mm 0}
  blockquote.excerpt p{font-size:9.8pt;font-style:italic;line-height:1.45}
  blockquote.excerpt cite{display:block;margin-top:1mm;font-size:8pt;font-weight:700;color:var(--primary);font-style:normal}
  .points,.warning,.summary,.mcq-item{background:var(--surface);border:1px solid var(--line);border-inline-start:3.5px solid var(--accent);border-radius:2mm;padding:2.5mm 3.5mm}
  .points h2,.warning h2,.summary h2{font-size:11.5pt;margin-bottom:1.5mm;color:var(--primary)}
  .points ol,.warning ul,.summary ul,.summary ol{margin:0;padding-inline-start:5mm;font-size:9.5pt;line-height:1.42}
  .points li,.warning li,.summary li{margin-bottom:1mm}
  .summary-flags{margin-top:2mm;padding:2mm 2.5mm;background:#FEF2F2;border:1px solid var(--secondary2);border-radius:1.5mm}
  .summary-flags h3{margin:0 0 1mm;font-size:9.5pt;color:var(--secondary2)}
  .full-width-visuals{display:flex;flex-direction:column;gap:3mm;width:100%;margin-top:2mm;margin-bottom:2mm;flex:0 0 auto}
  figure.fig{margin:0;width:100%;background:var(--surface);border:1px solid var(--line);border-radius:2.5mm;padding:2.5mm;display:flex;flex-direction:column;gap:1.5mm;break-inside:avoid;page-break-inside:avoid;overflow:visible}
  .fig-head{display:flex;justify-content:space-between;align-items:flex-start;gap:3mm;width:100%;font-size:8.5pt;border-bottom:1px solid var(--line);padding-bottom:1.2mm;white-space:normal}
  .fig-id{font-weight:800;color:var(--primary)}
  .fig-source{color:var(--muted)}
  .fig-frame{width:100%;display:flex;align-items:center;justify-content:center;background:#FFFFFF;overflow:visible;padding:1mm 0}
  figure.fig img{width:100%;height:auto;min-height:72mm;max-height:118mm;object-fit:contain;image-rendering:-webkit-optimize-contrast;display:block;margin:0 auto}.fig-frame svg{max-height:118px;width:100%;height:auto}
  figcaption{font-size:8.8pt;color:var(--muted);text-align:center;line-height:1.4;white-space:normal;word-wrap:break-word;overflow-wrap:break-word;width:100%;padding:1mm 2mm 0}
  footer.tail{position:absolute;left:0;right:0;bottom:0;width:100%;box-sizing:border-box;display:flex;flex-direction:column;justify-content:flex-end;background:transparent;z-index:10}
  .tail-ref-zone{display:flex;align-items:center;justify-content:center;width:100%;box-sizing:border-box;padding:2.5mm 14mm 2mm;background:var(--bg);text-align:center}
  footer .tail-reference{display:block;width:100%;text-align:center;font-family:var(--body);font-size:8.5pt;font-style:italic;font-weight:500;line-height:1.3;color:#7A828A}
  footer .tail-rule{width:100%;border-top:2.5px solid var(--accent);margin:0}
  footer .tail-main{display:flex;align-items:center;justify-content:space-between;width:100%;box-sizing:border-box;padding:3mm 14mm 3.5mm;background:#F4F3EF;direction:ltr;gap:4mm}
  footer .tail-left{display:flex;flex-direction:column;align-items:flex-start;justify-content:center;gap:1.2mm;min-width:0;flex:1 1 auto}
  .tail-topic-row{display:flex;align-items:center;gap:2.5mm} footer .tail-label{font-size:7.5pt;letter-spacing:.18em;text-transform:uppercase;color:#6E767E;font-weight:700;line-height:1}
  footer .tail-topic{font-family:var(--head);font-weight:800;font-size:10.5pt;color:#1F2428;line-height:1.2;word-break:break-word}
  footer .tail-page{font-family:var(--head);font-size:7.5pt;font-weight:700;letter-spacing:.14em;color:#6E767E;line-height:1}
  footer .tail-right{display:flex;flex-direction:row;align-items:center;justify-content:flex-end;gap:2.5mm;flex:0 0 auto}
  .tail-identity{display:flex;flex-direction:column;align-items:flex-end;justify-content:center;gap:0.8mm} .tail-owner{font-family:var(--head);font-weight:800;font-size:9.5pt;color:#C2410C !important;line-height:1.1;display:block} .tail-platform{font-size:6.8pt;letter-spacing:.2em;color:#64748B !important;font-weight:700;line-height:1.1;display:block}  footer .tail-qr{height:58px;width:auto;max-width:54px;object-fit:contain;border-radius:4px;image-rendering:-webkit-optimize-contrast;display:block;flex:0 0 auto}
  .refs{border-top:1px solid var(--line);padding-top:2mm;margin-top:2mm}
  .refs-title{font-size:10.5pt;font-weight:700;color:var(--primary);margin:0 0 1mm}
  .refs-list{margin:0;padding-inline-start:5mm;font-size:8.5pt;color:var(--muted)}
  @media screen{.page{position:relative;width:210mm;height:297mm;padding:11mm 14mm 38mm 14mm;display:flex;flex-direction:column;background:var(--bg);page-break-after:always;break-after:page;overflow:hidden;box-sizing:border-box}}
  @media print{.page{position:relative;width:210mm;height:297mm;padding:11mm 14mm 38mm 14mm;display:flex;flex-direction:column;background:var(--bg);page-break-after:always;break-after:page;overflow:hidden;box-sizing:border-box}}
</style>
</head>
<body class="${productType}">
<div class="sheet" data-total-pages="${pageCount}">${pages.map(pageHtml).join('')}</div>
<script>
(function auditLayoutAfterImages(){
  function verifyPages(){
    document.querySelectorAll('.page').forEach(function(page){
      var footer = page.querySelector('footer.tail');
      var stack = page.querySelector('.stack');
      if(!footer || !stack) return;
      var safeBottom = footer.getBoundingClientRect().top - 8;
      var imgs = page.querySelectorAll('figure.fig img');
      if(stack.getBoundingClientRect().bottom > safeBottom){
          stack.querySelectorAll('svg').forEach(function(svg){
            svg.style.maxHeight = '115px';
            svg.style.width = '100%';
          });
        var excess = stack.getBoundingClientRect().bottom - safeBottom;
        if(imgs.length > 0){
          imgs.forEach(function(img){
            var h = img.getBoundingClientRect().height;
            if(h > 90){
              img.style.maxHeight = Math.max(78, h - (excess / imgs.length) - 8) + 'px';
            }
          });
        }
        if(stack.getBoundingClientRect().bottom > safeBottom){
          stack.querySelectorAll('svg').forEach(function(svg){
            svg.style.maxHeight = '115px';
            svg.style.width = '100%';
          });
          stack.style.gap = '2mm';
          stack.querySelectorAll('.points li, .summary li, p').forEach(function(el){
            el.style.fontSize = '9pt';
            el.style.lineHeight = '1.34';
            el.style.marginBottom = '0.5mm';
          });
        }
      }
      page.setAttribute('data-layout-verified', 'true');
    });
  }
  window.addEventListener('load', verifyPages);
  setTimeout(verifyPages, 350);
})();
</script>
</body>
</html>`
}





























