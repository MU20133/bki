import { contrastRatio } from './color'
import { canonicalSectionTitles, MAX_FIGURES, MIN_FIGURES, SECTION_COUNT } from './section-structure'
import { MACHINE_PHRASES } from './style-rules'
import { containsQuote, normalize, sentences, tokenize, wordCount } from './text'
import type { RenderAudit } from './audit'
import { renderDocumentHtml } from './render-document'
import { extractReferenceSources } from './reference-sources'
import { clampPageCount } from './types'
import type {
  DesignSpec,
  Figure,
  GeneratedDocument,
  Language,
  ParsedPdf,
  ProductType,
  ScanResult,
  TestResult,
  TestStatus,
  Verification,
} from './types'

export type ComplianceContext = {
  subject: string
  productType: ProductType
  language: Language
  design: DesignSpec
  scan: ScanResult
  verification: Verification
  doc: GeneratedDocument
  figures: Figure[]
  ref1: ParsedPdf
  ref2?: ParsedPdf
  includeR1?: boolean
  targetPages?: number
  audit?: RenderAudit | null
}

type Outcome = [TestStatus, string]
type Check = { category: string; name: string; run: (c: ComplianceContext) => Outcome }

const pass = (detail: string): Outcome => ['pass', detail]
const warn = (detail: string): Outcome => ['warn', detail]
const fail = (detail: string): Outcome => ['fail', detail]
const judge = (ok: boolean, okText: string, badText: string, soft = false): Outcome =>
  ok ? pass(okText) : soft ? warn(badText) : fail(badText)
const r1Disabled = (c: ComplianceContext) => c.includeR1 === false
const notApplicable = (reason: string): Outcome => pass(`Not applicable (${reason})`)

const allText = (d: GeneratedDocument) =>
  [d.title, d.subtitle, d.lead, ...d.sections.flatMap((s) => [s.heading, s.body]), ...d.takeaways].join(' ')
const bodyText = (d: GeneratedDocument) => [d.lead, ...d.sections.map((s) => s.body)].join(' ')
let renderedFor: ComplianceContext | null = null
let renderedHtml = ''
const renderAll = (c: ComplianceContext) => {
  if (renderedFor !== c) {
    renderedFor = c
    renderedHtml = renderDocumentHtml({ doc: c.doc, design: c.design, figures: c.figures, productType: c.productType, language: c.language, ref1Name: c.ref1.name, ref1Sources: r1Disabled(c) ? [] : extractReferenceSources(c.ref1), includeR1: !r1Disabled(c), ...(c.ref2 ? { ref2Name: c.ref2.name, ref2Sources: extractReferenceSources(c.ref2) } : {}), subject: c.subject, targetPages: clampPageCount(c.targetPages) })
  }
  return renderedHtml
}
const renderFooter = renderAll
const hasWord = (haystack: string, word: string) => normalize(haystack).includes(normalize(word))

const WORD_RANGES: Record<ProductType, [number, number]> = {
  brochure: [350, 1500],
  abstract: [180, 700],
  manual: [500, 2000],
  factsheet: [250, 900],
  poster: [250, 1000],
}
const topic: Check[] = [
  { category: 'Topic', name: 'Subject is part of Reference 1', run: (c) => (r1Disabled(c) ? notApplicable('Reference 1 disabled') : judge(c.verification.isPartOfReference, c.verification.verdict, c.verification.verdict)) },
  {
    category: 'Topic',
    name: 'Verification confidence',
    run: (c) => {
      const v = c.verification.confidence
      return v >= 0.7 ? pass(`${Math.round(v * 100)}%`) : v >= 0.5 ? warn(`${Math.round(v * 100)}%`) : fail(`${Math.round(v * 100)}%`)
    },
  },
  { category: 'Topic', name: 'At least two evidence quotes', run: (c) => (r1Disabled(c) ? notApplicable('Reference 1 disabled') : judge(c.verification.evidence.length >= 2, `${c.verification.evidence.length} quotes`, `${c.verification.evidence.length} quote(s)`)) },
  {
    category: 'Topic',
    name: 'Evidence quotes are verbatim in Reference 1',
    run: (c) => {
      if (r1Disabled(c)) return notApplicable('Reference 1 disabled')
      const found = c.verification.evidence.filter((e) => containsQuote(c.ref1, e.quote)).length
      const total = c.verification.evidence.length
      return total === 0 ? fail('No quotes to verify') : judge(found === total, `${found}/${total} located`, `${found}/${total} located`, found / total >= 0.5)
    },
  },
  { category: 'Topic', name: 'Reference 1 keyword coverage ≥ 60%', run: (c) => (r1Disabled(c) ? notApplicable('Reference 1 disabled') : judge(c.scan.ref1Coverage >= 0.6, `${Math.round(c.scan.ref1Coverage * 100)}%`, `${Math.round(c.scan.ref1Coverage * 100)}%`, c.scan.ref1Coverage >= 0.4)) },
  {
    category: 'Topic',
    name: 'Subject named in title or subtitle',
    run: (c) => {
      const words = tokenize(c.subject)
      const head = `${c.doc.title} ${c.doc.subtitle}`
      const hit = words.filter((w) => hasWord(head, w)).length
      return judge(hit > 0, `${hit}/${words.length} subject terms`, 'No subject term in the headline', true)
    },
  },
  {
    category: 'Topic',
    name: 'Subject introduced in the lead',
    run: (c) => {
      const hit = tokenize(c.subject).some((w) => hasWord(c.doc.lead, w))
      return judge(hit, 'Lead names the subject', 'Lead does not name the subject', true)
    },
  },
  { category: 'Topic', name: 'Subject found at page bottoms or in the reference list of Reference 1', run: (c) => { if (r1Disabled(c)) return notApplicable('Reference 1 disabled'); const f = c.scan.footer; return f ? judge(f.pages.length > 0 || f.list, `${f.pages.length} footer page(s)${f.list ? ' + reference list' : ''}`, 'Not found in footers or reference list', true) : warn('Scan unavailable') } },
  {
    category: 'Topic',
    name: 'Main topic carried into the document',
    run: (c) => {
      const words = tokenize(c.verification.mainTopic)
      const hit = words.filter((w) => hasWord(allText(c.doc), w)).length
      return judge(words.length === 0 || hit / words.length >= 0.5, `${hit}/${words.length} terms`, `${hit}/${words.length} terms`, true)
    },
  },
  {
    category: 'Topic',
    name: 'Sub-ideas covered',
    run: (c) => {
      const ideas = c.verification.subIdeas
      const covered = ideas.filter((idea) => tokenize(idea).some((w) => hasWord(bodyText(c.doc), w))).length
      return ideas.length === 0 ? warn('No sub-ideas listed') : judge(covered / ideas.length >= 0.6, `${covered}/${ideas.length} covered`, `${covered}/${ideas.length} covered`, true)
    },
  },
  ...Array.from({ length: 6 }, (_, i): Check => ({
    category: 'Topic',
    name: `Keyword ${i + 1} present in text`,
    run: (c) => {
      const k = c.scan.keywords[i]
      if (!k) return pass('Not applicable')
      return judge(hasWord(allText(c.doc), k), `"${k}" found`, `"${k}" missing`, i > 1)
    },
  })),
]

const expansion: Check[] = [
  {
    category: 'Expansion',
    name: 'Half of sections expanded from Reference 2',
    run: (c) => {
      if (!c.ref2) return pass('Not applicable (single reference)')
      const n = c.doc.sections.filter((s) => s.sources.some((x) => x.reference === 2)).length
      return judge(n / Math.max(1, c.doc.sections.length) >= 0.5, `${n}/${c.doc.sections.length} sections`, `${n}/${c.doc.sections.length} sections`, n > 0)
    },
  },
  { category: 'Expansion', name: 'Reference 1 forms the spine', run: (c) => (r1Disabled(c) ? notApplicable('Reference 1 disabled') : judge(c.doc.sections.some((s) => s.sources.some((x) => x.reference === 1)), 'Reference 1 cited', 'Reference 1 never cited')) },
  {
    category: 'Expansion',
    name: 'Every section is sourced',
    run: (c) => {
      if (r1Disabled(c) && !c.ref2) return notApplicable('subject-only composition')
      const missing = c.doc.sections.filter((s) => s.sources.length === 0).length
      return judge(missing === 0, 'All sections cite a page', `${missing} unsourced section(s)`)
    },
  },
  {
    category: 'Expansion',
    name: 'Cited pages exist',
    run: (c) => {
      const bad = c.doc.sections.flatMap((s) => s.sources).filter((x) => {
        if (x.page < 1) return true
        if (x.reference === 1) return r1Disabled(c) || x.page > c.ref1.pageCount
        return !c.ref2 || x.page > c.ref2.pageCount
      })
      return judge(bad.length === 0, 'All page numbers valid', `${bad.length} invalid page reference(s)`)
    },
  },
  { category: 'Expansion', name: 'Reference 2 evidence provided', run: (c) => (c.ref2 ? judge(c.doc.ref2Evidence.length > 0, `${c.doc.ref2Evidence.length} quotes`, 'No Reference 2 quotes', true) : pass('Not applicable (single reference)')) },
  {
    category: 'Expansion',
    name: 'Reference 2 quotes are verbatim',
    run: (c) => {
      if (!c.ref2) return pass('Not applicable (single reference)')
      const total = c.doc.ref2Evidence.length
      const found = c.doc.ref2Evidence.filter((e) => containsQuote(c.ref2 as ParsedPdf, e.quote)).length
      return total === 0 ? warn('Nothing to verify') : judge(found === total, `${found}/${total} located`, `${found}/${total} located`, found > 0)
    },
  },
  { category: 'Expansion', name: 'Reference 2 keyword coverage ≥ 40%', run: (c) => (c.ref2 ? judge(c.scan.ref2Coverage >= 0.4, `${Math.round(c.scan.ref2Coverage * 100)}%`, `${Math.round(c.scan.ref2Coverage * 100)}%`, c.scan.ref2Coverage >= 0.2) : pass('Not applicable (single reference)')) },
  { category: 'Expansion', name: 'Reference 2 has matching pages', run: (c) => (c.ref2 ? judge(c.scan.ref2Hits.length > 0, `${c.scan.ref2Hits.length} pages matched`, 'No matching pages', true) : pass('Not applicable (single reference)')) },
  {
    category: 'Expansion',
    name: 'Citations drawn from scanned pages',
    run: (c) => {
      if (r1Disabled(c) && !c.ref2) return notApplicable('subject-only composition')
      const scanned = new Set([...(r1Disabled(c) ? [] : c.scan.ref1Hits), ...c.scan.ref2Hits].map((h) => `${h.reference}-${h.page}`))
      const cites = c.doc.sections.flatMap((s) => s.sources)
      const inScan = cites.filter((x) => scanned.has(`${x.reference}-${x.page}`)).length
      return judge(cites.length > 0 && inScan / cites.length >= 0.8, `${inScan}/${cites.length}`, `${inScan}/${cites.length}`, true)
    },
  },
  { category: 'Expansion', name: 'At least three takeaways', run: (c) => judge(c.doc.takeaways.length >= 3, `${c.doc.takeaways.length} takeaways`, `${c.doc.takeaways.length} takeaways`) },
  {
    category: 'Expansion',
    name: 'Both references cited',
    run: (c) => {
      if (r1Disabled(c)) return c.ref2 ? judge(c.doc.sections.some((s) => s.sources.some((x) => x.reference === 2)), 'Reference 2 cited', 'Reference 2 not cited') : notApplicable('subject-only composition')
      const refs = new Set(c.doc.sections.flatMap((s) => s.sources.map((x) => x.reference)))
      return c.ref2 ? judge(refs.has(1) && refs.has(2), 'References 1 and 2', `Only ${[...refs].join(', ') || 'none'}`) : judge(refs.has(1), 'Reference 1 cited', 'Reference 1 not cited')
    },
  },
]

const sectionLength = (i: number): Check => ({
  category: 'Structure',
  name: `Section ${i + 1} length`,
  run: (c) => {
    const s = c.doc.sections[i]
    if (!s) return pass('Not applicable')
    const n = wordCount(s.body)
    const min = (clampPageCount(c.targetPages)) >= 20 ? 150 : 80
    const max = (clampPageCount(c.targetPages)) >= 20 ? 900 : 500
    return judge(n >= min && n <= max, `${n} words`, `${n} words`, n >= Math.floor(min * 0.7) && n <= Math.ceil(max * 1.3))
  },
})

const structure: Check[] = [
  {
    category: 'Structure',
    name: 'Title 3–14 words',
    run: (c) => {
      const n = wordCount(c.doc.title)
      return judge(n >= 3 && n <= 14, `${n} words`, `${n} words`, n > 0)
    },
  },
  { category: 'Structure', name: 'Subtitle present', run: (c) => judge(c.doc.subtitle.trim().length > 0, 'Present', 'Missing', true) },
  {
    category: 'Structure',
    name: 'Lead length',
    run: (c) => {
      const n = wordCount(c.doc.lead)
      const target = clampPageCount(c.targetPages)
      const lo = target >= 20 ? 50 : 40
      const hi = target >= 20 ? 180 : 120
      return judge(n >= lo && n <= hi, `${n} words`, `${n} words`, n >= 25 && n <= hi + 40)
    },
  },
  {
    category: 'Structure',
    name: 'Exactly 18 canonical sections',
    run: (c) => {
      const n = c.doc.sections.length
      return judge(n === SECTION_COUNT, `${n} sections`, `${n} sections (expected ${SECTION_COUNT})`)
    },
  },
  {
    category: 'Structure',
    name: 'Canonical sections in fixed order',
    run: (c) => {
      const expected = canonicalSectionTitles(c.language)
      const wrong = c.doc.sections.map((section, index) => (normalize(section.heading) === normalize(expected[index] ?? '') ? 0 : 1)).reduce<number>((sum, value) => sum + value, 0)
      return judge(wrong === 0, 'All headings match', `${wrong} heading(s) out of order`, true)
    },
  },
  {
    category: 'Structure',
    name: 'Headings are unique',
    run: (c) => {
      const h = c.doc.sections.map((s) => normalize(s.heading))
      return judge(new Set(h).size === h.length, 'Unique', 'Duplicate headings')
    },
  },
  {
    category: 'Structure',
    name: 'Headings ≤ 10 words',
    run: (c) => {
      const long = c.doc.sections.filter((s) => wordCount(s.heading) > 10).length
      return judge(long === 0, 'All concise', `${long} long heading(s)`, true)
    },
  },
  {
    category: 'Structure',
    name: 'No empty sections',
    run: (c) => {
      const empty = c.doc.sections.filter((s) => s.body.trim().length === 0).length
      return judge(empty === 0, 'None empty', `${empty} empty`)
    },
  },
  {
    category: 'Structure',
    name: 'Total length fits product type',
    run: (c) => {
      const [lo, hi] = WORD_RANGES[c.productType]
      const target = clampPageCount(c.targetPages)
      const scaledLo = target >= 20 ? Math.max(lo, target * 260) : lo
      const scaledHi = target >= 20 ? Math.max(hi, target * 520) : hi
      const n = wordCount(bodyText(c.doc))
      return judge(n >= scaledLo && n <= scaledHi, `${n} words (${scaledLo}-${scaledHi})`, `${n} words (${scaledLo}-${scaledHi})`, true)
    },
  },
  {
    category: 'Structure',
    name: 'Takeaways ≤ 22 words each',
    run: (c) => {
      const long = c.doc.takeaways.filter((t) => wordCount(t) > 22).length
      return judge(long === 0, 'All concise', `${long} long takeaway(s)`, true)
    },
  },
  {
    category: 'Structure',
    name: 'No duplicated paragraphs',
    run: (c) => {
      const p = c.doc.sections.map((s) => normalize(s.body))
      return judge(new Set(p).size === p.length, 'All distinct', 'Duplicate bodies')
    },
  },
  ...Array.from({ length: 8 }, (_, i) => sectionLength(i)),
]

const pages: Check[] = [
  {
    category: 'Pages',
    name: 'Exactly the requested page count is rendered',
    run: (c) => {
      const expected = Math.max(1, Math.round(clampPageCount(c.targetPages)))
      const actual = (renderAll(c).match(/data-page="/g) ?? []).length
      return judge(actual === expected, `${actual}/${expected} pages`, `${actual}/${expected} pages`)
    },
  },
  {
    category: 'Pages',
    name: 'No empty fixed A4 sheet',
    run: (c) => {
      const html = renderAll(c)
      const stacks = html.match(/<div class="stack">([\s\S]*?)<\/div><footer class="tail">/g) ?? []
      const empty = stacks.filter((s) => s.replace(/<div class="stack">|<\/div><footer class="tail">/g, '').trim().length === 0).length
      const fallback = empty === 0 ? (html.match(/<div class="stack"><\/div>/g) ?? []).length : empty
      return judge(fallback === 0, 'Every page carries content', `${fallback} empty page(s)`)
    },
  },
  {
    category: 'Pages',
    name: 'Fixed A4 sheets with hard page breaks',
    run: (c) => {
      const html = renderAll(c)
      return judge(/width:210mm;height:297mm/.test(html) && /overflow:hidden/.test(html) && /page-break-after:always/.test(html), 'A4 210mm × 297mm', 'Sheet dimensions or hard breaks missing')
    },
  },
  {
    category: 'Pages',
    name: 'Design type scale is not shrunk at render time',
    run: (c) => judge(!/var\(--scale\)/.test(renderAll(c)), 'M sizes locked', 'Rendered sizes were scaled'),
  },
]

const design: Check[] = [
  {
    category: 'Design',
    name: 'Text on background contrast ≥ 4.5:1',
    run: (c) => {
      const r = contrastRatio(c.design.palette.text, c.design.palette.background)
      return judge(r >= 4.5, `${r.toFixed(2)}:1`, `${r.toFixed(2)}:1`)
    },
  },
  { category: 'Design', name: 'Rendered headings use the design heading font', run: (c) => c.audit ? judge(c.audit.head.toLowerCase() === c.design.headingFont.toLowerCase(), c.audit.head, `${c.audit.head} ≠ ${c.design.headingFont}`) : warn('Render audit pending') },
  { category: 'Design', name: 'Rendered body text uses the design body font', run: (c) => c.audit ? judge(c.audit.body.toLowerCase() === c.design.bodyFont.toLowerCase(), c.audit.body, `${c.audit.body} ≠ ${c.design.bodyFont}`) : warn('Render audit pending') },
  {
    category: 'Design',
    name: 'Fonts detected in source file',
    run: (c) => judge(c.design.detectedFonts.length > 0, c.design.detectedFonts.join(', '), 'Image sample: fonts set manually or by fallback', true),
  },
  {
    category: 'Design',
    name: 'Primary on background contrast ≥ 3:1',
    run: (c) => {
      const r = contrastRatio(c.design.palette.primary, c.design.palette.background)
      return judge(r >= 3, `${r.toFixed(2)}:1`, `${r.toFixed(2)}:1`, true)
    },
  },
  {
    category: 'Design',
    name: 'Accent distinct from primary',
    run: (c) => {
      const r = contrastRatio(c.design.palette.primary, c.design.palette.accent)
      return judge(c.design.palette.primary !== c.design.palette.accent && r >= 1.2, `${r.toFixed(2)}:1`, 'Accent too close to primary', true)
    },
  },
  {
    category: 'Design',
    name: 'Muted text contrast ≥ 3:1',
    run: (c) => {
      const r = contrastRatio(c.design.palette.muted, c.design.palette.background)
      return judge(r >= 3, `${r.toFixed(2)}:1`, `${r.toFixed(2)}:1`, true)
    },
  },
  { category: 'Design', name: 'Footer logo captured from the design sample', run: (c) => judge(Boolean(c.design.footer?.logo), 'Logo copied', 'No logo found in the footer of the sample', true) },
  { category: 'Design', name: 'Footer owner name matches the design sample', run: (c) => { const f = c.design.footer; return judge(Boolean(f?.owner) && f.owner === f.detectedOwner && renderFooter(c).includes('class="tail"'), f?.owner ?? '', f?.owner ? 'Owner name was edited by hand' : 'No owner name found in the sample footer', true) } },
  {
    category: 'Design',
    name: 'Fixed footer and last-page References block match the master template',
    run: (c) => {
      const html = renderAll(c)
      const start = html.lastIndexOf('<footer class="tail">')
      const footer = html.slice(start, html.indexOf('</footer>', start))
      const refs = html.match(/<section class="refs"[^>]*>[\s\S]*?<\/section>/g) ?? []
      const referenceBlock = refs[0] ?? ''
      const lastOnly = refs.length <= 1 && (refs.length === 0 || html.lastIndexOf(referenceBlock) > start)
      const refsOk = refs.length === 0 ? r1Disabled(c) && !c.ref2 : referenceBlock.includes('References') && !/\.(?:pdf|docx?|pptx?)\b/i.test(referenceBlock)
      const referenceLineOk =
        (footer.includes('class="tail-reference"') && footer.includes('Reference:') && !/\.(?:pdf|docx?|pptx?)\b/i.test(footer)) ||
        (r1Disabled(c) && !c.ref2 && !footer.includes('class="tail-reference"'))
      const visible = html.replace(/data:image\/[^"')]+/g, '').replace(/src="[^"]*"/g, '')
      return judge(
        referenceLineOk && footer.includes('class="tail-topic"') && footer.includes('class="tail-page"') && footer.includes('@DRUG_EXPLORATION') && footer.includes('TELEGRAM') && footer.includes('tail-qr') && lastOnly && refsOk && !/\bR[12]\b/i.test(visible),
        'Footer and References complete',
        'Footer or last-page References block does not match the master template',
      )
    },
  },
  { category: 'Design', name: 'Rendered output uses only palette colors', run: (c) => c.audit ? judge(c.audit.off.length === 0, `${c.audit.used.length} colors, all from palette`, `Off-palette: ${c.audit.off.join(', ')}`) : warn('Render audit pending') },
  { category: 'Design', name: 'Rendered sheet fits its width (no overflow)', run: (c) => c.audit ? judge(!c.audit.overflow, 'Fits', 'Content overflows the sheet') : warn('Render audit pending') },
]

const passiveRe = /\b(is|are|was|were|been|being|be)\s+\w+(ed|en)\b/gi
const clicheCheck = (phrase: string): Check => ({
  category: 'Human voice',
  name: `Avoids "${phrase}"`,
  run: (c) => judge(!normalize(allText(c.doc)).includes(normalize(phrase)), 'Not used', 'Found in text', true),
})

const human: Check[] = [
  {
    category: 'Human voice',
    name: 'Average sentence 12–24 words',
    run: (c) => {
      const s = sentences(bodyText(c.doc))
      const avg = s.reduce((a, x) => a + wordCount(x), 0) / Math.max(1, s.length)
      return judge(avg >= 12 && avg <= 24, `${avg.toFixed(1)} words`, `${avg.toFixed(1)} words`, avg >= 9 && avg <= 30)
    },
  },
  {
    category: 'Human voice',
    name: 'Sentence rhythm varies',
    run: (c) => {
      const lens = sentences(bodyText(c.doc)).map(wordCount)
      const mean = lens.reduce((a, b) => a + b, 0) / Math.max(1, lens.length)
      const sd = Math.sqrt(lens.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, lens.length))
      return judge(sd >= 4, `σ = ${sd.toFixed(1)}`, `σ = ${sd.toFixed(1)} (monotone)`, true)
    },
  },
  {
    category: 'Human voice',
    name: 'Varied sentence openers',
    run: (c) => {
      const offenders = c.doc.sections.filter((s) => {
        const counts = new Map<string, number>()
        for (const x of sentences(s.body)) {
          const w = normalize(x).split(' ')[0]
          counts.set(w, (counts.get(w) ?? 0) + 1)
        }
        return [...counts.values()].some((n) => n > 2)
      }).length
      return judge(offenders === 0, 'Varied', `${offenders} section(s) repeat openers`, true)
    },
  },
  { category: 'Human voice', name: 'No bullet fragments in prose', run: (c) => judge(!/(^|\n)\s*[-•*]\s/.test(bodyText(c.doc)), 'Connected prose', 'Bullets found', true) },
  {
    category: 'Human voice',
    name: 'No meta commentary',
    run: (c) => judge(!/\b(this (brochure|document|manual|abstract|poster|fact sheet) (will|aims|is designed))\b/i.test(allText(c.doc)), 'None', 'Meta commentary found', true),
  },
  {
    category: 'Human voice',
    name: 'Passive voice under 25%',
    run: (c) => {
      if (c.language !== 'en') return pass('Not applicable for this language')
      const s = sentences(bodyText(c.doc))
      const passive = s.filter((x) => new RegExp(passiveRe.source, 'i').test(x)).length
      const ratio = passive / Math.max(1, s.length)
      return judge(ratio < 0.25, `${Math.round(ratio * 100)}%`, `${Math.round(ratio * 100)}%`, ratio < 0.4)
    },
  },
  {
    category: 'Human voice',
    name: 'No sentence over 40 words',
    run: (c) => {
      const long = sentences(bodyText(c.doc)).filter((s) => wordCount(s) > 40).length
      return judge(long === 0, 'None', `${long} long sentence(s)`, long <= 2)
    },
  },
  {
    category: 'Human voice',
    name: 'No repetitive phrasing',
    run: (c) => {
      const words = normalize(bodyText(c.doc)).split(' ')
      const grams = new Map<string, number>()
      for (let i = 0; i + 4 <= words.length; i++) {
        const g = words.slice(i, i + 4).join(' ')
        grams.set(g, (grams.get(g) ?? 0) + 1)
      }
      const worst = Math.max(0, ...grams.values())
      return judge(worst <= 3, `Max repeat ${worst}`, `A phrase repeats ${worst} times`, true)
    },
  },
  ...MACHINE_PHRASES.map(clicheCheck),
]

const illustrations: Check[] = [
  { category: 'Illustrations', name: 'Figures extracted from references', run: (c) => judge(c.figures.length > 0, `${c.figures.length} figures`, 'No embedded figures found on matching pages', true) },
  {
    category: 'Illustrations',
    name: `Selected figures ${MIN_FIGURES}-${MAX_FIGURES}`,
    run: (c) => {
      const used = new Set(c.doc.sections.flatMap((section) => section.figureIds))
      const n = used.size
      return judge(n >= MIN_FIGURES && n <= MAX_FIGURES, `${n} relevant figures`, `${n} figures (expected ${MIN_FIGURES}-${MAX_FIGURES})`, true)
    },
  },
  {
    category: 'Illustrations',
    name: 'Attached figures exist',
    run: (c) => {
      const ids = new Set(c.figures.map((f) => f.id))
      const bad = c.doc.sections.flatMap((s) => s.figureIds).filter((id) => !ids.has(id)).length
      return judge(bad === 0, 'All IDs valid', `${bad} unknown figure ID(s)`)
    },
  },
  {
    category: 'Illustrations',
    name: 'Every attached figure has a caption',
    run: (c) => {
      const used = c.doc.sections.flatMap((s) => s.figureIds)
      const missing = used.filter((id) => !c.doc.figureCaptions.find((f) => f.id === id)?.caption).length
      return judge(missing === 0, `${used.length} captioned`, `${missing} uncaptioned`)
    },
  },
  {
    category: 'Illustrations',
    name: 'Every attached figure has alt text',
    run: (c) => {
      const used = c.doc.sections.flatMap((s) => s.figureIds)
      const missing = used.filter((id) => !c.doc.figureCaptions.find((f) => f.id === id)?.alt).length
      return judge(missing === 0, 'Accessible', `${missing} without alt text`)
    },
  },
  {
    category: 'Illustrations',
    name: 'No figure used twice',
    run: (c) => {
      const used = c.doc.sections.flatMap((s) => s.figureIds)
      return judge(new Set(used).size === used.length, 'Unique placement', 'Figure repeated', true)
    },
  },
  {
    category: 'Illustrations',
    name: 'Most related figures attached',
    run: (c) => {
      if (c.figures.length === 0) return pass('Not applicable')
      const used = new Set(c.doc.sections.flatMap((s) => s.figureIds))
      const ratio = used.size / c.figures.length
      return judge(ratio >= 0.5, `${used.size}/${c.figures.length}`, `${used.size}/${c.figures.length}`, true)
    },
  },
  {
    category: 'Illustrations',
    name: 'Captions ≤ 40 words',
    run: (c) => {
      const long = c.doc.figureCaptions.filter((f) => wordCount(f.caption) > 40).length
      return judge(long === 0, 'Concise', `${long} long caption(s)`, true)
    },
  },
  {
    category: 'Illustrations',
    name: 'Reference 2 illustrations included',
    run: (c) => {
      const r2 = c.figures.filter((f) => f.reference === 2)
      if (r2.length === 0) return pass('None available')
      const used = new Set(c.doc.sections.flatMap((s) => s.figureIds))
      return judge(r2.some((f) => used.has(f.id)), 'Included', 'Reference 2 figures unused', true)
    },
  },
  {
    category: 'Illustrations',
    name: 'Figure resolution ≥ 300 px',
    run: (c) => {
      const low = c.figures.filter((f) => f.width < 300).length
      return judge(low === 0, 'Print-ready', `${low} low-resolution figure(s)`, true)
    },
  },
  {
    category: 'Illustrations',
    name: 'Figures placed with their source pages',
    run: (c) => {
      const placed = c.doc.sections.flatMap((s) =>
        s.figureIds.map((id) => {
          const f = c.figures.find((x) => x.id === id)
          return f ? s.sources.some((x) => x.reference === f.reference && Math.abs(x.page - f.page) <= 1) : false
        }),
      )
      const ok = placed.filter(Boolean).length
      return placed.length === 0 ? pass('Not applicable') : judge(ok === placed.length, `${ok}/${placed.length}`, `${ok}/${placed.length}`, true)
    },
  },
]

function interleave(groups: Check[][]) {
  const out: Check[] = []
  const max = Math.max(...groups.map((g) => g.length))
  for (let i = 0; i < max; i++) for (const g of groups) if (g[i]) out.push(g[i])
  return out
}

const numbering: Check[] = [
  {
    category: 'Pages',
    name: 'Footer page numbers are simple sequential digits',
    run: (c) => {
      const found = [...renderAll(c).matchAll(/<span class="tail-page">(\d+)<\/span>/g)].map((m) => Number(m[1]))
      const expected = Math.max(1, Math.round(clampPageCount(c.targetPages)))
      const ok = found.length === expected && found.every((n, i) => n === i + 1)
      return judge(ok, `${found.length} numbered pages`, `${found.length} numbered pages`)
    },
  },
  {
    category: 'Structure',
    name: 'Headings, figures and list items are numbered without repeats',
    run: (c) => {
      const html = renderAll(c)
      const steps = [...html.matchAll(/<span class="step">(\d+)<\/span>/g)].map((m) => Number(m[1]))
      const figures = [...html.matchAll(/<span class="fig-id">Figure (\d+)<\/span>/g)].map((m) => Number(m[1]))
      const items = [...html.matchAll(/<span class="li-num">(\d+)\./g)].map((m) => Number(m[1]))
      const sequential = (values: number[]) => values.every((v, i) => v === i + 1)
      const ok = sequential(steps) && sequential(figures) && sequential(items)
      return judge(ok, `${steps.length}/${figures.length}/${items.length} numbered`, 'Numbering repeats or skips a value', true)
    },
  },
]

export const ALL_CHECKS = interleave([pages, topic, design, expansion, structure, illustrations, human, numbering])

export function runCompliance(ctx: ComplianceContext, count: number): TestResult[] {
  return ALL_CHECKS.slice(0, count).map((check, i) => {
    let outcome: Outcome
    try {
      outcome = check.run(ctx)
    } catch (e) {
      outcome = fail(e instanceof Error ? e.message : 'Check crashed')
    }
    return {
      id: `T${String(i + 1).padStart(3, '0')}`,
      category: check.category,
      name: check.name,
      status: outcome[0] === 'pass' && /^(Not applicable|None available)/.test(outcome[1]) ? 'na' : outcome[0],
      detail: outcome[1],
    }
  })
}
