# Medical Figure Pipeline Audit

Generated: 2026-12-01 01:15:10

## File Inventory

- FOUND: `lib/figure-layout-engine.ts` (65 lines)
- FOUND: `lib/section-structure.ts` (354 lines)
- FOUND: `lib/ai-svg-diagrams.ts` (33 lines)
- FOUND: `lib/creative-infographics.ts` (78 lines)
- FOUND: `lib/pdf-client.ts` (628 lines)
- FOUND: `lib/pipeline.ts` (431 lines)
- FOUND: `lib/render-document.ts` (621 lines)
- FOUND: `lib/visual-bento-renderer.ts` (173 lines)
- FOUND: `lib/trusted-medical-search.ts` (63 lines)
- FOUND: `lib/local-fallback.ts` (418 lines)
- FOUND: `lib/types.ts` (205 lines)
- FOUND: `components/mabda/workbench.tsx` (958 lines)

## Figure Lifecycle Search

### Pattern: MIN_FIGURES

```text
lib/section-structure.ts:1:﻿import { cleanScientificText, MIN_FIGURES, MAX_FIGURES, normalize } from './text'
lib/section-structure.ts:3:export { MIN_FIGURES, MAX_FIGURES }
```

### Pattern: MAX_FIGURES

```text
lib/section-structure.ts:1:﻿import { cleanScientificText, MIN_FIGURES, MAX_FIGURES, normalize } from './text'
lib/section-structure.ts:3:export { MIN_FIGURES, MAX_FIGURES }
lib/local-fallback.ts:3:import { canonicalizeSections, canonicalSectionLead, canonicalSectionTitles, CANONICAL_SECTION_ORDER, MAX_FIGURES, SECTION_EVIDENCE_TERMS, sectionTitle, type CanonicalSectionId } from './section-structure'
lib/local-fallback.ts:364:    MAX_FIGURES,
lib/local-fallback.ts:366:  const activeFigs = figures.length > 0 ? figures : input.figures.slice(0, MAX_FIGURES); for (const figure of activeFigs) {
```

### Pattern: extractFigures

```text
lib/pdf-client.ts:325:export async function extractFigures(
lib/pipeline.ts:4:import { extractFigures, extractR1FooterBarcode, renderPageJpeg } from './pdf-client'
lib/pipeline.ts:250:      const figs1 = c1.length > 0 ? await extractFigures(params.ref1File, 1, c1, 35).catch(() => []) : []
lib/pipeline.ts:256:      const matched2 = r2H.slice(0, 20).map((h) => rawRef2.pages.find((p) => p.page === h.page)!).filter((p) => p && p.page > minP2); const allVisualPages2 = [...matched2, ...scanned2].filter((p, idx, arr) => p && p.page > minP2 && arr.findIndex((x) => x?.page === p.page) === idx).slice(0, 60); const figs2 = allVisualPages2.length > 0 ? await extractFigures(params.ref2File, 2, allVisualPages2, 36).catch(() => []) : []
lib/pipeline.ts:262:      const figs3 = c3.length > 0 ? await extractFigures(params.ref3File, 2, c3, 18).catch(() => []) : []
```

### Pattern: rankRelevantFigures

```text
lib/pipeline.ts:14:import { cleanPageText, rankRelevantFigures, semanticTerms, tokenize } from './text'
lib/pipeline.ts:266:  const rankedFigures = rankRelevantFigures(allFigures, [params.subject, params.step1.verification.mainTopic, ...keywords], 36)
lib/local-fallback.ts:4:import { cleanScientificText, normalize, rankRelevantFigures, scientificSentences, semanticMatch, semanticTerms } from './text'
lib/local-fallback.ts:359:  const figures = rankRelevantFigures(
```

### Pattern: fetchEducationalMedicalImages

```text
lib/pipeline.ts:1:﻿import { fetchTrustedMedicalEvidence, fetchEducationalMedicalImages } from './trusted-medical-search'
lib/pipeline.ts:270:    ? await fetchEducationalMedicalImages(params.subject, searchTopics, 10 - cleanRanked.length).catch(() => [])
lib/trusted-medical-search.ts:47:export async function fetchEducationalMedicalImages(
```

### Pattern: figureIds

```text
lib/section-structure.ts:267:  figureIds: string[]
lib/section-structure.ts:304:  const base = source[0] ?? ({ heading: '', body: '', sources: [], figureIds: [] } as unknown as T)
lib/section-structure.ts:326:      figureIds: matched ? [...new Set(matched.figureIds)] : [],
lib/pipeline.ts:326:  const totalAttached = doc.sections.reduce((acc, s) => acc + (s.figureIds ? s.figureIds.length : 0), 0);
lib/pipeline.ts:335:        sec.figureIds = Array.from(new Set([...(sec.figureIds ?? []), fig.id]));
lib/pipeline.ts:343:      if (sec.figureIds && sec.figureIds.length > 0) {
lib/pipeline.ts:344:        sec.figureIds.forEach((id) => usedFigs.add(id));
lib/pipeline.ts:349:        sec.figureIds = [match.id];
lib/pipeline.ts:355:    const attachedSet = new Set(doc.sections.flatMap((s) => s.figureIds ?? []));
lib/pipeline.ts:361:        const currentCount = sec.figureIds ? sec.figureIds.length : 0;
lib/pipeline.ts:364:          sec.figureIds = [...(sec.figureIds ?? []), fig.id];
lib/visual-bento-renderer.ts:66:    const validSecFigs = (sec.figureIds ?? [])
lib/local-fallback.ts:337:      figureIds: input.figures.at(index) ? [input.figures.at(index)!.id] : ([] as string[]),
lib/local-fallback.ts:354:        figureIds: [] as string[],
lib/local-fallback.ts:376:    if (best < 0 && sections.length > 0) { best = sections.findIndex((s) => s.figureIds.length === 0) } if (best >= 0) {
lib/local-fallback.ts:377:      sections[best].figureIds.push(figure.id)
lib/local-fallback.ts:383:  const usedFigureIds = new Set(sections.flatMap((section) => section.figureIds))
lib/types.ts:165:  figureIds: string[]
```

### Pattern: figureCaptions

```text
lib/pipeline.ts:369:    doc.figureCaptions = doc.figureCaptions ?? [];
lib/pipeline.ts:371:      if (attachedSet.has(fig.id) && !doc.figureCaptions.some((c) => c.id === fig.id)) {
lib/pipeline.ts:374:        doc.figureCaptions.push({ id: fig.id, caption: cap, alt: cap });
lib/local-fallback.ts:384:  const figureCaptions = figures.filter((figure) => usedFigureIds.has(figure.id)).map((figure) => {
lib/local-fallback.ts:403:    figureCaptions: figureCaptions.map((caption) => ({ ...caption, caption: stripReferenceCodes(cleanScientificText(caption.caption)), alt: stripReferenceCodes(cleanScientificText(caption.alt)) })),
lib/types.ts:187:  figureCaptions: { id: string; caption: string; alt: string }[]
```

### Pattern: dataUrl

```text
lib/pdf-client.ts:432:      dataUrl: crop.toDataURL('image/png'),
lib/pipeline.ts:169:function decodeImageBytes(dataUrl: string): Uint8Array | undefined {
lib/pipeline.ts:170:  const match = /^data:[^;,]*(?:;[^,]*)?;base64,(.*)$/.exec(dataUrl)
lib/pipeline.ts:207:    const imageBytes = figure.dataUrl ? decodeImageBytes(figure.dataUrl) : undefined
lib/pipeline.ts:212:      imageDataUrl: figure.dataUrl,
lib/pipeline.ts:356:    const unattached = finalFigures.filter((f) => f && f.dataUrl && !attachedSet.has(f.id));
lib/render-document.ts:284:  const src = figureSrc ?? ((f: Figure) => (f && f.dataUrl?.startsWith("data:image/") ? f.dataUrl : ""))
lib/visual-bento-renderer.ts:62:  const validFigures = figures.filter((f) => f && isValidImageDataUrl(f.dataUrl));
lib/visual-bento-renderer.ts:116:      const unitCandidate = (u.figure && isValidImageDataUrl(u.figure.dataUrl) ? figureById.get(u.figure.id) ?? u.figure : undefined)
lib/visual-bento-renderer.ts:129:      if (unitCandidate && isValidImageDataUrl(unitCandidate.dataUrl) && !renderedFigIds.has(unitCandidate.id)) {
lib/visual-bento-renderer.ts:137:      const renderedFigBox = cardFig ? `<figure style="margin:1.5mm 0 0 0;padding:2mm;background:#FFFFFF;border:1px solid #CBD5E1;border-radius:6px;text-align:center;width:100%;"><img src="${cardFig.dataUrl}" alt="${escapeHtml(cardFig.id)}" decoding="sync" loading="eager" style="width:100%;max-height:260px;height:auto;object-fit:contain;image-rendering:-webkit-optimize-contrast;border-radius:4px;display:block;margin:0 auto;" /><figcaption style="font-size:8px;color:#334155;margin-top:1.5mm;font-weight:700;">${escapeHtml(cardFig.id)} · Ref ${cardFig.reference} (p.${cardFig.page})</figcaption></figure>` : '';
lib/trusted-medical-search.ts:51:): Promise<{ id: string; reference: 1 | 2; page: number; dataUrl: string; width: number; height: number; context: string }[]> {
lib/types.ts:127:  dataUrl: string
```

### Pattern: image

```text
lib/pdf-client.ts:55:  const imageOps = new Set(IMAGE_OPS_KEYS.map((k) => pdfjs.OPS[k]))
lib/pdf-client.ts:68:    const hasRaster = ops.fnArray.some((fn) => imageOps.has(fn))
lib/pdf-client.ts:254:    img.onerror = () => reject(new Error('Could not read the design image'))
lib/pdf-client.ts:266:  let imageCanvas: HTMLCanvasElement | null = null
lib/pdf-client.ts:285:    imageCanvas = px.canvas
lib/pdf-client.ts:294:  if (imageCanvas) layout = detectImageLayout(imageCanvas, swatches)
lib/pdf-client.ts:324:/** High-DPI canvas snapshots of image XObjects and vector drawings, trimmed to the drawn artwork. */
lib/pdf-client.ts:353:    // Agent Rule 1: If OCR/digital text extracted substantial prose (>220 chars), it is a text page—do NOT insert as an image
lib/pdf-client.ts:432:      dataUrl: crop.toDataURL('image/png'),
lib/pdf-client.ts:444:  return canvas.toDataURL('image/jpeg', 0.8)
lib/pdf-client.ts:547:  return out.toDataURL('image/png')
lib/pdf-client.ts:613:        return tight.toDataURL('image/png')
lib/pipeline.ts:207:    const imageBytes = figure.dataUrl ? decodeImageBytes(figure.dataUrl) : undefined
lib/pipeline.ts:208:    if (!imageBytes) continue
lib/pipeline.ts:212:      imageDataUrl: figure.dataUrl,
lib/pipeline.ts:213:      imageBytes,
lib/pipeline.ts:397:  const pageImages: { page: number; image: string }[] = []
lib/pipeline.ts:401:      const image = await renderPageJpeg(file, p.page, 1.5).catch(() => '')
lib/pipeline.ts:402:      if (image) pageImages.push({ page: p.page, image })
lib/render-document.ts:191:  if (!src || !src.startsWith('data:image/svg+xml')) return src;
lib/render-document.ts:193:  try { dec = decodeURIComponent(src.replace(/^data:image\/svg\+xml[^,]*,/, '')); } catch { return src; }
lib/render-document.ts:251:  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
lib/render-document.ts:284:  const src = figureSrc ?? ((f: Figure) => (f && f.dataUrl?.startsWith("data:image/") ? f.dataUrl : ""))
lib/render-document.ts:380:        const imgUrl = src(piece.figure); if (!imgUrl || imgUrl.length < 60) return ""; return `<figure class="fig" data-figure-id="fig-${n}"><div class="fig-head"><span class="fig-id">Figure ${n}</span><span class="fig-source">${label(shorten(stripReferenceCodes(piece.caption || piece.alt), 56))}</span></div><div class="fig-frame">${imgUrl.startsWith("data:image/svg+xml;utf8,") ? decodeURIComponent(imgUrl.slice(24)) : `<img src="${esc(imgUrl)}" alt="${text(piece.alt)}"/>`}</div><figcaption>${text(piece.caption)}</figcaption></figure>`
lib/render-document.ts:450:    return `<div class="full-width-visuals"><figure class="fig"><div class="fig-head"><span class="fig-id">${text(exactHeading)}</span><span class="fig-source">Matched Reference Illustration (R${matchedFig.reference} p.${matchedFig.page})</span></div><div class="fig-frame">${matchedUrl.startsWith("data:image/svg+xml;utf8,") ? decodeURIComponent(matchedUrl.slice(24)) : `<img src="${esc(matchedUrl)}" alt="${text(exactHeading)}"/>`}</div><figcaption>${text(cleanScientificText(matchedFig.context || exactHeading).slice(0, 120))}</figcaption></figure></div>`;
lib/render-document.ts:525:  figure.fig img{width:100%;height:auto;min-height:72mm;max-height:118mm;object-fit:contain;image-rendering:-webkit-optimize-contrast;display:block;margin:0 auto}.fig-frame svg{max-height:118px;width:100%;height:auto}
lib/render-document.ts:537:  .tail-identity{display:flex;flex-direction:column;align-items:flex-end;justify-content:center;gap:0.8mm} .tail-owner{font-family:var(--head);font-weight:800;font-size:9.5pt;color:#C2410C !important;line-height:1.1;display:block} .tail-platform{font-size:6.8pt;letter-spacing:.2em;color:#64748B !important;font-weight:700;line-height:1.1;display:block}  footer .tail-qr{height:58px;width:auto;max-width:54px;object-fit:contain;border-radius:4px;image-rendering:-webkit-optimize-contrast;display:block;flex:0 0 auto}
lib/visual-bento-renderer.ts:137:      const renderedFigBox = cardFig ? `<figure style="margin:1.5mm 0 0 0;padding:2mm;background:#FFFFFF;border:1px solid #CBD5E1;border-radius:6px;text-align:center;width:100%;"><img src="${cardFig.dataUrl}" alt="${escapeHtml(cardFig.id)}" decoding="sync" loading="eager" style="width:100%;max-height:260px;height:auto;object-fit:contain;image-rendering:-webkit-optimize-contrast;border-radius:4px;display:block;margin:0 auto;" /><figcaption style="font-size:8px;color:#334155;margin-top:1.5mm;font-weight:700;">${escapeHtml(cardFig.id)} · Ref ${cardFig.reference} (p.${cardFig.page})</figcaption></figure>` : '';
lib/trusted-medical-search.ts:53:    const res = await fetch('/api/medical-images', {
lib/local-fallback.ts:38:  pages: { page: number; image: string }[]
components/mabda/workbench.tsx:656:            hint="Any file Â· PDF, image, document, or text"
components/mabda/workbench.tsx:921:                  {exporting === 'iso' ? 'Masteringâ€¦' : 'DVD image (.iso)'}
```

### Pattern: svg

```text
lib/ai-svg-diagrams.ts:31:  return `<svg xmlns="http://w3.org" viewBox="0 0 900 155" style="width:100%;height:auto;background:#FFF;border-radius:8px;border:1.5px solid ${p};margin:4px 0;"><rect width="900" height="24" fill="${p}"/><text x="14" y="16" font-family="Arial,sans-serif" font-size="10.5" font-weight="bold" fill="#FFF">ILLUSTRATIVE CURVE (${curveCounter}/3) &middot; ${esc(cleanTxt(Array.isArray(title) ? title[0] : title).toUpperCase().slice(0, 60))}</text><line x1="65" y1="36" x2="65" y2="128" stroke="#64748B" stroke-width="1.5"/><line x1="65" y1="128" x2="865" y2="128" stroke="#64748B" stroke-width="1.5"/><path d="M 80 120 C 260 115, 420 45, 845 42" fill="none" stroke="${p}" stroke-width="3.5"/><text x="465" y="146" text-anchor="middle" font-family="Arial,sans-serif" font-size="9.5" font-weight="bold" fill="#475569">${esc(pts.join('  ->  ').slice(0, 95))}</text></svg>`;
lib/render-document.ts:2:import { renderMindMapSvg, renderMechanismFlowSvg, renderOverviewMapSvg } from './ai-svg-diagrams'
lib/render-document.ts:191:  if (!src || !src.startsWith('data:image/svg+xml')) return src;
lib/render-document.ts:193:  try { dec = decodeURIComponent(src.replace(/^data:image\/svg\+xml[^,]*,/, '')); } catch { return src; }
lib/render-document.ts:239:  const svg = `<svg xmlns="http://w3.org" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
lib/render-document.ts:250:  </svg>`;
lib/render-document.ts:251:  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
lib/render-document.ts:380:        const imgUrl = src(piece.figure); if (!imgUrl || imgUrl.length < 60) return ""; return `<figure class="fig" data-figure-id="fig-${n}"><div class="fig-head"><span class="fig-id">Figure ${n}</span><span class="fig-source">${label(shorten(stripReferenceCodes(piece.caption || piece.alt), 56))}</span></div><div class="fig-frame">${imgUrl.startsWith("data:image/svg+xml;utf8,") ? decodeURIComponent(imgUrl.slice(24)) : `<img src="${esc(imgUrl)}" alt="${text(piece.alt)}"/>`}</div><figcaption>${text(piece.caption)}</figcaption></figure>`
lib/render-document.ts:434:        const svgGraphic = mode === 0
lib/render-document.ts:440:        autoVisualHtml = `<figure class="fig"><div class="fig-head"><span class="fig-id">${text(exactHeading)}</span><span class="fig-source">${kindLabel}</span></div><div class="fig-frame fig-frame--diagram">${svgGraphic}</div><figcaption>${text(exactHeading)}</figcaption></figure>`;
lib/render-document.ts:450:    return `<div class="full-width-visuals"><figure class="fig"><div class="fig-head"><span class="fig-id">${text(exactHeading)}</span><span class="fig-source">Matched Reference Illustration (R${matchedFig.reference} p.${matchedFig.page})</span></div><div class="fig-frame">${matchedUrl.startsWith("data:image/svg+xml;utf8,") ? decodeURIComponent(matchedUrl.slice(24)) : `<img src="${esc(matchedUrl)}" alt="${text(exactHeading)}"/>`}</div><figcaption>${text(cleanScientificText(matchedFig.context || exactHeading).slice(0, 120))}</figcaption></figure></div>`;
lib/render-document.ts:525:  figure.fig img{width:100%;height:auto;min-height:72mm;max-height:118mm;object-fit:contain;image-rendering:-webkit-optimize-contrast;display:block;margin:0 auto}.fig-frame svg{max-height:118px;width:100%;height:auto}
lib/render-document.ts:557:          stack.querySelectorAll('svg').forEach(function(svg){
lib/render-document.ts:558:            svg.style.maxHeight = '115px';
lib/render-document.ts:559:            svg.style.width = '100%';
lib/render-document.ts:571:          stack.querySelectorAll('svg').forEach(function(svg){
lib/render-document.ts:572:            svg.style.maxHeight = '115px';
lib/render-document.ts:573:            svg.style.width = '100%';
lib/visual-bento-renderer.ts:9:import { renderMechanismFlowSvg, renderOverviewMapSvg } from './ai-svg-diagrams'
lib/visual-bento-renderer.ts:171:  return `<!doctype html><html lang="${language}" dir="${dir}"><head><meta charset="utf-8" /><style>*{box-sizing:border-box}body{margin:0;padding:12px;background:#E5E7EB;font-family:"Plus Jakarta Sans","Inter","Segoe UI",Arial,sans-serif;color:#3D4043}.bento-sheet{width:210mm;height:297mm;overflow:visible;margin:0 auto 14px;background:#FFFFFF;padding:10mm 12mm 8mm;display:flex;flex-direction:column;gap:3mm;box-shadow:0 4px 18px rgba(0,0,0,.12);page-break-after:always}.bento-sheet:last-child{page-break-after:auto}.bento-header{flex:0 0 auto;color:#FFFFFF;padding:2.8mm 4.5mm;border-radius:6px;display:flex;justify-content:space-between;align-items:center}.bento-kicker{font-size:7.5px;letter-spacing:.14em;opacity:.9;font-weight:700}.bento-header h1{margin:.8mm 0 0;font-size:23px;line-height:1.18;font-weight:800;letter-spacing:-0.01em}.bento-page-pill{background:rgba(255,255,255,.2);padding:1mm 2.8mm;border-radius:12px;font-size:9px;font-weight:700;white-space:nowrap}.hero-panel{flex:0 0 auto;display:grid;grid-template-columns:1.2fr 1fr;gap:2mm}.def-card,.obj-card{background:#F5F5F8;border:1px solid #E2E8F0;border-radius:5px;padding:2.4mm 3.2mm;font-size:11px;line-height:1.42}.def-card p{margin:1mm 0 0}.obj-card ul{margin:1mm 0 0;padding-inline-start:4mm}.tag-pill{display:inline-block;color:#FFF;font-size:7px;font-weight:800;letter-spacing:.08em;padding:.4mm 1.5mm;border-radius:3px}.ai-svg-box{flex:0 0 auto;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:6px;padding:1.3mm 2mm}.ai-svg-caption{font-size:7.2px;font-weight:800;letter-spacing:.1em;color:${primary};margin-bottom:.6mm}.pathway-strip{flex:0 0 auto;text-align:center;font-size:8px;font-weight:700;padding:.8mm 2mm;border-radius:4px;letter-spacing:.04em}.bento-grid{flex:1 1 auto;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3mm}.bento-card{height:100%;justify-content:space-between;background:#FFFFFF;border:1px solid #EAE4DC;border-radius:8px;padding:2.6mm 3mm;display:flex;flex-direction:column;gap:1.5mm;min-height:0;overflow:visible;break-inside:avoid}.bento-card--wide{grid-column:1 / -1}.bento-card-head{flex:0 0 auto;display:flex;align-items:center;gap:1.8mm}.bento-badge{color:#FFFFFF;font-size:8px;font-weight:800;padding:.4mm 1.5mm;border-radius:4px}.bento-card-head h3{margin:0;font-size:14.5px;font-weight:700;color:#A67C52;line-height:1.25;flex:1}.cite-chip{font-size:7px;background:#F1F5F9;color:#475569;padding:.3mm 1.2mm;border-radius:3px;font-weight:600}.core-idea-line{flex:0 0 auto;font-size:11px;font-style:italic;font-weight:600;line-height:1.35;margin-bottom:.8mm}.bento-card-body{flex:1 1 0;min-height:0;display:flex;flex-direction:column;justify-content:space-between;gap:1mm;overflow:hidden}.bento-text{flex:1 1 auto;font-size:11.5px;line-height:1.48;color:#1F2937}.bento-text p{margin:0 0 .8mm;text-align:justify}.bento-fig{width:100%;background:transparent;border:none;padding:0;margin:0 0 2mm;display:flex;flex-direction:column;gap:1mm}.bento-fig img{width:100%;height:auto;max-height:340px;object-fit:contain;background:#FFFFFF;border:1px solid #CBD5E1;border-radius:6px;display:block;margin:0 auto}.bento-fig span{position:static;background:transparent;padding:0;font-size:8px;color:#78716C;font-weight:600;text-align:start}.mech-flow-wrap{flex:0 0 auto;margin-top:.5mm}.safety-inline{flex:0 0 auto;padding:1mm 1.8mm;border-radius:3px;font-size:8px;line-height:1.22}.synthesis-grid{flex:0 0 auto;display:grid;grid-template-columns:1.25fr 1fr;gap:2mm;background:#F8FAFC;border:1px solid #E2E8F0;border-radius:5px;padding:1.6mm 2.2mm}.sec-mini-title{font-size:7.5px;font-weight:800;letter-spacing:.08em;margin-bottom:.8mm}.cmp-table{width:100%;border-collapse:collapse;font-size:9.8px;line-height:1.35}.cmp-table th,.cmp-table td{border:1px solid #CBD5E1;padding:.8mm 1.2mm;text-align:start}.takeaway-list{margin:0;padding-inline-start:3.8mm;font-size:8px;line-height:1.24}.quiz-box{margin-top:1mm;padding-top:1mm;border-top:1px dashed #CBD5E1;font-size:7.6px;line-height:1.22;color:#334155}.bento-footer{flex:0 0 auto;margin-top:1mm;display:flex;flex-direction:column;gap:.8mm;direction:ltr}.bento-ref-above{font-size:7.8px;font-style:italic;color:#64748B;line-height:1.2;white-space:nowrap;overflow:visible;text-overflow:ellipsis}.bento-rule{width:100%}.bento-tail-main{display:flex;align-items:center;justify-content:space-between;padding-top:.8mm}.bento-tail-left{display:flex;flex-direction:column;align-items:flex-start;gap:.3mm}.bento-tail-label{font-size:7.2px;letter-spacing:.14em;color:#64748B;font-weight:700}.bento-tail-topic{font-size:9.8px;font-weight:800;color:#1E293B;line-height:1.15}.bento-tail-page{font-size:9.5px;font-weight:700;color:#1E293B;line-height:1.1}.bento-tail-right{display:flex;align-items:center;gap:2.2mm}.bento-tail-identity{display:flex;flex-direction:column;align-items:flex-end;gap:.3mm}.bento-tail-owner{font-size:9.8px;font-weight:800;letter-spacing:.02em}.bento-tail-platform{font-size:7.2px;letter-spacing:.18em;color:#64748B;font-weight:600}.bento-qr-sep{width:1px;height:30px;background:#CBD5E1;margin:0 1.2mm}.bento-qr-box{background:#FFFFFF;padding:2.5px;border-radius:7px;box-shadow:0 2px 8px rgba(0,0,0,.12);border:1px solid #E2E8F0;display:flex;align-items:center;justify-content:center}.bento-qr{width:40px;height:40px;object-fit:contain;display:block}@media print{body{background:#FFF;padding:0}.bento-sheet{width:210mm;height:297mm;overflow:visible;margin:0 auto 14px;background:#FFFFFF;padding:10mm 12mm 8mm;display:flex;flex-direction:column;gap:3mm;box-shadow:0 4px 18px rgba(0,0,0,.12);page-break-after:always}.bento-sheet:last-child{page-break-after:auto}}</style></head><body>${pagesHtml}</body></html>`
```

### Pattern: infographic

```text
lib/section-structure.ts:115:  'at-a-glance': ['at a glance', 'infographic', 'visual overview', 'لمحة', 'إنفوجرافيك', 'نظرة سريعة', 'aperçu visuel', 'infographie'],
lib/section-structure.ts:334:  return h.includes('at a glance') || h.includes('infographic') || heading.includes('لمحة') || heading.includes('إنفوجرافيك') || h.includes('aperçu visuel')
lib/render-document.ts:358:      case 'infographic':
lib/render-document.ts:420:    const textPieces = page.filter((x) => x.kind !== 'figure' && x.kind !== 'diagram' && x.kind !== 'infographic')
lib/render-document.ts:421:    const visualPieces = page.filter((x) => x.kind === 'figure' || x.kind === 'diagram' || x.kind === 'infographic');
lib/render-document.ts:443:    return `<section class="page${isLast ? ' last' : ''}" data-page="${index + 1}" data-total="${pageCount}">${index > 0 ? headerHtml : ''}<div class="stack"><div class="content-flow">${textPieces.map(renderPiece).join('')}${!isLast ? (deepEvidenceMap.get((index % Math.max(1, doc.sections.length)) + 1)?.infographicHtml ?? '') : referencesHtml}</div>${(() => {
lib/visual-bento-renderer.ts:2:import { synthesizeComprehensiveDefinition, renderCreativeTopicInfographic } from './creative-infographics'
```

### Pattern: fallback

```text
lib/pipeline.ts:3:import { localDocument, localOcr, localVerification } from './local-fallback'
lib/pipeline.ts:123:  const fallbackInput = {
lib/pipeline.ts:152:      verification = localVerification(fallbackInput, 'Local verification engine')
lib/pipeline.ts:155:    verification = localVerification(fallbackInput, 'Local verification engine')
lib/pipeline.ts:419:    const fallback = localOcr({ pages: pageImages, language, referenceName: parsed.name })
lib/pipeline.ts:420:    for (const out of fallback.pages) {
lib/render-document.ts:26:import { LIFE_CYCLE_TITLE } from './local-fallback'
lib/render-document.ts:30:export const backgroundForPages = (pages: number, fallback: string) => (isOnePageTarget(pages) ? ONE_PAGE_BACKGROUND : fallback)
lib/local-fallback.ts:45:    local: 'Local fallback',
lib/local-fallback.ts:52:    verdict: 'Local keyword fallback',
lib/local-fallback.ts:200:function denseBody(passages: TextPassage[], fallback: string, targetWords = 500) {
lib/local-fallback.ts:220:  const fallbackText = cleanScientificText(fallback)
lib/local-fallback.ts:221:  if (!parts.length) return fallbackText || fallback
lib/local-fallback.ts:318:    const fallback = firstSentence(seedPassages[takeaways.length % seedPassages.length]?.text ?? '')
lib/local-fallback.ts:319:    takeaways.push(fallback || `${subject || l.overview} ${takeaways.length + 1}`)
components/mabda/workbench.tsx:369:    const fallbackFile = designFile || ref1Pick || ref2Pick
components/mabda/workbench.tsx:370:    if (busy || !fallbackFile) return
components/mabda/workbench.tsx:371:    const activeDesign = designFile || fallbackFile
components/mabda/workbench.tsx:372:    const activeRef1 = includeR1 ? ref1Pick || fallbackFile : fallbackFile
components/mabda/workbench.tsx:374:    const activeSubject = subject.trim().length >= 3 ? subject.trim() : (fallbackFile.name.replace(/\.[^.]+$/, '') || 'Booklet Topic')
components/mabda/workbench.tsx:381:        includeR1 ? loadReference(activeRef1) : Promise.resolve({ pdf: fallbackFile, parsed: subjectRef1 }),
components/mabda/workbench.tsx:382:        activeRef2 ? loadReference(activeRef2) : Promise.resolve({ pdf: fallbackFile, parsed: subjectRef1 }),
components/mabda/workbench.tsx:383:        Promise.resolve({ pdf: fallbackFile, parsed: subjectRef1 }),
```

### Pattern: section

```text
lib/section-structure.ts:223:export function sectionTitle(language: string, id: CanonicalSectionId): string {
lib/section-structure.ts:228:  return CANONICAL_SECTION_ORDER.map((id) => sectionTitle(language, id))
lib/section-structure.ts:234:  const names = [sectionTitle('en', id), sectionTitle('ar', id), sectionTitle('fr', id), ...ALIASES[id]]
lib/section-structure.ts:271: * Maps any model output onto the exact 18 canonical sections in order.
lib/section-structure.ts:275:export function canonicalizeSections<T extends CanonicalizableSection>(sections: T[], language: string, evidenceText = ''): T[] {
lib/section-structure.ts:276:  const source = (Array.isArray(sections) ? sections : []).filter((section) => section && typeof section.heading === 'string')
lib/section-structure.ts:283:    source.forEach((section, position) => {
lib/section-structure.ts:285:      const score = headingScore(section.heading, id)
lib/section-structure.ts:297:  const leftovers = source.map((section, position) => ({ section, position })).filter((entry) => !taken.has(entry.position))
lib/section-structure.ts:299:    if (!assigned[index] && leftovers.length) assigned[index] = leftovers.shift()!.section
lib/section-structure.ts:302:  const usedBodies = new Set(source.map((section) => normalize(section.body ?? '').slice(0, 180)).filter(Boolean))
lib/section-structure.ts:323:      heading: sectionTitle(language, id),
lib/creative-infographics.ts:14:    [doc.lead, doc.subtitle, ...doc.sections.slice(0, 3).map((s) => s.body)].join(' ')
lib/creative-infographics.ts:41:  const r1Sections = doc.sections.filter((s) => s.sources.some((src) => src.reference === 1))
lib/creative-infographics.ts:42:  const activeSections = r1Sections.length >= 3 ? r1Sections : doc.sections
lib/pdf-client.ts:5:import { FIGURE_CANDIDATE_LIMIT } from './section-structure'
lib/pipeline.ts:325:  // Guarantee relevant figures are attached to doc.sections so Figures attached never stays 0/N
lib/pipeline.ts:326:  const totalAttached = doc.sections.reduce((acc, s) => acc + (s.figureIds ? s.figureIds.length : 0), 0);
lib/pipeline.ts:327:  if (totalAttached === 0 && finalFigures.length > 0 && doc.sections.length > 0) {
lib/pipeline.ts:330:    const maxAttach = Math.min(pool.length, doc.sections.length);
lib/pipeline.ts:333:      const sec = doc.sections.at(i % doc.sections.length);
lib/pipeline.ts:340:  if (finalFigures.length > 0 && Array.isArray(doc.sections)) {
lib/pipeline.ts:342:    doc.sections.forEach((sec) => {
lib/pipeline.ts:354:  if (finalFigures.length > 0 && Array.isArray(doc.sections) && doc.sections.length > 0) {
lib/pipeline.ts:355:    const attachedSet = new Set(doc.sections.flatMap((s) => s.figureIds ?? []));
lib/pipeline.ts:359:      for (const sec of doc.sections) {
lib/render-document.ts:159:    const section = doc.sections[index]
lib/render-document.ts:160:    const heading = section ? stripReferenceCodes(section.heading) : index < doc.takeaways.length ? stripReferenceCodes(doc.takeaways[index]) : `${subject || doc.title} ${index + 1}`
lib/render-document.ts:161:    const detail = section ? firstSentence(stripReferenceCodes(section.body)) : stripReferenceCodes(doc.takeaways[index] ?? doc.lead)
lib/render-document.ts:166:  return `<section class="glance" data-kind="glance"><div class="glance-head"><h2>${esc(l.glance)}</h2><p class="glance-kicker">${esc(l.glanceKicker)}</p></div><div class="glance-grid">${cards}</div></section>`
lib/render-document.ts:305:    ? `<section class="refs" data-kind="references"><h2 class="refs-title">${REFERENCES_LABEL}</h2><ol class="refs-list">${referenceEntries
lib/render-document.ts:308:            new Set(doc.sections.flatMap((section) => section.sources.filter((source) => source.reference === entry.reference).map((source) => source.page))),
lib/render-document.ts:312:        .join('')}</ol></section>`
lib/render-document.ts:330:  const numbers = new Map<Piece, { section?: number; figure?: number; listNumbers?: number[] }>()
lib/render-document.ts:331:  let sectionNumber = 0
lib/render-document.ts:336:      if (piece.kind === 'section') numbers.set(piece, { section: ++sectionNumber })
lib/render-document.ts:345:        const contents = doc.sections
lib/render-document.ts:346:          .map((section, index) => `<li><span class="toc-num">${index + 1}</span><span>${text(stripReferenceCodes(section.heading))}</span></li>`)
lib/render-document.ts:354:        return `<header class="cover"><div class="cover-banner"><span class="cover-kind">${esc(productLabel)}</span><span class="cover-class">${text(classification)}</span></div><div class="cover-main"><h1>${text(doc.title)}</h1><section class="overview"><h2>${esc(l.overview)}</h2><p class="lead">${cleanLead ? label(cleanLead) : text(topicTitle)}</p></section><aside class="clinical"><span class="clinical-label">${esc(l.clinical)}</span><p>${text(clinical)}</p></aside><section class="toc"><h2>${esc(l.contents)}</h2><ol>${contents}</ol></section></div></header>`
lib/render-document.ts:360:      case 'section':
lib/render-document.ts:361:        return `<section class="block"><span class="step">${numbers.get(piece)?.section ?? piece.step ?? 1}</span><h2>${text(piece.heading)}</h2>${piece.first ? `<p>${text(piece.first)}</p>` : ''}</section>`
lib/render-document.ts:417:  const scheduledFigs = matchFiguresToUnits(doc.sections.map((s, i) => ({ index: i + 1, heading: s.heading, coreIdea: s.body.slice(0, 180), details: [] })), figures)
lib/render-document.ts:422:    const secPiece = [...textPieces, ...pages.slice(0, index).flat()].reverse().find((tp) => tp.kind === 'section') as { title?: string } | undefined;
lib/render-document.ts:443:    return `<section class="page${isLast ? ' last' : ''}" data-page="${index + 1}" data-total="${pageCount}">${index > 0 ? headerHtml : ''}<div class="stack"><div class="content-flow">${textPieces.map(renderPiece).join('')}${!isLast ? (deepEvidenceMap.get((index % Math.max(1, doc.sections.length)) + 1)?.infographicHtml ?? '') : referencesHtml}</div>${(() => {
lib/render-document.ts:446:  const unitIdx = (index % Math.max(1, doc.sections.length)) + 1;
lib/render-document.ts:453:})()}</div>${footerHtml(index + 1)}</section>`
lib/visual-bento-renderer.ts:59:  const drugFlows = extractStructuredDrugFlow(doc.sections.map((s) => s.body).join(' '))
lib/visual-bento-renderer.ts:64:  const sectionFigsByIndex = new Map<number, Figure[]>();
lib/visual-bento-renderer.ts:65:  doc.sections.forEach((sec, sIdx) => {
lib/visual-bento-renderer.ts:70:      sectionFigsByIndex.set(sIdx + 1, validSecFigs);
lib/visual-bento-renderer.ts:85:    const srcUnit = unified.units.at(unified.units.length % Math.max(1, doc.sections.length))!;
lib/visual-bento-renderer.ts:90:      heading: `${srcUnit.heading} (Part ${Math.ceil(nextIdx / Math.max(1, doc.sections.length))})`,
lib/visual-bento-renderer.ts:118:      const origSecIdx = ((u.index - 1) % Math.max(1, doc.sections.length)) + 1;
lib/visual-bento-renderer.ts:119:      const secCandidate = (sectionFigsByIndex.get(origSecIdx) ?? []).find((f) => !renderedFigIds.has(f.id));
lib/visual-bento-renderer.ts:169:    return `<section class="bento-sheet page" dir="${dir}"><header class="bento-header" style="background:${primary};"><div><div class="bento-kicker">${escapeHtml(modeLabel)}</div><h1 style="text-align:center;width:100%;">${escapeHtml(cleanPageText(input.subject || unified.title))}</h1></div><div class="bento-page-pill">Page ${pageNum} / ${effectivePages} · Figs: ${figures.length}</div></header>${openingBlock}<main class="bento-grid" style="flex:1;align-content:start;margin-bottom:2mm;">${pageIdx === 1 ? drugFlowHtml : ""}${cardsHtml}</main>${closingSynthesis}${footerHtml}</section>`
lib/local-fallback.ts:3:import { canonicalizeSections, canonicalSectionLead, canonicalSectionTitles, CANONICAL_SECTION_ORDER, MAX_FIGURES, SECTION_EVIDENCE_TERMS, sectionTitle, type CanonicalSectionId } from './section-structure'
lib/local-fallback.ts:26:  sectionTitles?: string[]
lib/local-fallback.ts:250:function sectionBody(id: CanonicalSectionId, sentences: string[], used: Set<number>, language: string, takeaways: string[]) {
lib/local-fallback.ts:334:      heading: onePage ? sectionTitle(input.language, id) : titles[index],
lib/local-fallback.ts:335:      body: synthesizeFlowingSectionProse(id, sectionBody(id, evidenceSentences, usedSentences, input.language, takeaways), evidenceSentences, subject),
lib/local-fallback.ts:343:  const sections = [...baseSections]
lib/local-fallback.ts:344:  if (!onePage && tp > sections.length) { const extraNeeded = tp - sections.length
lib/local-fallback.ts:349:      const subTitle = `${subject} — Clinical & Pharmacological Deep Dive (${sections.length + 1})`
lib/local-fallback.ts:350:      sections.push({
lib/local-fallback.ts:369:    sections.forEach((section, index) => {
lib/local-fallback.ts:370:      const score = semanticMatch(`${figure.context} ${section.heading} ${section.body.slice(0, 1200)}`, subjectTerms).score
lib/local-fallback.ts:376:    if (best < 0 && sections.length > 0) { best = sections.findIndex((s) => s.figureIds.length === 0) } if (best >= 0) {
lib/local-fallback.ts:377:      sections[best].figureIds.push(figure.id)
lib/local-fallback.ts:378:      if (!sections[best].sources.some((source) => source.reference === figure.reference && Math.abs(source.page - figure.page) <= 1)) {
lib/local-fallback.ts:379:        sections[best].sources = [...sections[best].sources, { reference: figure.reference as 1 | 2, page: figure.page }]
lib/local-fallback.ts:383:  const usedFigureIds = new Set(sections.flatMap((section) => section.figureIds))
lib/local-fallback.ts:401:    sections: sections.map((section) => ({ ...section, heading: stripReferenceCodes(section.heading), body: stripReferenceCodes(cleanScientificText(section.body)) })),
lib/types.ts:185:  sections: DocSection[]
components/mabda/workbench.tsx:84:    <section className="pointer-events-auto flex flex-col gap-3 rounded-md border bg-card p-3" aria-labelledby="theme-title">
components/mabda/workbench.tsx:118:    </section>
components/mabda/workbench.tsx:667:          <section className="pointer-events-auto flex flex-col gap-3 rounded-md border bg-card p-3" dir="rtl">
components/mabda/workbench.tsx:686:          </section>
components/mabda/workbench.tsx:847:          <section className="flex flex-col gap-3 rounded-lg border bg-card p-4" aria-labelledby="qa-title">
components/mabda/workbench.tsx:875:          </section>
components/mabda/workbench.tsx:879:          <section className="flex flex-col gap-3 rounded-lg border bg-card" aria-labelledby="output-title">
components/mabda/workbench.tsx:933:          </section>
```

### Pattern: relevance

```text
```

### Pattern: score

```text
lib/figure-layout-engine.ts:46:      const score = unitOverlap * 4 + topicOverlap * 2
lib/figure-layout-engine.ts:47:      if (score > bestScore) {
lib/figure-layout-engine.ts:48:        bestScore = score
lib/section-structure.ts:285:      const score = headingScore(section.heading, id)
lib/section-structure.ts:286:      if (score > bestScore) {
lib/section-structure.ts:287:        bestScore = score
lib/pipeline.ts:74:function scorePages(pdf: ParsedPdf, terms: string[], reference: 1 | 2 = 1): ScanResult['ref1Hits'][number][] {
lib/pipeline.ts:81:    let score = matched.length * 10
lib/pipeline.ts:85:        score += 2
lib/pipeline.ts:89:    if ((cleanTerms.length > 0 && score >= 12) || cleanTerms.length === 0) {
lib/pipeline.ts:93:        score: Math.max(1, score),
lib/pipeline.ts:98:  return hits.sort((a, b) => b.score - a.score)
lib/pipeline.ts:110:  const ref1Hits = skipR1 ? [] : scorePages(ref1, keywords)
lib/pipeline.ts:111:  const activeHits = skipR1 && ref2 ? scorePages(ref2, keywords, 2) : ref1Hits
lib/pipeline.ts:115:  const topPassages = (activeHits.length > 0 ? activeHits : activePdf.pages.map((p) => ({ page: p.page, score: 1, matched: [], text: p.text })))
lib/pipeline.ts:231:  const ref1Hits = skipR1 ? [] : (params.step1.ref1Hits.length ? params.step1.ref1Hits : scorePages(ref1, keywords))
lib/pipeline.ts:235:  const ref2Hits = ref2 ? scorePages(ref2, r1ExpandedTerms, 2) : []
lib/pipeline.ts:254:    const r2H = scorePages(rawRef2, r1ExpandedTerms, 2)
lib/pipeline.ts:260:    const r3H = scorePages(rawRef3, r1ExpandedTerms, 2)
lib/pipeline.ts:274:  const ref1Passages = (ref1Hits.length > 0 ? ref1Hits : ref1.pages.map((p) => ({ page: p.page, score: 1, matched: [], text: p.text })))
lib/pipeline.ts:280:    ? (ref2Hits.length > 0 ? ref2Hits : ref2.pages.map((p) => ({ page: p.page, score: 1, matched: [], text: p.text })))
lib/local-fallback.ts:370:      const score = semanticMatch(`${figure.context} ${section.heading} ${section.body.slice(0, 1200)}`, subjectTerms).score
lib/local-fallback.ts:371:      if (score > bestScore) {
lib/local-fallback.ts:372:        bestScore = score
lib/types.ts:136:  score: number
```
