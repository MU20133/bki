import { cleanPageText } from './text'
function escapeHtml(s: string) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') }

import { PRIMARY_ACADEMIC_REFERENCE } from './reference-sources'
import { BRAND_QR_DATA_URL, BRAND_QR_PATH } from './brand-qr'
import type { DesignSpec, Figure, GeneratedDocument, Language, ThemeColors } from './types'

export type BentoRenderInput = {
  doc: GeneratedDocument
  design: DesignSpec
  figures: Figure[]
  language: Language
  includeR1?: boolean
  ref1Name: string
  ref1Sources: string[]
  ref2Name?: string
  ref2Sources: string[]
  targetPages: number
  theme: ThemeColors
  subject: string
}

function buildAutoInfographicSvg(doc: GeneratedDocument, theme: ThemeColors): string {
  const steps = doc.sections.slice(0, 4).map((s, i) => ({
    num: String(i + 1).padStart(2, '0'),
    title: cleanPageText(s.heading).slice(0, 34),
    snippet: cleanPageText(s.body.split(/[.!?۔]/)[0] || '').slice(0, 62),
  }))
  if (steps.length === 0) return ''

  const p = theme.primary || '#1E3A8A'
  const s1 = theme.secondary1 || '#0D9488'
  const s2 = theme.secondary2 || '#D97706'
  const colors = [p, s1, s2, p]
  const boxW = 165
  const gap = 14

  const nodes = steps
    .map((st, idx) => {
      const x = 10 + idx * (boxW + gap)
      const c = colors[idx % colors.length]
      const arrow =
        idx < steps.length - 1
          ? `<path d="M ${x + boxW + 2} 44 L ${x + boxW + gap - 3} 44" stroke="${s2}" stroke-width="2.5" marker-end="url(#arrow)" />`
          : ''
      return `
        <g>
          <rect x="${x}" y="8" width="${boxW}" height="74" rx="8" fill="#FFFFFF" stroke="${c}" stroke-width="1.8" />
          <rect x="${x}" y="8" width="${boxW}" height="22" rx="7" fill="${c}" />
          <text x="${x + 10}" y="23" fill="#FFFFFF" font-size="10" font-weight="700" font-family="sans-serif">${st.num} · ${escapeHtml(st.title)}</text>
          <foreignObject x="${x + 8}" y="33" width="${boxW - 16}" height="44">
            <div xmlns="http://w3.org" style="font-size:8.5px;line-height:1.25;color:#1F2937;font-family:sans-serif;overflow:hidden;">
              ${escapeHtml(st.snippet)}…
            </div>
          </foreignObject>
          ${arrow}
        </g>`
    })
    .join('')

  return `
    <div class="bento-infographic">
      <div class="bento-info-title">VISUAL CLINICAL PATHWAY &amp; MECHANISM OVERVIEW</div>
      <svg viewBox="0 0 720 90" width="100%" height="auto" style="display:block;">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="${s2}" />
          </marker>
        </defs>
        ${nodes}
      </svg>
    </div>`
}

export function renderVisualBentoHtml(input: BentoRenderInput): string {
  const { doc, design, figures, theme, language, targetPages } = input
  const dir = language === 'ar' ? 'rtl' : 'ltr'
  const primary = theme.primary || '#1B365D'
  const sec1 = theme.secondary1 || '#2B6CB0'
  const sec2 = theme.secondary2 || '#C05621'
  const pagesCount = Math.max(1, targetPages)

  const sections = doc.sections.length
    ? doc.sections
    : [{ heading: doc.title || input.subject, body: doc.lead || 'Comprehensive clinical reference summary.', sources: [] }]

  const perPage = Math.max(1, Math.ceil(sections.length / pagesCount))
  const infographicSvg = buildAutoInfographicSvg(doc, theme)

  const refList = [
    input.includeR1 !== false ? `${input.ref1Name} (${PRIMARY_ACADEMIC_REFERENCE})` : '',
    input.ref2Name ? input.ref2Name : '',
  ]
    .filter(Boolean)
    .join(' | ')

  const pagesHtml = Array.from({ length: pagesCount }, (_, pageIdx) => {
    const slice = sections.slice(pageIdx * perPage, (pageIdx + 1) * perPage)
    const isFirst = pageIdx === 0
    const isLast = pageIdx === pagesCount - 1

    const cardsHtml = slice
      .map((sec, idx) => {
        const globalIdx = pageIdx * perPage + idx
        const accent = globalIdx % 3 === 0 ? primary : globalIdx % 3 === 1 ? sec1 : sec2
        const fig = figures[globalIdx]
        const figHtml = fig
          ? `<div class="bento-fig"><img src="${fig.dataUrl}" alt="Figure ${globalIdx + 1}" /><span>Fig ${globalIdx + 1} · p.${fig.page}</span></div>`
          : ''
        const spanFull = slice.length === 1 || (idx === 0 && slice.length % 2 === 1) ? 'bento-card--wide' : ''
        const paragraphs = sec.body
          .split(/\n+/)
          .filter(Boolean)
          .map((p) => `<p>${escapeHtml(cleanPageText(p))}</p>`)
          .join('')

        return `
          <article class="bento-card ${spanFull}" style="border-top: 3px solid ${accent};">
            <div class="bento-card-head">
              <span class="bento-badge" style="background:${accent};">${String(globalIdx + 1).padStart(2, '0')}</span>
              <h3>${escapeHtml(cleanPageText(sec.heading))}</h3>
            </div>
            <div class="bento-card-body">
              ${paragraphs}
              ${figHtml}
            </div>
          </article>`
      })
      .join('')

    const takeawaysHtml =
      isLast && doc.takeaways.length
        ? `<div class="bento-takeaways" style="border-inline-start: 4px solid ${sec2};">
            <strong>KEY CLINICAL PEARLS &amp; HIGHLIGHTS:</strong>
            <ul>${doc.takeaways.slice(0, 6).map((t) => `<li>${escapeHtml(cleanPageText(t))}</li>`).join('')}</ul>
          </div>`
        : ''

    const refAboveFooter = isLast
      ? `<div class="bento-ref-line"><strong>Primary Reference:</strong> ${escapeHtml(refList)}</div>`
      : ''

    return `
      <section class="bento-sheet" dir="${dir}">
        <header class="bento-header" style="background:${primary};">
          <div>
            <div class="bento-kicker">SCIENTIFIC CLINICAL BRIEF · BENTO VISUAL EDITION</div>
            <h1>${escapeHtml(cleanPageText(doc.title || input.subject))}</h1>
          </div>
          <div class="bento-page-pill">Page ${pageIdx + 1} / ${pagesCount}</div>
        </header>

        ${isFirst ? `<div class="bento-lead" style="border-inline-start:3px solid ${sec1};">${escapeHtml(cleanPageText(doc.lead || doc.subtitle))}</div>` : ''}
        ${isFirst ? infographicSvg : ''}

        <main class="bento-grid">
          ${cardsHtml}
        </main>

        ${takeawaysHtml}

        <footer class="bento-footer">
          ${refAboveFooter}
          <div class="bento-footer-bar" style="border-top: 3px solid ${sec2};">
            <div class="bento-tail-left">
              <span class="bento-tail-label">TOPIC</span>
              <span class="bento-tail-topic">${escapeHtml(cleanPageText(doc.title || input.subject))}</span>
              <span class="bento-tail-page">${pageIdx + 1}</span>
            </div>
            <div class="bento-tail-right">
              ${design.footer?.logo ? `<img src="${design.footer.logo}" class="bento-sample-logo" alt="Sample Logo" />` : ''}
              
                <span class="bento-tail-owner" style="color:${sec2};">@DRUG_EXPLORATION</span>
                <span class="bento-tail-platform">TELEGRAM</span>
              </div>
              <img class="bento-logo" src="${BRAND_QR_PATH}" data-fallback="${BRAND_QR_DATA_URL}" onerror="this.onerror=null;this.src=this.dataset.fallback" alt="QR Logo" />
            </div>
          </div>
        </footer>
      </section>`
  }).join('')

  return `<!doctype html>
<html lang="${language}" dir="${dir}">
<head>
<meta charset="utf-8" />
<style>
  *{box-sizing:border-box}
  body{margin:0;padding:12px;background:#E5E7EB;font-family:'Segoe UI',Tahoma,Arial,sans-serif;color:#111827}
  .bento-sheet{width:210mm;height:297mm;margin:0 auto 14px;background:#FFFFFF;padding:10mm 11mm 22mm;position:relative;display:flex;flex-direction:column;gap:2.5mm;box-shadow:0 4px 18px rgba(0,0,0,.12);overflow:hidden;page-break-after:always}
  .bento-header{color:#FFFFFF;padding:3.5mm 5mm;border-radius:6px;display:flex;justify-content:space-between;align-items:center}
  .bento-kicker{font-size:8px;letter-spacing:.14em;opacity:.88;font-weight:700}
  .bento-header h1{margin:1mm 0 0;font-size:17px;line-height:1.2;font-weight:800}
  .bento-page-pill{background:rgba(255,255,255,.18);padding:1.2mm 3mm;border-radius:12px;font-size:10px;font-weight:700;white-space:nowrap}
  .bento-lead{background:#F8FAFC;padding:2mm 3.5mm;font-size:10.5px;line-height:1.38;color:#1E293B;border-radius:0 5px 5px 0}
  .bento-infographic{background:#F8FAFC;border:1px solid #CBD5E1;border-radius:6px;padding:1.8mm 2.5mm}
  .bento-info-title{font-size:8px;font-weight:800;letter-spacing:.1em;color:${primary};margin-bottom:1mm}
  .bento-grid{flex:1 1 auto;min-height:0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-auto-rows:1fr;gap:2.5mm}
  .bento-card{background:#FFFFFF;border:1px solid #E2E8F0;border-radius:6px;padding:2.5mm 3mm;display:flex;flex-direction:column;gap:1.5mm;overflow:hidden}
  .bento-card--wide{grid-column:1 / -1}
  .bento-card-head{display:flex;align-items:center;gap:2mm}
  .bento-badge{color:#FFFFFF;font-size:9px;font-weight:800;padding:.6mm 1.8mm;border-radius:4px}
  .bento-card-head h3{margin:0;font-size:12px;color:#0F172A;line-height:1.2}
  .bento-card-body{flex:1;display:flex;flex-direction:column;justify-content:space-between;gap:1.5mm;font-size:10px;line-height:1.38;color:#1F2937}
  .bento-card-body p{margin:0;text-align:justify}
  .bento-fig{background:#F8FAFC;border:1px solid #E2E8F0;border-radius:4px;padding:1.2mm;text-align:center}
  .bento-fig img{max-height:125px;max-width:100%;object-fit:contain;display:block;margin:0 auto}
  .bento-fig span{font-size:8px;color:#64748B;font-weight:600}
  .bento-takeaways{background:#FFFBEB;padding:2mm 3mm;border-radius:4px;font-size:9.5px;line-height:1.32}
  .bento-takeaways ul{margin:1mm 0 0;padding-inline-start:4.5mm;columns:2;column-gap:6mm}
  .bento-footer{position:absolute;left:11mm;right:11mm;bottom:3mm;display:flex;flex-direction:column;gap:.8mm}
  .bento-tail-left{display:flex;flex-direction:column;align-items:flex-start;gap:.2mm}
  .bento-tail-label{font-size:7.5px;letter-spacing:.16em;color:#64748B;font-weight:700}
  .bento-tail-topic{font-size:9.5px;font-weight:700;color:#0F172A}
  .bento-tail-page{font-size:9.5px;font-weight:700;color:#334155}
  .bento-tail-right{display:flex;align-items:center;gap:2.5mm}
  .bento-tail-identity{display:flex;flex-direction:column;align-items:flex-end;gap:.3mm}
  .bento-tail-owner{font-size:9.5px;font-weight:800;letter-spacing:.02em}
  .bento-tail-platform{font-size:7.5px;letter-spacing:.18em;color:#64748B;font-weight:600}
  .bento-sample-logo{height:34px;max-width:90px;object-fit:contain}
  .bento-ref-line{font-size:8px;color:#475569;font-style:italic}
  .bento-footer-bar{padding-top:1.2mm;display:flex;justify-content:space-between;align-items:center;font-size:9px;font-weight:700;color:#334155}
  .bento-logo{width:42px;height:42px;object-fit:contain;display:block}
  .bento-brand{color:${primary};font-weight:800}
  @media print{body{background:#FFF;padding:0}.bento-sheet{margin:0;box-shadow:none}}
</style>
</head>
<body>${pagesHtml}</body>
</html>`
}