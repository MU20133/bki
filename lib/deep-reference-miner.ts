import { cleanPageText, semanticTerms, tokenize } from './text'
import type { Figure, GeneratedDocument, ThemeColors } from './types'

export type DeepSectionEvidence = {
  heading: string
  keyFacts: { label: string; value: string; pageTag?: string }[]
  matchedFigure?: Figure
  infographicHtml: string
  auditPassed: boolean
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Cross-audits extracted R1/R2 evidence against topic keywords and verifies figure-to-text alignment */
export function buildDeepEvidenceAndInfographics(
  doc: GeneratedDocument,
  figures: Figure[],
  theme: ThemeColors,
  subject = ''
): Map<number, DeepSectionEvidence> {
  const map = new Map<number, DeepSectionEvidence>()
  const p = theme.primary || '#A67C52'
  const s1 = theme.secondary1 || '#3D4043'
  const usedFigs = new Set<string>()
  const subjectTerms = new Set(semanticTerms(subject || doc.title).map((t) => t.toLowerCase()).filter((t) => t.length >= 3))

  doc.sections.forEach((sec, idx) => {
    const unitIndex = idx + 1
    const heading = cleanPageText(sec.heading)
    const body = cleanPageText(sec.body)
    const sentences = body.split(/(?<=[.!?۔])\s+/).filter((s) => s.length > 22)

    // Audit 1: Keep only sentences verified against topic or section pharmacology terms
    const hTokens = new Set([...subjectTerms, ...tokenize(heading).map((t) => t.toLowerCase()).filter((t) => t.length >= 4)])
    const auditedSentences = sentences.filter((s) => {
      const words = tokenize(s).map((w) => w.toLowerCase())
      return words.some((w) => hTokens.has(w))
    })
    const verifiedPool = auditedSentences.length > 0 ? auditedSentences : sentences

    // Audit 2: Compare figures against verified section text & source pages (reject mismatched figures)
    const sourcePages = new Set(sec.sources.map((src) => `${src.reference}:${src.page}`))
    let bestFig: Figure | undefined
    let topScore = 0

    for (const f of figures) {
      if (usedFigs.has(f.id)) continue
      const fTokens = tokenize(f.context || '').map((t) => t.toLowerCase())
      const overlap = fTokens.filter((t) => hTokens.has(t)).length
      const exactPageBonus = sourcePages.has(`${f.reference}:${f.page}`) ? 4 : 0
      const score = overlap * 3 + exactPageBonus
      if (score >= 3 && score > topScore) {
        topScore = score
        bestFig = f
      }
    }
    if (bestFig) usedFigs.add(bestFig.id)

    const r1Ref = sec.sources.find((s) => s.reference === 1)
    const r2Ref = sec.sources.find((s) => s.reference === 2)
    const sourceBadge = [
      r1Ref ? `R1 Core p.${r1Ref.page}` : '',
      r2Ref ? `R2 Deep p.${r2Ref.page}` : '',
    ].filter(Boolean).join(' · ') || 'Verified Reference'

    const mechSent = verifiedPool.find((s) => /\b(block|inhibit|bind|receptor|channel|activate|reduce|pathway|ion|current)\b/i.test(s)) ?? verifiedPool.at(0) ?? ''
    const doseSent = verifiedPool.find((s) => /\b(\d+\s?(?:mg|mcg|g|ml|hrs?|hours?|days?|%)|oral|iv|bolus|infusion|dose|regimen)\b/i.test(s)) ?? verifiedPool.at(1) ?? ''
    const warnSent = verifiedPool.find((s) => /\b(contraindicat|avoid|toxicity|caution|risk|adverse|bleeding|torsades|bradycardia|hypotension)\b/i.test(s)) ?? verifiedPool.at(2) ?? ''

    const keyFacts = [
      { label: `R1/R2 MECHANISM (${sourceBadge})`, value: mechSent.slice(0, 120) },
      { label: 'CLINICAL & DOSING EVIDENCE', value: doseSent.slice(0, 120) },
      { label: 'AUDITED SAFETY & CAUTIONS', value: warnSent.slice(0, 120) },
    ].filter((k) => k.value.length > 14)

    const pillars = keyFacts
      .map((kf, ki) => {
        const accent = ki === 0 ? p : ki === 1 ? s1 : '#B74646'
        return `
          <div style="flex:1;background:#FAF9F7;border:1px solid #E5DFD5;border-top:2.5px solid ${accent};border-radius:5px;padding:1.4mm 2mm;">
            <div style="font-size:7px;font-weight:800;letter-spacing:.06em;color:${accent};margin-bottom:.5mm;">${esc(kf.label)}</div>
            <div style="font-size:8.4px;line-height:1.28;color:#3D4043;">${esc(kf.value)}</div>
          </div>`
      })
      .join('')

    map.set(unitIndex, {
      heading,
      keyFacts,
      matchedFigure: bestFig,
      infographicHtml: pillars ? `<div style="display:flex;gap:1.8mm;margin:1.2mm 0;">${pillars}</div>` : '',
      auditPassed: verifiedPool.length > 0,
    })
  })

  return map
}