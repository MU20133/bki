import { extractStructuredDrugFlow } from './editorial-blueprint'
import { synthesizeComprehensiveDefinition, renderCreativeTopicInfographic } from './creative-infographics'
import { buildDeepEvidenceAndInfographics } from './deep-reference-miner'
import { matchFiguresToUnits } from './figure-layout-engine'
import { cleanPageText } from './text'
import { PRIMARY_ACADEMIC_REFERENCE } from './reference-sources'
import { BRAND_QR_DATA_URL, BRAND_QR_PATH } from './brand-qr'
import { buildUnifiedBooklet } from './unified-booklet-schema'
import { renderMechanismFlowSvg, renderOverviewMapSvg } from './ai-svg-diagrams'
import type { DesignSpec, Figure, GeneratedDocument, Language, ThemeColors } from './types'

function escapeHtml(s: string) {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

export type BentoRenderInput = {
  logoDataUrl?: string
  manualHandle?: string
  footerBrandText?: string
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

function isValidImageDataUrl(url: unknown): url is string {
  return typeof url === 'string' && url.trim().length > 10;
}

export function renderVisualBentoHtml(input: BentoRenderInput): string {
  const { doc, figures, theme, language, targetPages } = input
  const dir = language === 'ar' ? 'rtl' : 'ltr'
  const primary = '#A67C52'
  const sec1 = '#3D4043'
  const sec2 = '#C59B6D'
  const danger = '#B74646'
  const pagesCount = Math.max(1, targetPages)

  const unified = buildUnifiedBooklet(doc, figures, input.subject, pagesCount)
  const overviewMapSvg = renderOverviewMapSvg('Overview', unified.overviewNodes.map((n) => n.summary || n.label), theme)
  const candidateRef = (input.ref1Sources.at(0) ?? "").trim();
  const isFileName = /\.pdf\b/i.test(candidateRef) || candidateRef.length < 8;
  const rawRef = (isFileName ? PRIMARY_ACADEMIC_REFERENCE : candidateRef)
    .replace(/^(?:Reference:\s*)+/gi, "")
    .replace(/\bT\s*O\s*P\s*I\s*C\b[\s\S]*$/i, "")
    .replace(/${escapeHtml((input.footerBrandText || "@DRUG_EXPLORATION").trim())}[\s\S]*$/i, "")
    .replace(/\bT\s*E\s*L\s*E\s*G\s*R\s*A\s*M\b[\s\S]*$/i, "")
    .replace(/\s+\d{1,3}\s*$/, "")
    .trim();
  const refText = `Reference: ${rawRef}`
  const drugFlows = extractStructuredDrugFlow(doc.sections.map((s) => s.body).join(' '))
  const drugFlowHtml = drugFlows.length === 0 ? '' : `<div style="background:#FAF9F7;border:1px solid #E2D9CC;border-radius:8px;padding:2mm 2.5mm;margin:1mm 0;"><div style="font-size:8.5px;font-weight:800;letter-spacing:.08em;color:${primary};margin-bottom:1.4mm;">STRUCTURED DRUG MONOGRAPH CARDS · CLASS &rarr; AGENTS &rarr; M.O.A. &rarr; DOSING &rarr; CAUTIONS</div><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:1.8mm;">${drugFlows.slice(0, 6).map((df) => `<div style="background:#FFFFFF;border:1px solid #E5DFD5;border-inline-start:3.5px solid ${primary};border-radius:5px;padding:1.5mm 2mm;font-size:8.2px;line-height:1.3;"><div style="font-weight:800;color:${primary};font-size:9.2px;">${escapeHtml(df.className)}</div><div><strong>Agents:</strong> <span style="color:#218C91;font-weight:700;">${escapeHtml(df.agents)}</span></div><div><strong>M.O.A.:</strong> ${escapeHtml(df.moa)}</div><div><strong>Dosing:</strong> ${escapeHtml(df.dosing)}</div><div style="color:#991B1B;"><strong>Cautions:</strong> ${escapeHtml(df.cautions)}</div></div>`).join('')}</div></div>`
  
  const validFigures = figures.filter((f) => f && isValidImageDataUrl(f.dataUrl));
  const figureById = new Map(validFigures.map((f) => [f.id, f]));
  const sectionFigsByIndex = new Map<number, Figure[]>();
  doc.sections.forEach((sec, sIdx) => {
    const validSecFigs = (sec.figureIds ?? [])
      .map((id) => figureById.get(id))
      .filter((f): f is Figure => Boolean(f));
    if (validSecFigs.length > 0) {
      sectionFigsByIndex.set(sIdx + 1, validSecFigs);
    }
  });
  const renderedFigIds = new Set<string>();

  const scheduledFigs = matchFiguresToUnits(unified.units, figures);
  if (scheduledFigs.size === 0 && figures.length > 0) {
    unified.units.forEach((u, idx) => {
      const f = figures[idx % figures.length];
      if (f) { u.figure = f; scheduledFigs.set(u.index, { figure: f, orientation: f.width >= f.height ? "landscape" : "portrait", maxHeightPx: 195 }); }
    });
  } const deepEvidence = buildDeepEvidenceAndInfographics(doc, figures, theme, input.subject); 
  const effectivePages = Math.max(1, pagesCount);
  const minRequiredUnits = effectivePages * 3;
  while (unified.units.length > 0 && unified.units.length < minRequiredUnits) {
    const srcUnit = unified.units.at(unified.units.length % Math.max(1, doc.sections.length))!;
    const nextIdx = unified.units.length + 1;
    unified.units.push({
      ...srcUnit,
      index: nextIdx,
      heading: `${srcUnit.heading} (Part ${Math.ceil(nextIdx / Math.max(1, doc.sections.length))})`,
    });
  }
  const unitsPerPage = Math.max(3, Math.ceil(unified.units.length / effectivePages));

  const pagesHtml = Array.from({ length: effectivePages }, (_, pageIdx) => {
    const pageNum = pageIdx + 1
    const isFirst = pageIdx === 0
    const isLast = pageIdx === effectivePages - 1
    const modeLabel = unified.mode === 'drug-card' ? 'CLINICAL DRUG CARD · RAPID REFERENCE' : unified.mode === 'brochure' ? 'THERAPEUTIC BROCHURE · VISUAL SYNTHESIS' : 'EDUCATIONAL MINIBOOK · STRUCTURED PATHWAY'

    const openingBlock = isFirst ? `<div class="hero-panel"><div class="def-card" style="border-inline-start:3.5px solid ${sec1};"><span class="tag-pill" style="background:${sec1};">DEFINITION &amp; SCOPE</span><p>${escapeHtml(synthesizeComprehensiveDefinition(doc, input.subject || unified.title))}</p></div><div class="obj-card"><span class="tag-pill" style="background:${primary};">LEARNING OBJECTIVES</span><ul>${unified.learningObjectives.map((o) => `<li>${escapeHtml(o)}</li>`).join('')}</ul></div></div>${renderCreativeTopicInfographic(doc, input.subject || unified.title, theme)}${overviewMapSvg}<div class="pathway-strip" style="background:${primary}14;border:1px solid ${primary}33;color:${primary};">Definition &rarr; Classification &rarr; Mechanism &rarr; Clinical Comparison &rarr; Safety &amp; Recall</div>` : ''

    const slice = unified.units.slice(pageIdx * unitsPerPage, (pageIdx + 1) * unitsPerPage)
    const cardsHtml = slice.map((u, idx) => {
      const accent = u.index % 3 === 1 ? primary : u.index % 3 === 2 ? sec1 : sec2

      

      const warnHtml = u.warning ? `<div class="safety-inline" style="border-inline-start:3px solid ${danger};background:#FEF2F2;color:#7F1D1D;"><strong>CAUTION:</strong> ${escapeHtml(u.warning)}</div>` : ''
      const spanFull = idx === 0 || slice.length === 1 ? 'bento-card--wide' : ''
      const allValid = Array.from(figureById.values());
      const r2Figs = allValid.filter((f) => f.reference === 2);
      const r1Figs = allValid.filter((f) => f.reference !== 2);
      const uniquePool = r2Figs.length > 0 ? r2Figs.concat(r1Figs) : allValid;

      const unitCandidate = (u.figure && isValidImageDataUrl(u.figure.dataUrl) ? figureById.get(u.figure.id) ?? u.figure : undefined)
        ?? scheduledFigs.get(u.index)?.figure;
      const origSecIdx = ((u.index - 1) % Math.max(1, doc.sections.length)) + 1;
      const secCandidate = (sectionFigsByIndex.get(origSecIdx) ?? []).find((f) => !renderedFigIds.has(f.id));
      const unitTokens = new Set(`${u.heading} ${u.coreIdea}`.toLowerCase().split(/\W+/).filter((w) => w.length >= 4));
      const semanticCandidate = uniquePool.find((f) => {
        if (renderedFigIds.has(f.id)) return false;
        const ctx = (f.context ?? '').toLowerCase();
        for (const tok of unitTokens) { if (ctx.includes(tok)) return true; }
        return false;
      }) ?? uniquePool.find((f) => !renderedFigIds.has(f.id));

      let cardFig: Figure | undefined = undefined;
      if (unitCandidate && isValidImageDataUrl(unitCandidate.dataUrl) && !renderedFigIds.has(unitCandidate.id)) {
        cardFig = unitCandidate;
      } else if (secCandidate && !renderedFigIds.has(secCandidate.id)) {
        cardFig = secCandidate;
      } else if (semanticCandidate && !renderedFigIds.has(semanticCandidate.id)) {
        cardFig = semanticCandidate;
      }
      if (cardFig) renderedFigIds.add(cardFig.id);
      const renderedFigBox = cardFig ? `<figure style="margin:1.5mm 0 0 0;padding:2mm;background:#FFFFFF;border:1px solid #CBD5E1;border-radius:6px;text-align:center;width:100%;"><img src="${cardFig.dataUrl}" alt="${escapeHtml(cardFig.id)}" decoding="sync" loading="eager" style="width:100%;max-height:260px;height:auto;object-fit:contain;image-rendering:-webkit-optimize-contrast;border-radius:4px;display:block;margin:0 auto;" /><figcaption style="font-size:8px;color:#334155;margin-top:1.5mm;font-weight:700;">${escapeHtml(cardFig.id)} · Ref ${cardFig.reference} (p.${cardFig.page})</figcaption></figure>` : '';
      return `<article class="bento-card ${spanFull}" style="border-top: 3px solid ${accent};"><div class="bento-card-head"><span class="bento-badge" style="background:${accent};">${String(u.index).padStart(2, '0')}</span><h3>${escapeHtml(u.heading)}</h3>${u.citation ? `<span class="cite-chip">${escapeHtml(u.citation)}</span>` : ''}</div><div class="core-idea-line" style="color:${primary};">${escapeHtml(u.coreIdea)}</div><div class="bento-card-body" style="display:flex;flex-direction:column;gap:2.2mm;"><div class="bento-text" style="width:100%;font-size:10.5px;line-height:1.52;color:#1E293B;">${(cardFig ? u.details.slice(0, 3) : u.details.slice(0, 6)).map((d) => `<p style="margin:0 0 1.2mm 0;">${escapeHtml(d)}</p>`).join('')}${u.mechanismSteps.length > 0 ? `<div style="background:#F8FAFC;border-inline-start:2.5px solid ${accent};padding:1mm 1.5mm;font-size:8.8px;color:#334155;"><strong>Pathway:</strong> ${escapeHtml(u.mechanismSteps.slice(0, 3).join(" → "))}</div>` : ""}${warnHtml}</div>${renderedFigBox}</div></article>`
    }).join('')

    if (isLast && typeof console !== "undefined") { console.info(`[bki-figures] extracted=${figures.length} valid=${validFigures.length} matched=${scheduledFigs.size} rendered=${renderedFigIds.size}`); }
    const closingSynthesis = isLast ? `<div class="synthesis-grid"><div class="cmp-wrap"><div class="sec-mini-title" style="color:${primary};">COMPARATIVE SUMMARY MATRIX</div><table class="cmp-table"><thead><tr style="background:${primary};color:#FFF;"><th>Group / Unit</th><th>Mechanism &amp; Action</th><th>Key Clinical Caution</th></tr></thead><tbody>${unified.comparisonRows.slice(0, 4).map((r) => `<tr><td><strong>${escapeHtml(r.group)}</strong></td><td>${escapeHtml(r.mechanism)}</td><td>${escapeHtml(r.keyCaution)}</td></tr>`).join('')}</tbody></table></div><div class="recall-wrap"><div class="sec-mini-title" style="color:${sec2};">SELF-TEST &amp; KEY TAKEAWAYS</div><ul class="takeaway-list">${unified.summaryTakeaways.slice(0, 3).map((t) => `<li>${escapeHtml(cleanPageText(t))}</li>`).join('')}</ul><div class="quiz-box">${unified.reviewQuestions.slice(0, 2).map((q, qi) => `<div><strong>Q${qi + 1}:</strong> ${escapeHtml(q.q)} <em>(${escapeHtml(q.a.slice(0, 75))}…)</em></div>`).join('')}</div></div></div>` : ''

    const resolvedQr = input.logoDataUrl || (typeof window !== "undefined" ? window.sessionStorage.getItem("bki_r1_qr") ?? undefined : undefined); const qrImg = resolvedQr
      ? `<img src="${resolvedQr}" alt="${escapeHtml((input.footerBrandText || "@DRUG_EXPLORATION").trim())} QR" style="height:62px;width:auto;max-width:190px;object-fit:contain;border-radius:4px;border:1px solid #CBD5E1;background:#FFF;padding:1.5px;" />`
      : `<div style="height:40px;width:40px;border:1.5px solid #4D8B31;border-radius:4px;display:flex;align-items:center;justify-content:center;font-size:6.5px;font-weight:800;color:#4D8B31;text-align:center;line-height:1.1;background:#FFF;">QR<br/>CHANNEL</div>`

    const footerHtml = `
      <footer style="margin-top:auto;padding-top:2.5mm;position:relative;z-index:5;background:#FFFFFF;">
        <div style="font-size:8.2px;font-style:italic;color:#64748B;text-align:center;padding-bottom:1.4mm;border-bottom:2.5px solid ${sec2};margin-bottom:1.6mm;">
          Reference: ${escapeHtml(rawRef)}
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;background:#F3F4F6;padding:1.6mm 2.5mm;border-radius:4px;">
          <div style="text-align:start;">
            <div style="font-size:7px;font-weight:800;letter-spacing:.08em;color:#64748B;text-transform:uppercase;">TOPIC</div>
            <div style="font-size:10.5px;font-weight:800;color:#1E293B;line-height:1.2;">${escapeHtml(cleanPageText(input.subject || unified.title))}</div>
            <div style="font-size:9px;font-weight:800;color:${sec2};margin-top:.5mm;">${pageNum}</div>
          </div>
          <div style="display:flex;align-items:center;gap:2.5mm;">
            <div style="text-align:end;padding-inline-end:2.5mm;border-inline-end:1.5px solid #94A3B8;">
              <div style="font-size:11.5px;font-weight:800;color:#A3262A;letter-spacing:.02em;line-height:1.1;">${escapeHtml((input.footerBrandText || "@DRUG_EXPLORATION").trim())}</div>
              <div style="font-size:7.5px;font-weight:700;color:#64748B;letter-spacing:.14em;margin-top:.5mm;">TELEGRAM</div>
            </div>
            ${qrImg}
          </div>
        </div>
      </footer>`

    return `<section class="bento-sheet page" dir="${dir}"><header class="bento-header" style="background:${primary};"><div><div class="bento-kicker">${escapeHtml(modeLabel)}</div><h1 style="text-align:center;width:100%;">${escapeHtml(cleanPageText(input.subject || unified.title))}</h1></div><div class="bento-page-pill">Page ${pageNum} / ${effectivePages} · Figs: ${figures.length}</div></header>${openingBlock}<main class="bento-grid" style="flex:1;align-content:start;margin-bottom:2mm;">${pageIdx === 1 ? drugFlowHtml : ""}${cardsHtml}</main>${closingSynthesis}${footerHtml}</section>`
  }).join('')
  return `<!doctype html><html lang="${language}" dir="${dir}"><head><meta charset="utf-8" /><style>*{box-sizing:border-box}body{margin:0;padding:12px;background:#E5E7EB;font-family:"Plus Jakarta Sans","Inter","Segoe UI",Arial,sans-serif;color:#3D4043}.bento-sheet{width:210mm;height:297mm;overflow:visible;margin:0 auto 14px;background:#FFFFFF;padding:10mm 12mm 8mm;display:flex;flex-direction:column;gap:3mm;box-shadow:0 4px 18px rgba(0,0,0,.12);page-break-after:always}.bento-sheet:last-child{page-break-after:auto}.bento-header{flex:0 0 auto;color:#FFFFFF;padding:2.8mm 4.5mm;border-radius:6px;display:flex;justify-content:space-between;align-items:center}.bento-kicker{font-size:7.5px;letter-spacing:.14em;opacity:.9;font-weight:700}.bento-header h1{margin:.8mm 0 0;font-size:23px;line-height:1.18;font-weight:800;letter-spacing:-0.01em}.bento-page-pill{background:rgba(255,255,255,.2);padding:1mm 2.8mm;border-radius:12px;font-size:9px;font-weight:700;white-space:nowrap}.hero-panel{flex:0 0 auto;display:grid;grid-template-columns:1.2fr 1fr;gap:2mm}.def-card,.obj-card{background:#F5F5F8;border:1px solid #E2E8F0;border-radius:5px;padding:2.4mm 3.2mm;font-size:11px;line-height:1.42}.def-card p{margin:1mm 0 0}.obj-card ul{margin:1mm 0 0;padding-inline-start:4mm}.tag-pill{display:inline-block;color:#FFF;font-size:7px;font-weight:800;letter-spacing:.08em;padding:.4mm 1.5mm;border-radius:3px}.ai-svg-box{flex:0 0 auto;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:6px;padding:1.3mm 2mm}.ai-svg-caption{font-size:7.2px;font-weight:800;letter-spacing:.1em;color:${primary};margin-bottom:.6mm}.pathway-strip{flex:0 0 auto;text-align:center;font-size:8px;font-weight:700;padding:.8mm 2mm;border-radius:4px;letter-spacing:.04em}.bento-grid{flex:1 1 auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3mm}.bento-card{height:100%;justify-content:space-between;background:#FFFFFF;border:1px solid #EAE4DC;border-radius:8px;padding:2.6mm 3mm;display:flex;flex-direction:column;gap:1.5mm;min-height:0;overflow:visible;break-inside:avoid}.bento-card--wide{grid-column:1 / -1}.bento-card-head{flex:0 0 auto;display:flex;align-items:center;gap:1.8mm}.bento-badge{color:#FFFFFF;font-size:8px;font-weight:800;padding:.4mm 1.5mm;border-radius:4px}.bento-card-head h3{margin:0;font-size:14.5px;font-weight:700;color:#A67C52;line-height:1.25;flex:1}.cite-chip{font-size:7px;background:#F1F5F9;color:#475569;padding:.3mm 1.2mm;border-radius:3px;font-weight:600}.core-idea-line{flex:0 0 auto;font-size:11px;font-style:italic;font-weight:600;line-height:1.35;margin-bottom:.8mm}.bento-card-body{flex:1 1 0;min-height:0;display:flex;flex-direction:column;justify-content:space-between;gap:1mm;overflow:hidden}.bento-text{flex:1 1 auto;font-size:11.5px;line-height:1.48;color:#1F2937}.bento-text p{margin:0 0 .8mm;text-align:justify}.bento-fig{width:100%;background:transparent;border:none;padding:0;margin:0 0 2mm;display:flex;flex-direction:column;gap:1mm}.bento-fig img{width:100%;height:auto;max-height:340px;object-fit:contain;background:#FFFFFF;border:1px solid #CBD5E1;border-radius:6px;display:block;margin:0 auto}.bento-fig span{position:static;background:transparent;padding:0;font-size:8px;color:#78716C;font-weight:600;text-align:start}.mech-flow-wrap{flex:0 0 auto;margin-top:.5mm}.safety-inline{flex:0 0 auto;padding:1mm 1.8mm;border-radius:3px;font-size:8px;line-height:1.22}.synthesis-grid{flex:0 0 auto;display:grid;grid-template-columns:1.25fr 1fr;gap:2mm;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:5px;padding:1.6mm 2.2mm}.sec-mini-title{font-size:7.5px;font-weight:800;letter-spacing:.08em;margin-bottom:.8mm}.cmp-table{width:100%;border-collapse:collapse;font-size:9.8px;line-height:1.35}.cmp-table th,.cmp-table td{border:1px solid #CBD5E1;padding:.8mm 1.2mm;text-align:start}.takeaway-list{margin:0;padding-inline-start:3.8mm;font-size:8px;line-height:1.24}.quiz-box{margin-top:1mm;padding-top:1mm;border-top:1px dashed #CBD5E1;font-size:7.6px;line-height:1.22;color:#334155}.bento-footer{flex:0 0 auto;margin-top:1mm;display:flex;flex-direction:column;gap:.8mm;direction:ltr}.bento-ref-above{font-size:7.8px;font-style:italic;color:#64748B;line-height:1.2;white-space:nowrap;overflow:visible;text-overflow:ellipsis}.bento-rule{width:100%}.bento-tail-main{display:flex;align-items:center;justify-content:space-between;padding-top:.8mm}.bento-tail-left{display:flex;flex-direction:column;align-items:flex-start;gap:.3mm}.bento-tail-label{font-size:7.2px;letter-spacing:.14em;color:#64748B;font-weight:700}.bento-tail-topic{font-size:9.8px;font-weight:800;color:#1E293B;line-height:1.15}.bento-tail-page{font-size:9.5px;font-weight:700;color:#1E293B;line-height:1.1}.bento-tail-right{display:flex;align-items:center;gap:2.2mm}.bento-tail-identity{display:flex;flex-direction:column;align-items:flex-end;gap:.3mm}.bento-tail-owner{font-size:9.8px;font-weight:800;letter-spacing:.02em}.bento-tail-platform{font-size:7.2px;letter-spacing:.18em;color:#64748B;font-weight:600}.bento-qr-sep{width:1px;height:30px;background:#CBD5E1;margin:0 1.2mm}.bento-qr-box{background:#FFFFFF;padding:2.5px;border-radius:7px;box-shadow:0 2px 8px rgba(0,0,0,.12);border:1px solid #E2E8F0;display:flex;align-items:center;justify-content:center}.bento-qr{width:40px;height:40px;object-fit:contain;display:block}@media print{body{background:#FFF;padding:0}.bento-sheet{width:210mm;height:297mm;overflow:visible;margin:0 auto 14px;background:#FFFFFF;padding:10mm 12mm 8mm;display:flex;flex-direction:column;gap:3mm;box-shadow:0 4px 18px rgba(0,0,0,.12);page-break-after:always}.bento-sheet:last-child{page-break-after:auto}}</style></head><body>${pagesHtml}</body></html>`
}

