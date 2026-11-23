import { cleanPageText, semanticTerms, tokenize } from './text'

/**
 * MASTER EDITORIAL & DESIGN BLUEPRINT (Saved permanently in tool memory)
 * Synthesizes Model 1 (Comprehensive Structure & Master Infographics)
 * + Model 2 (Topiramate Structured Drug Flow: Class -> Agents -> M.O.A. -> Dosing -> Cautions).
 */
export const MASTER_EDITORIAL_BLUEPRINT = `
<saved_master_blueprint>
1. OPENING SEQUENCE: Always begin with a synthesized "Definition & Scope" combining Reference 1 (R1) core framing with Reference 2 (R2) clinical depth, followed immediately by a Master Concept Infographic summarizing the entire topic.
2. FLOWING SYNTHESIZED PROSE (NO RAW DUMPS): Never paste disconnected handbook fragments or unrelated diseases. Filter strictly for the active topic, then rewrite and weave R1 and R2 facts into cohesive, flowing academic prose without altering scientific accuracy.
3. STRUCTURED DRUG PRESENTATION (MODEL 2 FLOW): Whenever presenting drugs or drug classes, follow a clear clinical sequence: Drug Class -> Specific Agents -> Mechanism of Action (M.O.A.) -> Dosing & Regimens -> Contraindications & Key ADRs.
4. CONCEPT-ANCHORING INFOGRAPHICS: Pair every major clinical concept or drug group with a concise visual infographic block to reinforce retention.
</saved_master_blueprint>
`.trim()

const OFF_TOPIC_NOISE =
  /\b(tuberculosis|mycobacterium|rifampicin|isoniazid|hepatitis [bc]|hbv|hcv|hiv|antiretroviral|lupus|sle|rheumatoid|infliximab|rituximab|tocilizumab|staghorn|lithotripsy|pcnl|ureteric stent|peptic ulcer|dyspepsia|helicobacter|omeprazole|lansoprazole|alzheimer|tau aggregation|fontan|varicella|malaria|schizophrenia|parkinson)\b/i

/** Filters out unrelated handbook diseases and weaves relevant R1+R2 evidence into smooth, flowing prose */
export function synthesizeFlowingSectionProse(
  heading: string,
  r1CoreText: string,
  r2RawSentences: string[],
  subject: string
): string {
  const topicKeywords = new Set(
    semanticTerms(`${subject} ${heading} ${r1CoreText}`)
      .map((w) => w.toLowerCase())
      .filter((w) => w.length >= 4)
  )

  const cleanR1 = cleanPageText(r1CoreText)
    .split(/(?<=[.!?۔])\s+/)
    .filter((s) => s.length > 25 && !OFF_TOPIC_NOISE.test(s))
    .slice(0, 3)

  const relevantR2 = r2RawSentences
    .map((s) => cleanPageText(s))
    .filter((s) => {
      if (s.length < 35 || s.length > 340) return false
      if (OFF_TOPIC_NOISE.test(s)) return false
      const words = tokenize(s).map((w) => w.toLowerCase())
      const matches = words.filter((w) => topicKeywords.has(w)).length
      return matches >= 2
    })

  // Deduplicate and smooth transitions between R1 spine and R2 deep evidence
  const seen = new Set<string>()
  const merged: string[] = []
  for (const sent of [...cleanR1, ...relevantR2]) {
    const sig = sent.toLowerCase().slice(0, 75)
    if (seen.has(sig)) continue
    seen.add(sig)
    const polished = sent.replace(/^[-•*\d.)\s]+/, '').trim()
    if (polished) merged.push(polished.endsWith('.') ? polished : `${polished}.`)
    if (merged.length >= 7) break
  }

  if (merged.length === 0) {
    return `${cleanPageText(r1CoreText)} Clinically, agents within ${subject} require individualized selection based on mechanism of action, hemodynamic or metabolic targets, comorbidity profile, and safety monitoring.`
  }

  // Group into 2 cohesive, flowing paragraphs instead of fragmented pile-ups
  const mid = Math.ceil(merged.length / 2)
  const para1 = merged.slice(0, mid).join(' ')
  const para2 = merged.slice(mid).join(' ')
  return para2 ? `${para1}\n\n${para2}` : para1
}

/** Extracts structured Model-2 style drug cards (Class -> Agents -> M.O.A. -> Dosing -> Cautions) */
export function extractStructuredDrugFlow(text: string): {
  className: string
  agents: string
  moa: string
  dosing: string
  cautions: string
}[] {
  const clean = cleanPageText(text)
  const sents = clean.split(/(?<=[.!?۔])\s+/).filter((s) => !OFF_TOPIC_NOISE.test(s))
  const patterns = [
    { name: 'ACE Inhibitors', rx: /\b(ace[\s-]?inhibitors?|lisinopril|enalapril|ramipril|captopril)\b/i },
    { name: 'Angiotensin Receptor Blockers (ARBs)', rx: /\b(arbs?|angiotensin receptor|losartan|valsartan|candesartan)\b/i },
    { name: 'Calcium Channel Blockers (DHP & Non-DHP)', rx: /\b(calcium channel|dihydropyridine|amlodipine|nifedipine|verapamil|diltiazem)\b/i },
    { name: 'Beta-Adrenergic Blockers', rx: /\b(beta-?blockers?|β-?blockers?|metoprolol|atenolol|bisoprolol|propranolol|carvedilol|labetalol|esmolol)\b/i },
    { name: 'Diuretics (Thiazide, Loop & K⁺-Sparing)', rx: /\b(diuretics?|thiazides?|chlortalidone|hydrochlorothiazide|furosemide|spironolactone|amiloride)\b/i },
    { name: 'Alpha-1 Blockers & Vasodilators', rx: /\b(alpha-?1|prazosin|doxazosin|tamsulosin|nitroprusside|hydralazine|nicardipine)\b/i },
  ]

  return patterns
    .filter((p) => p.rx.test(clean))
    .map((p) => {
      const classSents = sents.filter((s) => p.rx.test(s))
      const agentsMatch = classSents.join(' ').match(/\b(lisinopril|enalapril|ramipril|captopril|losartan|valsartan|candesartan|amlodipine|nifedipine|nicardipine|verapamil|diltiazem|metoprolol|atenolol|bisoprolol|propranolol|carvedilol|labetalol|esmolol|chlortalidone|hydrochlorothiazide|furosemide|spironolactone|amiloride|prazosin|doxazosin|tamsulosin|nitroprusside|hydralazine)\b/gi)
      const agents = agentsMatch ? Array.from(new Set(agentsMatch.map((a) => a.toUpperCase() + a.slice(1).toLowerCase()))).join(', ') : 'See clinical class agents'
      const moa = classSents.find((s) => /\b(block|inhibit|bind|receptor|channel|vasodilat|reduce|slow|reabsorb)\b/i.test(s)) ?? classSents.at(0) ?? ''
      const dosing = classSents.find((s) => /\b(\d+\s?(?:mg|mcg|ml)|po|iv|ivi|24h|od|bd|titrat)\b/i.test(s)) ?? 'Individualized titration per blood pressure and organ response.'
      const cautions = classSents.find((s) => /\b(cough|angioedema|edema|bradycardia|heart block|asthma|pregnancy|fetal|hyperkal|hypokal|contraindicat|avoid|toxicity)\b/i.test(s)) ?? 'Monitor electrolytes, renal function, and hemodynamic response.'
      return {
        className: p.name,
        agents,
        moa: moa.slice(0, 125),
        dosing: dosing.slice(0, 110),
        cautions: cautions.slice(0, 115),
      }
    })
}