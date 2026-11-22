import { cleanPageText, semanticTerms } from './text'
import type { GeneratedDocument, ThemeColors } from './types'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Analyzes all definitions across R1 & R2 and synthesizes a comprehensive Definition & Scope */
export function synthesizeComprehensiveDefinition(doc: GeneratedDocument, subject: string): string {
  const poolText = cleanPageText(
    [doc.lead, doc.subtitle, ...doc.sections.slice(0, 4).map((s) => s.body), ...doc.takeaways].join(' ')
  )
  const sentences = poolText.split(/(?<=[.!?۔])\s+/).filter((s) => s.length >= 30 && s.length <= 320)
  const topicWords = new Set(semanticTerms(subject || doc.title).map((w) => w.toLowerCase()))

  const defRegex = /\b(is defined as|are defined as|refers to|is a class of|are agents that|are drugs that|is a condition|is characterized by|represents|encompasses|تُعرّف|يُعرّف|هي أدوية|هو دواء|تشمل)\b/i
  const mechRegex = /\b(mechanism|act by|work by|inhibit|block|bind|regulate|reduce|prevent|target|تعمل على|تثبط|تمنع)\b/i
  const scopeRegex = /\b(used for|indicated|treatment|management|prevention|clinical|therapy|تستخدم|علاج|الوقاية)\b/i

  const defSents = sentences.filter((s) => defRegex.test(s) || Array.from(topicWords).some((w) => s.toLowerCase().includes(w)))
  const coreDef = defSents.at(0) ?? sentences.at(0) ?? `${subject} comprises targeted therapeutic agents evaluated across clinical and pharmacological evidence.`
  const mechDef = sentences.find((s) => s !== coreDef && mechRegex.test(s))
  const scopeDef = sentences.find((s) => s !== coreDef && s !== mechDef && scopeRegex.test(s))

  const combined = [coreDef, mechDef, scopeDef]
    .filter((v): v is string => Boolean(v && v.trim().length > 15))
    .map((s) => s.trim().replace(/[.]+$/, ''))
    .join('. ')

  return combined ? `${combined}.` : coreDef
}

/** Generates a creative 4-pillar stepped & iconographic visual overview inspired by editorial infographics */
export function renderCreativeTopicInfographic(
  doc: GeneratedDocument,
  subject: string,
  theme: ThemeColors
): string {
  const p = theme.primary || '#A67C52'
  const s1 = theme.secondary1 || '#218C91'
  const s2 = theme.secondary2 || '#D79A2B'
  const s3 = '#B74646'
  const palette = [p, s3, s1, s2]

  const sec = doc.sections
  const pillars = [
    {
      step: 'STEP 01',
      title: 'Classification & Core',
      desc: cleanPageText(sec.at(0)?.body ?? doc.lead).slice(0, 105),
      icon: '<circle cx="14" cy="14" r="9" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M14 9v5l3 3" stroke="currentColor" stroke-width="2.2" fill="none"/>',
      barH: 22,
    },
    {
      step: 'STEP 02',
      title: 'Mechanism & Pathway',
      desc: cleanPageText(sec.at(1)?.body ?? sec.at(0)?.body ?? '').slice(0, 105),
      icon: '<path d="M5 18l5-6 4 4 8-10" stroke="currentColor" stroke-width="2.2" fill="none"/><circle cx="22" cy="6" r="2.5" fill="currentColor"/>',
      barH: 32,
    },
    {
      step: 'STEP 03',
      title: 'Clinical Indications',
      desc: cleanPageText(sec.at(2)?.body ?? doc.takeaways.at(0) ?? '').slice(0, 105),
      icon: '<rect x="5" y="6" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M14 10v8M10 14h8" stroke="currentColor" stroke-width="2.2"/>',
      barH: 42,
    },
    {
      step: 'STEP 04',
      title: 'Safety & Monitoring',
      desc: cleanPageText(sec.at(3)?.body ?? doc.takeaways.at(1) ?? '').slice(0, 105),
      icon: '<path d="M14 4l9 16H5L14 4z" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M14 10v4M14 17h.01" stroke="currentColor" stroke-width="2.2"/>',
      barH: 52,
    },
  ]

  const colsHtml = pillars
    .map((item, idx) => {
      const col = palette[idx % palette.length]
      return `
        <div style="flex:1;display:flex;flex-direction:column;background:#FFFFFF;border:1px solid #E5DFD5;border-radius:7px;overflow:hidden;box-shadow:0 2px 6px rgba(0,0,0,.04);">
          <div style="background:${col};color:#FFFFFF;padding:1.6mm 2mm;display:flex;justify-content:space-between;align-items:center;">
            <span style="font-size:7.5px;font-weight:800;letter-spacing:.1em;">${item.step}</span>
            <svg width="18" height="18" viewBox="0 0 28 28" style="color:#FFFFFF;">${item.icon}</svg>
          </div>
          <div style="background:#FAF6F0;padding:1.5mm 2mm 0;display:flex;align-items:flex-end;justify-content:center;height:15mm;border-bottom:1px dashed #E2D9CC;">
            <div style="width:72%;height:${item.barH}px;background:linear-gradient(180deg, ${col}, ${col}CC);border-radius:4px 4px 0 0;display:flex;align-items:center;justify-content:center;color:#FFF;font-size:8px;font-weight:800;">0${idx + 1}</div>
          </div>
          <div style="padding:1.8mm 2.2mm;flex:1;display:flex;flex-direction:column;gap:.8mm;">
            <div style="font-size:9.5px;font-weight:800;color:${col};line-height:1.2;">${esc(item.title)}</div>
            <div style="font-size:8.2px;line-height:1.3;color:#3D4043;">${esc(item.desc)}…</div>
          </div>
        </div>`
    })
    .join('')

  return `
    <div style="background:#FAF9F7;border:1px solid #E2D9CC;border-radius:8px;padding:2.2mm 2.6mm;margin:1mm 0;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.6mm;">
        <span style="font-size:8.5px;font-weight:800;letter-spacing:.09em;color:${p};">TOPIC MASTER INFOGRAPHIC · ${esc(subject.toUpperCase())}</span>
        <span style="font-size:7.5px;color:#78716C;font-weight:600;">Synthesized Overview &amp; Therapeutic Pathway</span>
      </div>
      <div style="display:flex;gap:2mm;align-items:stretch;">${colsHtml}</div>
    </div>`
}