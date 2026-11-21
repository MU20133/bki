import { ONE_PAGE_QR_DATA_URL } from './one-page-qr'
import { cleanReferenceLine, isHandbookCitation, PRIMARY_ACADEMIC_REFERENCE } from './reference-sources'
import { stripReferenceCodes } from './reference-codes'
import { cleanScientificText, normalizeTypography } from './text'
import type { GeneratedDocument, Language } from './types'

const esc = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')

const clean = (value: string) => normalizeTypography(stripReferenceCodes(cleanScientificText(value))).replace(/\s+/g, ' ').trim()
const text = (value: string) => esc(clean(value))

const shorten = (value: string, max: number) => {
  const flat = clean(value)
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat
}

const sentences = (value: string) => clean(value).split(/(?<=[.!?؟。])\s+/u).map((part) => part.trim()).filter(Boolean)

const wrap = (value: string, width: number, max: number) => {
  const words = clean(value).split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let line = ''
  for (const word of words) {
    const next = line ? `${line} ${word}` : word
    if (next.length > width && line) {
      lines.push(line)
      line = word
      if (lines.length === max) break
    } else {
      line = next
    }
  }
  if (lines.length < max && line) lines.push(line)
  while (lines.length < max) lines.push('')
  return lines.slice(0, max)
}

type Card = { label: string; title: string; detail: string }
type Slot = { labelTop: number; cardTop: number }

const LEFT_SLOTS: Slot[] = [
  { labelTop: 170, cardTop: 192 },
  { labelTop: 243, cardTop: 241 },
  { labelTop: 288, cardTop: 310 },
  { labelTop: 358, cardTop: 380 },
]
const RIGHT_SLOTS: Slot[] = [
  { labelTop: 170, cardTop: 192 },
  { labelTop: 240, cardTop: 262 },
  { labelTop: 309, cardTop: 331 },
]

function cards(doc: GeneratedDocument, start: number, count: number): Card[] {
  const allSentences = doc.sections.flatMap((section) => sentences(section.body))
  return Array.from({ length: count }, (_, index) => {
    const position = start + index
    const takeaway = doc.takeaways[position] ?? doc.sections[position]?.heading ?? doc.title
    const source = allSentences[(position * 2) % Math.max(1, allSentences.length)] ?? doc.lead
    const labelSource = takeaway.split(/[:\u2014\u2013\-]/u)[0] ?? takeaway
    return {
      label: shorten(labelSource, 26).toUpperCase(),
      title: shorten(takeaway, 34),
      detail: shorten(source, 48),
    }
  })
}

function cardHtml(card: Card, accent: string, slot: Slot) {
  return `<div class="op-item" style="top:${slot.labelTop}px"><div class="op-item-label" style="color:${accent}">${text(card.label)}</div><div class="op-card" style="top:${slot.cardTop - slot.labelTop}px;border-left-color:${accent}"><div class="op-card-title">${text(card.title)}</div><div class="op-card-detail">${text(card.detail)}</div></div></div>`
}

export type OnePageOptions = {
  doc: GeneratedDocument
  language: Language
  includeR1?: boolean
  ref1Sources?: string[]
  ref2Sources?: string[]
  subject?: string
}

export function renderOnePageHtml({ doc, language, includeR1 = true, ref1Sources = [], ref2Sources = [], subject }: OnePageOptions) {
  const title = clean(subject || doc.title) || clean(doc.title)
  const lead = sentences(doc.lead)[0] ?? clean(doc.subtitle) ?? title
  const subtitle = clean(doc.subtitle) || lead
  const leftHeading = shorten(doc.sections[0]?.heading ?? title, 34)
  const rightHeading = shorten(doc.sections[1]?.heading ?? subtitle, 34)
  const leftKicker = shorten(lead || subtitle, 30).toUpperCase()
  const rightKicker = shorten(doc.sections[2]?.heading ?? subtitle, 30).toUpperCase()
  const leftCards = cards(doc, 0, 4)
  const rightCards = cards(doc, 4, 3)
  const takeaway = sentences(doc.takeaways[0] ?? doc.sections[doc.sections.length - 1]?.body ?? lead)[0] ?? lead
  const knowledge = doc.sections
    .flatMap((section) => sentences(section.body))
    .filter((sentence, index, list) => list.indexOf(sentence) === index)
    .join(' ')
  const knowledgeLines = wrap(knowledge, 126, 23)
  const breaks = new Set([4, 9, 13, 17, 21])
  const knowledgeHtml = knowledgeLines
    .map((line, index) => `<div class="op-knowledge-line${breaks.has(index) ? ' op-knowledge-gap' : ''}">${line ? text(line) : '&#8203;'}</div>`)
    .join('')
  const primarySource = includeR1
    ? ref1Sources[0] || PRIMARY_ACADEMIC_REFERENCE
    : ref2Sources.find((source) => source && !isHandbookCitation(source))
  const reference = primarySource ? cleanReferenceLine([primarySource]) : ''
  const dir = language === 'ar' ? 'rtl' : 'ltr'

  return `<!doctype html>
<html lang="${language}" dir="${dir}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${text(title)}</title>
<style>
  @page{size:A4;margin:0}
  *{box-sizing:border-box}
  html,body{margin:0;padding:0;background:#FFFFFF;color:#3A3F57;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  body{font-family:"Liberation Sans",Arial,Helvetica,sans-serif;font-weight:400}
  .sheet{width:794px;margin:0 auto}
  .page{position:relative;width:794px;height:1123px;overflow:hidden;background:#FFFFFF;page-break-after:always;break-after:page;direction:ltr}
  .page:last-child{page-break-after:auto;break-after:auto}
  .op-hero{position:absolute;left:0;top:0;width:794px;height:104px;background:#1C2541}
  .op-kicker{position:absolute;left:44px;top:18px;width:706px;font-size:10px;line-height:14px;letter-spacing:2px;color:#E8814F;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .op-title{position:absolute;left:44px;top:36px;width:706px;font-size:25px;line-height:32px;color:#FFFFFF;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .op-subtitle{position:absolute;left:44px;top:72px;width:706px;font-size:12px;line-height:16px;color:#C3C9DC;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .op-columns{position:absolute;left:44px;top:115px;width:705px;height:322px;display:flex;gap:15px}
  .op-column{position:relative;width:344px;height:322px;overflow:hidden;flex:0 0 344px;background:#FBEEEC}
  .op-column:nth-child(2){width:345px;flex-basis:345px;background:#EEF0F6}
  .op-column h2{position:absolute;left:17px;top:12px;width:310px;font-size:17px;line-height:22px;font-weight:700;margin:0;color:#D9603F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .op-column:nth-child(2) h2{color:#3A4A7A}
  .op-column-kicker{position:absolute;left:17px;top:35px;width:310px;font-size:9px;line-height:12px;font-weight:700;letter-spacing:2px;color:#C8785F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .op-column:nth-child(2) .op-column-kicker{color:#5A6690}
  .op-item{position:absolute;left:14px;width:316px}
  .op-item-label{height:12px;margin-left:3px;margin-bottom:2px;font-size:9.5px;line-height:12px;font-weight:700;letter-spacing:1.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .op-card{position:absolute;left:0;width:316px;height:44px;padding:7px 11px 4px;background:#FFFFFF;border-radius:10px;border-left:3px solid #E8814F;box-shadow:0 0 0 1px rgba(20,30,60,.08);overflow:hidden}
  .op-card-title{font-size:12.5px;line-height:16px;color:#26304F;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .op-card-detail{margin-top:2px;font-size:10.3px;line-height:14px;color:#6B7189;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .op-takeaway{position:absolute;left:44px;top:450px;width:705px;height:85px;border-radius:10px;background:#E2593B;padding:10px 20px 8px;overflow:hidden}
  .op-takeaway h2{font-size:11px;line-height:15px;letter-spacing:2px;color:#FFFFFF;font-weight:700;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .op-takeaway p{margin:3px 0 0;color:#FFE9E2;font-size:10.3px;line-height:15px;overflow:hidden}
  .op-knowledge{position:absolute;left:44px;top:547px;width:705px}
  .op-knowledge h2{font-size:20px;line-height:24px;color:#E2593B;font-weight:700;margin:0}
  .op-knowledge-rule{position:absolute;left:75px;top:8px;width:587px;height:3px;background:#E0603E}
  .op-knowledge-body{font-size:9.5px;line-height:12px;color:#3A3F57;height:292px;overflow:hidden}
  .op-knowledge-line{height:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .op-knowledge-gap{height:15px}
  .op-reference{position:absolute;left:44px;top:872px;width:705px;font-size:9px;line-height:12px;color:#9098AC;white-space:normal;word-wrap:break-word;overflow-wrap:break-word;overflow:hidden}
  footer.tail{position:absolute;left:0;top:1025px;width:794px;height:98px;background:#F4F5F8;border-top:3px solid #E8814F;font-family:"Liberation Sans",Arial,Helvetica,sans-serif}
  footer .tail-label{position:absolute;left:44px;top:35px;font-size:8.5px;line-height:10px;letter-spacing:2px;color:#8791AD;font-weight:700}
  footer .tail-topic{position:absolute;left:44px;top:51px;width:420px;font-size:13px;line-height:16px;color:#26304F;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  footer .tail-owner{position:absolute;left:500px;top:39px;font-size:12.5px;line-height:16px;color:#E0603E;font-weight:700;letter-spacing:2px;white-space:nowrap}
  footer .tail-platform{position:absolute;left:596px;top:51px;font-size:8.5px;line-height:10px;letter-spacing:2px;color:#8791AD;font-weight:700;white-space:nowrap}
  footer .tail-qr{position:absolute;left:691px;top:19px;display:block;width:54px;height:54px;padding:2px;background:#FFFFFF;border:1px solid #E3E6EE;border-radius:2px;object-fit:contain}
  .refs{position:absolute;width:0;height:0;overflow:hidden;visibility:hidden}
  @media screen{.page{box-shadow:0 0 0 1px #E5E7EB;margin:0 auto 10px}}
  @media print{.page{box-shadow:none;margin:0}}
</style>
</head>
<body class="one-page">
<div class="sheet" data-total-pages="1">
<section class="page" data-page="1" data-total="1">
  <div class="op-hero"></div>
  <div class="op-kicker">P H A R M A C O L O G Y · D R U G E X P L O R A T I O N</div>
  <h1 class="op-title">${text(title)}</h1>
  <div class="op-subtitle">${text(subtitle)}</div>
  <div class="op-columns">
    <section class="op-column"><h2>${text(leftHeading)}</h2><div class="op-column-kicker">${text(leftKicker)}</div>${leftCards.map((card, index) => cardHtml(card, '#C05A3A', LEFT_SLOTS[index])).join('')}</section>
    <section class="op-column"><h2>${text(rightHeading)}</h2><div class="op-column-kicker">${text(rightKicker)}</div>${rightCards.map((card, index) => cardHtml(card, '#5A6690', RIGHT_SLOTS[index])).join('')}</section>
  </div>
  <section class="op-takeaway"><h2>CLINICAL TAKEAWAY — ${text(shorten(lead || title, 38).toUpperCase())}</h2><p>${wrap(takeaway, 108, 3).map((line) => text(line)).join('<br/>')}</p></section>
  <section class="op-knowledge"><h2>Knowledge</h2><span class="op-knowledge-rule"></span><div class="op-knowledge-body">${knowledgeHtml}</div></section>
  <div class="op-reference">${esc(reference)}</div>
  <footer class="tail">
    <span class="tail-label">T O P I C</span>
    <span class="tail-topic">${text(title)}</span>
    <span class="tail-owner">@DRUG_EXPLORATION</span>
    <span class="tail-platform">T E L E G R A M</span>
    <img class="tail-qr" src="${ONE_PAGE_QR_DATA_URL}" alt=""/>
  </footer>
</section>
<section class="refs"><h2>References</h2><ol><li>${esc(reference)}</li></ol></section>
</div>
</body>
</html>`
}

export const ONE_PAGE_BACKGROUND = '#FFFFFF'

export const ONE_PAGE_PALETTE = [
  '#1C2541', '#E8814F', '#FFFFFF', '#C3C9DC', '#8791AD', '#E2593B',
  '#FBEEEC', '#EEF0F6', '#26304F', '#6B7189', '#3A3F57', '#E0603E',
  '#D9603F', '#3A4A7A', '#C8785F', '#5A6690', '#FFE9E2', '#F4F5F8',
  '#E3E6EE', '#9098AC',
]
