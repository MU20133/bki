import { cleanPageText, semanticTerms } from './text'
import type { GeneratedDocument, ThemeColors } from './types'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function cleanSnippet(raw: string): string {
  return cleanPageText(raw).trim()
}

export function synthesizeComprehensiveDefinition(doc: GeneratedDocument, subject: string): string {
  const poolText = cleanSnippet(
    [doc.lead, doc.subtitle, ...doc.sections.slice(0, 3).map((s) => s.body)].join(' ')
  )
  const sentences = poolText.split(/(?<=[.!?؟])\s+/).filter((s) => s.length >= 28 && s.length <= 340)
  const topicWords = new Set(semanticTerms(subject || doc.title).map((w) => w.toLowerCase()))

  const defSents = sentences.filter((s) => Array.from(topicWords).some((w) => s.toLowerCase().includes(w)))
  const coreDef = defSents.at(0) ?? sentences.at(0) ?? `${subject}`
  const secondSent = sentences.find((s) => s !== coreDef)
  const thirdSent = sentences.find((s) => s !== coreDef && s !== secondSent)

  const combined = [coreDef, secondSent, thirdSent]
    .filter((v): v is string => Boolean(v && v.trim().length > 15))
    .map((s) => s.trim().replace(/[.]+$/, ''))
    .join('. ')

  return combined ? `${combined}.` : coreDef
}

export function renderCreativeTopicInfographic(
  doc: GeneratedDocument,
  subject: string,
  theme: ThemeColors
): string {
  const primary = theme.primary || '#7E1F1D'
  const cardBg1 = '#F5EFE6'
  const cardBg2 = '#F8E7E8'

  const r1Sections = doc.sections.filter((s) => s.sources.some((src) => src.reference === 1))
  const activeSections = r1Sections.length >= 3 ? r1Sections : doc.sections

  const cards = activeSections.slice(0, 6).map((sec, idx) => {
    const sents = cleanSnippet(sec.body).split(/(?<=[.!?؟])\s+/).filter((x) => x.length > 18)
    const subtitle = sents.at(0)?.slice(0, 58) ?? sec.heading
    const body = sents.slice(1, 3).join(' ').slice(0, 145) || sents.at(0)?.slice(0, 145) || ''
    const footerNote = doc.takeaways.at(idx)?.slice(0, 62) ?? ''
    const bg = idx % 2 === 0 ? cardBg1 : cardBg2
    return `
      <div style="background:${bg};border-radius:6px;padding:2.2mm 2.5mm;display:flex;flex-direction:column;justify-content:space-between;gap:1.2mm;break-inside:avoid;">
        <div>
          <div style="display:flex;align-items:center;gap:1.5mm;margin-bottom:1mm;">
            <span style="width:18px;height:18px;border-radius:4px;background:${primary};color:#FFFFFF;font-size:8.5px;font-weight:800;display:inline-flex;align-items:center;justify-content:center;">0${idx + 1}</span>
            <span style="font-size:9.5px;font-weight:800;color:${primary};text-transform:uppercase;letter-spacing:.03em;line-height:1.15;">${esc(sec.heading)}</span>
          </div>
          <div style="font-size:8px;font-weight:700;color:#2B2B2B;margin-bottom:.8mm;">${esc(subtitle)}</div>
          <div style="font-size:8px;line-height:1.35;color:#3D4043;">${esc(body)}</div>
        </div>
        ${footerNote ? `<div style="font-size:7.5px;font-weight:700;color:#3D4043;border-top:1px solid rgba(0,0,0,.08);padding-top:.8mm;">${esc(footerNote)}</div>` : ''}
      </div>`
  }).join('')

  const safetyBand = doc.takeaways.find((t) => /caution|avoid|contraindicat|risk|warning|تجنب|تحذير|خطر/i.test(t)) ?? doc.takeaways.at(0) ?? ''
  const bottomBanner = doc.takeaways.at(-1) ?? doc.subtitle ?? subject

  return `
    <div style="background:#FAF8F5;border:1px solid #E5DFD5;border-radius:8px;padding:2.4mm;margin:1mm 0;display:flex;flex-direction:column;gap:2mm;">
      <div style="background:${primary};color:#FFFFFF;padding:2.4mm 3mm;border-radius:5px;">
        <div style="font-size:12px;font-weight:800;line-height:1.2;">${esc(doc.title || subject)}</div>
        <div style="font-size:8.5px;opacity:.92;margin-top:.6mm;">${esc(doc.subtitle || 'R1 Structured Conceptual Roadmap & Visual Plan')}</div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:2mm;">${cards}</div>
      ${safetyBand ? `<div style="background:#F8E7E8;border-inline-start:3.5px solid ${primary};padding:1.6mm 2.4mm;border-radius:4px;font-size:8px;color:#2B2B2B;"><strong style="color:${primary};">KEY CLINICAL ALERT:</strong> ${esc(safetyBand)}</div>` : ''}
      <div style="background:${primary};color:#FFFFFF;padding:1.8mm 2.6mm;border-radius:5px;text-align:center;font-size:8.5px;font-weight:700;">${esc(bottomBanner)}</div>
    </div>`
}

