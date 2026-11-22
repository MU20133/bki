import { cleanPageText, tokenize } from './text'
import type { Figure, GeneratedDocument, ThemeColors } from './types'

export type DeepSectionEvidence = {
  heading: string
  keyFacts: { label: string; value: string; pageTag?: string }[]
  matchedFigure?: Figure
  infographicHtml: string
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Deep-mines scientific facts (doses, mechanisms, trials, warnings) per heading and pairs matching figures */
export function buildDeepEvidenceAndInfographics(
  doc: GeneratedDocument,
  figures: Figure[],
  theme: ThemeColors
): Map<number, DeepSectionEvidence> {
  const map = new Map<number, DeepSectionEvidence>()
  const p = theme.primary || '#A67C52'
  const s1 = theme.secondary1 || '#3D4043'
  const s2 = theme.secondary2 || '#C59B6D'
  const usedFigs = new Set<string>()

  doc.sections.forEach((sec, idx) => {
    const unitIndex = idx + 1
    const heading = cleanPageText(sec.heading)
    const body = cleanPageText(sec.body)
    const sentences = body.split(/(?<=[.!?۔])\s+/).filter((s) => s.length > 22)
    const hTokens = new Set(tokenize(heading).map((t) => t.toLowerCase()).filter((t) => t.length >= 4))

    // 1. Pair the closest figure from the exact same page or matching scientific context
    const sourcePages = new Set(sec.sources.map((src) => src.page))
    let bestFig = figures.find((f) => !usedFigs.has(f.id) && sourcePages.has(f.page))
    if (!bestFig) {
      let topScore = 0
      for (const f of figures) {
        if (usedFigs.has(f.id)) continue
        const fTokens = tokenize(f.context || '').map((t) => t.toLowerCase())
        const overlap = fTokens.filter((t) => hTokens.has(t)).length
        if (overlap > topScore) {
          topScore = overlap
          bestFig = f
        }
      }
    }
    if (bestFig) usedFigs.add(bestFig.id)

    // 2. Extract structured clinical highlights (Mechanism / Dosing / Clinical Evidence / Safety)
    const pageRef = sec.sources.at(0) ? `Ref ${sec.sources.at(0)!.reference} · p.${sec.sources.at(0)!.page}` : undefined
    const mechSent = sentences.find((s) => /\b(block|inhibit|bind|receptor|channel|activate|reduce|pathway|ion|current)\b/i.test(s)) ?? sentences.at(0) ?? ''
    const doseSent = sentences.find((s) => /\b(\d+\s?(?:mg|mcg|g|ml|hrs?|hours?|days?|%)|oral|iv|bolus|infusion|dose|regimen)\b/i.test(s)) ?? sentences.at(1) ?? ''
    const warnSent = sentences.find((s) => /\b(contraindicat|avoid|toxicity|caution|risk|adverse|bleeding|torsades|bradycardia|hypotension)\b/i.test(s)) ?? sentences.at(2) ?? ''

    const keyFacts = [
      { label: 'MECHANISM & TARGET', value: mechSent.slice(0, 115), pageTag: pageRef },
      { label: 'CLINICAL & DOSING DATA', value: doseSent.slice(0, 115), pageTag: pageRef },
      { label: 'SAFETY & PRECAUTIONS', value: warnSent.slice(0, 115), pageTag: pageRef },
    ].filter((k) => k.value.length > 12)

    // 3. Build a clean 3-pillar visual infographic strip for the important points of this section
    const pillars = keyFacts
      .map((kf, ki) => {
        const accent = ki === 0 ? p : ki === 1 ? s1 : '#B74646'
        return `
          <div style="flex:1;background:#FAF9F7;border:1px solid #E5DFD5;border-top:2.5px solid ${accent};border-radius:5px;padding:1.4mm 2mm;">
            <div style="font-size:7.2px;font-weight:800;letter-spacing:.08em;color:${accent};margin-bottom:.5mm;">${esc(kf.label)}</div>
            <div style="font-size:8.4px;line-height:1.28;color:#3D4043;">${esc(kf.value)}</div>
          </div>`
      })
      .join('')

    const infographicHtml = pillars
      ? `<div style="display:flex;gap:1.8mm;margin:1.2mm 0;">${pillars}</div>`
      : ''

    map.set(unitIndex, {
      heading,
      keyFacts,
      matchedFigure: bestFig,
      infographicHtml,
    })
  })

  return map
}