import { cleanPageText, semanticTerms } from './text'
import type { GeneratedDocument, ThemeColors } from './types'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function cleanSnippet(raw: string): string {
  return cleanPageText(raw)
    .replace(/^(Definition and clinical scope of the topic\.|The essential facts of the topic at a glance\.|The underlying life cycle or physiological pathway\.|Etiology, causes and predisposing factors\.|ANTIHYPERTENSIVE DRUG CLASSES PHARMACOLOGY)\s*/gi, '')
    .replace(/Classes of cytotoxic drugs[\s\S]*/i, '')
    .replace(/Do not attempt to cardiovert[\s\S]*/i, '')
    .trim()
}

export function synthesizeComprehensiveDefinition(doc: GeneratedDocument, subject: string): string {
  const poolText = cleanSnippet(
    [doc.lead, doc.subtitle, ...doc.sections.slice(0, 4).map((s) => s.body), ...doc.takeaways].join(' ')
  )
  const sentences = poolText.split(/(?<=[.!?۔])\s+/).filter((s) => s.length >= 30 && s.length <= 320)
  const topicWords = new Set(semanticTerms(subject || doc.title).map((w) => w.toLowerCase()))

  const defRegex = /\b(is defined as|are defined as|refers to|is a class of|are agents that|are drugs that|is a condition|is characterized by|represents|encompasses|lower blood pressure|تُعرّف|يُعرّف|هي أدوية|هو دواء|تشمل)\b/i
  const mechRegex = /\b(mechanism|act by|work by|inhibit|block|bind|regulate|reduce|prevent|target|تعمل على|تثبط|تمنع)\b/i
  const scopeRegex = /\b(used for|indicated|treatment|management|prevention|clinical|therapy|first-line|تستخدم|علاج|الوقاية)\b/i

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
  const fallbackPool = [
    cleanSnippet(doc.lead),
    ...doc.takeaways.map(cleanSnippet),
    ...sec.map((s) => cleanSnippet(s.body)),
  ].filter((t) => t.length > 25)

  const pillars = [
    {
      num: '01',
      title: 'Classification & Core',
      desc: (cleanSnippet(sec.at(0)?.body ?? '') || fallbackPool.at(0) || '').slice(0, 115),
      icon: '<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 8v4l2.5 2.5" stroke="currentColor" stroke-width="2.2" fill="none"/>',
    },
    {
      num: '02',
      title: 'Mechanism & Pathway',
      desc: (cleanSnippet(sec.at(1)?.body ?? '') || fallbackPool.at(1) || fallbackPool.at(0) || '').slice(0, 115),
      icon: '<path d="M4 16l4.5-5 3.5 3.5 7-8.5" stroke="currentColor" stroke-width="2.2" fill="none"/><circle cx="19" cy="6" r="2.2" fill="currentColor"/>',
    },
    {
      num: '03',
      title: 'Clinical Indications',
      desc: (cleanSnippet(sec.at(2)?.body ?? '') || fallbackPool.at(2) || fallbackPool.at(0) || '').slice(0, 115),
      icon: '<rect x="4" y="5" width="16" height="14" rx="2.5" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 8.5v7M8.5 12h7" stroke="currentColor" stroke-width="2.2"/>',
    },
    {
      num: '04',
      title: 'Safety & Monitoring',
      desc: (cleanSnippet(sec.at(3)?.body ?? '') || fallbackPool.at(3) || fallbackPool.at(1) || '').slice(0, 115),
      icon: '<path d="M12 3.5l8.5 15h-17L12 3.5z" fill="none" stroke="currentColor" stroke-width="2.2"/><path d="M12 9.5v3.5M12 16h.01" stroke="currentColor" stroke-width="2.2"/>',
    },
  ]

  const colsHtml = pillars
    .map((item, idx) => {
      const col = palette[idx % palette.length]
      return `
        <div style="flex:1;display:flex;flex-direction:column;background:#FFFFFF;border:1px solid #E5DFD5;border-top:3.5px solid ${col};border-radius:7px;padding:1.8mm 2mm;box-shadow:0 2px 5px rgba(0,0,0,.03);">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.2mm;">
            <span style="background:${col};color:#FFFFFF;font-size:8px;font-weight:800;padding:1.5px 6px;border-radius:10px;letter-spacing:.06em;">STEP ${item.num}</span>
            <span style="width:22px;height:22px;border-radius:50%;background:${col}15;color:${col};display:inline-flex;align-items:center;justify-content:center;">
              <svg width="14" height="14" viewBox="0 0 24 24">${item.icon}</svg>
            </span>
          </div>
          <div style="font-size:9.5px;font-weight:800;color:${col};line-height:1.2;margin-bottom:.8mm;">${esc(item.title)}</div>
          <div style="font-size:8px;line-height:1.32;color:#3D4043;">${esc(item.desc)}…</div>
        </div>`
    })
    .join('<div style="display:flex;align-items:center;color:#A67C52;font-weight:900;font-size:11px;">&#10140;</div>')

  return `
    <div style="background:linear-gradient(180deg,#FAF8F5 0%,#F4EFE8 100%);border:1px solid #E2D9CC;border-radius:8px;padding:2mm 2.4mm;margin:1mm 0;">
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1.4mm;">
        <span style="font-size:8.5px;font-weight:800;letter-spacing:.09em;color:${p};">TOPIC MASTER INFOGRAPHIC · ${esc(subject.toUpperCase())}</span>
        <span style="font-size:7.5px;color:#78716C;font-weight:600;">Visual Conceptual Flow</span>
      </div>
      <div style="display:flex;gap:1.2mm;align-items:stretch;">${colsHtml}</div>
    </div>`
}