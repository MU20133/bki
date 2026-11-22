import { z } from 'zod'
import { extractLifeCycle, localDocument } from '@/lib/local-fallback'
import { generateOllamaJson, ollamaTextModel } from '@/lib/ollama'
import { stripReferenceCodes } from '@/lib/reference-codes'
import { cleanReferenceLine, PRIMARY_ACADEMIC_REFERENCE } from '@/lib/reference-sources'
import { canonicalizeSections, canonicalSectionTitles, FIGURE_CANDIDATE_LIMIT, MAX_FIGURES, MIN_FIGURES, SECTION_COUNT } from '@/lib/section-structure'
import { HUMAN_STYLE_RULES, PRODUCT_GUIDANCE } from '@/lib/style-rules'
import { cleanScientificText, rankRelevantFigures, semanticTerms } from '@/lib/text'
import { clampPageCount, TARGET_PAGE_MAX } from '@/lib/types'

export const maxDuration = 300
export const runtime = 'nodejs'

const pageCountSchema = z.coerce
  .number()
  .int()
  .catch(1)
  .transform(clampPageCount)
const passage = z.object({
  page: z.coerce.number().int().positive().catch(1),
  text: z.coerce.string().max(6000).catch(''),
})

const requestSchema = z.object({
  subject: z.coerce.string().max(300).catch(''),
  productType: z.coerce.string().max(40).catch('brochure'),
  language: z.coerce.string().max(5).catch('en'),
  targetPages: pageCountSchema,
  pageCount: pageCountSchema,
  theme: z.object({ primary: z.string().catch(''), secondary1: z.string().catch(''), secondary2: z.string().catch('') }).catch({ primary: '', secondary1: '', secondary2: '' }).optional(),
  includeR1: z.boolean().catch(true).optional(),
  mainTopic: z.coerce.string().max(500).catch(''),
  subIdeas: z.array(z.coerce.string().max(300)).max(20).catch([]),
  sectionTitles: z.array(z.coerce.string().max(400)).max(30).catch([]),
  ref1Name: z.coerce.string().max(300).catch(''),
  ref1Sources: z.array(z.coerce.string().max(400)).max(10).catch([]),
  ref2Name: z.coerce.string().max(300).catch('').optional(),
  ref2Sources: z.array(z.coerce.string().max(400)).max(10).catch([]),
  ref1Passages: z.array(passage).max(40).catch([]),
  ref2Passages: z.array(passage).max(40).catch([]).optional(),
  figures: z
    .array(
      z.object({
        id: z.coerce.string().max(40).catch(''),
        reference: z.coerce.number().int().catch(1),
        page: z.coerce.number().int().catch(1),
        context: z.coerce.string().max(800).catch(''),
      }),
    )
    .max(FIGURE_CANDIDATE_LIMIT)
    .catch([]),
})

const documentSchema = z.object({
  title: z.string(),
  subtitle: z.string(),
  lead: z.string().describe('Opening paragraph of 80-140 words that introduces the topic before the visual overview.'),
  sections: z
    .array(
      z.object({
        heading: z.string(),
        body: z.string().describe('Multiple connected paragraphs totaling 450-550 words of dense, evidence-based prose for one A4 page.'),
        sources: z.array(z.object({ reference: z.union([z.literal(1), z.literal(2)]), page: z.number().int() })),
        figureIds: z.array(z.string()).describe('IDs of figures, diagrams, tables, charts or flowcharts that illustrate this section. Each figure used at most once.'),
      }),
    )
    .min(3)
    .max(SECTION_COUNT + 12),
  takeaways: z.array(z.string()).min(3).max(30),
  figureCaptions: z.array(z.object({ id: z.string(), caption: z.string(), alt: z.string() })),
  ref2Evidence: z
    .array(z.object({ page: z.number().int(), quote: z.string().describe('Verbatim sentence from a Reference 2 passage when available.') }))
    .max(20),
})

export async function POST(req: Request) {
  let body: unknown
  try {
    body = await req.json()
  } catch {
    body = {}
  }
  const parsed = requestSchema.safeParse(body)
  if (!parsed.success) {
    return Response.json({ error: 'Invalid request', issues: parsed.error.issues }, { status: 400 })
  }
  const d = parsed.data
  const fmt = (list: { page: number; text: string }[]) => list.map((p) => `--- Page ${p.page} ---\n${p.text}`).join('\n\n')
  const clean = (list: { page: number; text: string }[]) =>
    list.map((p) => ({ page: p.page, text: cleanScientificText(p.text) })).filter((p) => p.text.length > 0)
  const skipR1 = d.includeR1 === false
  const ref1Passages = skipR1 ? [] : clean(d.ref1Passages)
  const ref2Passages = clean(d.ref2Passages ?? [])
  const hasRef2 = Boolean(d.ref2Name) && ref2Passages.length > 0
  const subject = cleanScientificText(d.subject || d.mainTopic) || 'Booklet Topic'
  const mainTopic = cleanScientificText(d.mainTopic || subject) || subject
  const subIdeas = d.subIdeas.map(cleanScientificText).filter(Boolean)
  const sectionTitles = d.sectionTitles.map(cleanScientificText).filter(Boolean)
  const scholarlyLabel = (sources: string[], fallback: string) =>
    cleanReferenceLine(sources).replace(/^Reference:\s*/i, '').trim() || fallback
  const ref1Label = skipR1 ? subject : scholarlyLabel(d.ref1Sources, PRIMARY_ACADEMIC_REFERENCE)
  const ref2Label = scholarlyLabel(d.ref2Sources, 'Additional scholarly source')
  const subjectTerms = semanticTerms(subject, mainTopic, subIdeas)
  const relevantFigures = rankRelevantFigures(
    d.figures
      .filter((f) => !skipR1 || f.reference !== 1)
      .map((f) => ({ ...f, context: cleanScientificText(f.context) })),
    subjectTerms,
    MAX_FIGURES,
  )

  const targetPages = clampPageCount(d.pageCount ?? d.targetPages ?? 1)
  const onePage = targetPages === 1
  const avgFiguresPerPage = Math.min(1.5, relevantFigures.length / Math.max(1, targetPages))
  // A4 capacity ~560 words; subtract 140 words per figure/infographic block to prevent overflow or whitespace
  const netWordsPerPage = Math.max(260, Math.round(560 - avgFiguresPerPage * 140 - 75))
  const netCharsPerPage = netWordsPerPage * 6

  try {
    const bodyPages = Math.max(1, targetPages - 1)
    const titles = canonicalSectionTitles(d.language)
    const canonicalList = titles.map((title, i) => `${i + 1}. ${title}`).join('\n')
    const languageRule = `Analyse and search the sources only in English. Write the finished booklet 100% in ${d.language === 'ar' ? 'precise Modern Standard Arabic' : d.language === 'fr' ? 'French' : 'English'}: never mix languages inside a sentence, and keep every field of the JSON in the same language.`
    const lifeCycleRule = `Section 3 (${titles[2]}) must describe the life cycle or physiological pathway as ordered, connected steps: vector, intermediate host, definitive host, infective stage, diagnostic stage and transmission route with clear directionality (e.g. "human -> mosquito -> human") when the topic supports it.`
    const citationRule = `Cite only the single primary scholarly pharmacology source for important clinical facts, never the uploaded file name. Never mention or cite the Oxford Handbook of Clinical Medicine, any handbook, Wilkinson, OUP or any secondary handbook; their content may inform the prose but is never a reference. Never print R1/R2 badges, fallback notices or a References section: the renderer places the one reference above the footer of the last page.`
    const multiPageRule = `The renderer owns the master layout: page 1 is the cover, overview, clinical takeaway and contents; page 2 is the eight-card visual infographic; every later sheet is a fixed A4 text page. Return EXACTLY ${SECTION_COUNT} sections in EXACTLY the numbered order below, using the exact heading strings. Never rename, merge, skip, reorder or add a section.
${canonicalList}
Write concise, dense, evidence-based prose with short points and print-ready tables: 450-550 words per A4 page, roughly 25-30 lines per page, at most 5 sentences per paragraph, never repeat a sentence, idea, table row or quiz item across sections, no filler, no title pages, author lists or reference tables of contents. The booklet must never exceed ${TARGET_PAGE_MAX} A4 pages. Section 2 is an infographic-ready summary; Section 3 gives connected cycle/pathway steps; Section 7 reads as an organised drug table; Section 11 is a clear caution box; Section 13 pairs a table with a dangerous-interaction warning; Section 14 states what is measured, timing and target range; Section 15 covers pregnancy, lactation, older adults, renal and hepatic impairment; Section 17 contains focused key points, critical red flags and a one-line clinical takeaway; Section 18 contains exactly 10 multiple-choice questions, each with the correct answer and a short explanation. ${citationRule} ${lifeCycleRule} The total page count must stay exactly ${targetPages}.`
    const onePageRule = `The renderer uses the fixed one-page A4 Antiplatelet-style template: two shaded columns containing four and three compact cards, a clinical takeaway band and a dense Knowledge section. Return 5 or 6 sections with short topic-specific headings, not the 18-section booklet list. Each section body must be 120-180 words of connected, evidence-based prose; together they must fill one A4 sheet without large blank areas or overflow. Write one concise lead of 80-120 words, 6-8 short takeaways and a one-line clinical takeaway. Do not produce figure IDs, tables, quizzes, cover pages, contents, a References section, R1/R2 badges or fallback notices. ${citationRule} The output must fit exactly one A4 page.`
    const pageRule = onePage ? onePageRule : multiPageRule
    const figureRule = skipR1
      ? `Use ${MIN_FIGURES}-${MAX_FIGURES} figure IDs from the AVAILABLE FIGURES list (Reference 2 only, already semantically ranked; fewer only when fewer genuinely relevant figures exist). Each figure must be genuinely about the subject; reject unrelated, decorative, header/footer and repeated images. Attach each figure at most once to the single section whose heading and prose it illustrates, with a clear caption and alt text.`
      : `Use ${MIN_FIGURES}-${MAX_FIGURES} figure IDs from the AVAILABLE FIGURES list (Reference 1 and Reference 2, already semantically ranked; fewer only when fewer genuinely relevant figures exist). Each figure must be genuinely about the subject; reject unrelated, decorative, header/footer and repeated images. Attach each figure at most once to the single section whose heading and prose it illustrates, with a clear caption and alt text.`
    const task = skipR1
      ? hasRef2
        ? `1. Take the main topic from the subject "${mainTopic}" as the spine of the document. Reference 1 is disabled and must not be read, cited or implied.
   2. Expand each idea and sub-idea in detail using ONLY Reference 2 (${ref2Label}): add depth, data, mechanisms, comparisons and applications it provides. Record the Reference 2 pages you draw from in the sources field.
   3. ${figureRule}
   4. ${pageRule}
   5. Rewrite everything in a natural human voice.`
        : `1. Take the main topic from the subject "${mainTopic}" as the spine of the document. Reference 1 is disabled and must not be read, cited or implied.
   2. Expand each idea and sub-idea in detail using only the stated subject and sub-ideas; do not invent facts or cite Reference 1.
   3. ${figureRule}
   4. ${pageRule}
   5. Rewrite everything in a natural human voice.`
      : hasRef2
        ? `1. Take the main topic from Reference 1 (${ref1Label}) as the spine of the document and follow its structure/format for the output.
   2. Expand each idea and sub-idea in detail using Reference 2 (${ref2Label}): add depth, data, mechanisms, comparisons and applications it provides. Follow the structure/format of Reference 1 and record the pages you draw from in the sources field.
   3. ${figureRule}
   4. ${pageRule}
   5. Rewrite everything in a natural human voice.`
        : `1. Take the main topic from Reference 1 (${ref1Label}) as the spine and follow its structure/format for the output.
   2. Expand each idea and sub-idea in detail using the supplied Reference 1 passages: add depth, explanations, mechanisms, data and implications.
   3. ${figureRule}
   4. ${pageRule}
   5. Rewrite everything in a natural human voice.`

    const output = await generateOllamaJson({
      schema: documentSchema,
      model: ollamaTextModel(),
      timeoutMs: 120000,
      numPredict: 16384,
      system: `<role>Senior Clinical Pharmacology Editor</role><rules>1. Extract concrete drug names, drug classes, mechanisms, doses, and contraindications strictly from REFERENCE PASSAGES. 2. Reject unrelated disease snippets. 3. Never write generic filler without drug names or clinical figures.</rules> You never invent facts: every claim must come from the supplied passages, and each section lists the reference pages it draws from. Never write uploaded file names as academic references; use only the single primary scholarly source named in the prompt. The Oxford Handbook of Clinical Medicine, every other handbook, Wilkinson and OUP are content aids only and must never appear as a citation or attribution. ${languageRule} Return only JSON matching the required schema.\n\n${HUMAN_STYLE_RULES}`,
      prompt: `Product: ${d.productType}
Guidance: ${PRODUCT_GUIDANCE[d.productType] ?? PRODUCT_GUIDANCE.brochure}
Write everything in language code: ${d.language}
${languageRule}
Subject requested by the user: "${subject}"
Main topic: "${mainTopic}"${skipR1 ? ' (from the subject only; Reference 1 is disabled)' : ' as framed by Reference 1'}
Sub-ideas: ${subIdeas.join('; ') || 'none listed'}
Canonical section titles (English, for semantic figure placement): ${sectionTitles.join('; ') || mainTopic}
${onePage ? `OUTPUT SHAPE: 5-6 short, topic-specific sections with 120-180 words each, one concise lead, 6-8 short takeaways and a one-line clinical takeaway.` : `REQUIRED OUTPUT HEADINGS IN ORDER (${SECTION_COUNT} sections)
${canonicalList}`}
Target page count (A4): exactly ${targetPages} pages, never more than ${TARGET_PAGE_MAX}. ${onePage ? `Fill the single fixed A4 sheet completely with balanced, dense prose; do not generate figures, tables, quizzes, cover or contents pages, and never overflow to a second page.` : `The renderer reserves page 1 for the cover/overview/contents and page 2 for the visual infographic; fill the other ${bodyPages} pages with dense, publication-ready prose totaling roughly ${netWordsPerPage}-${netWordsPerPage + 60} words (~${netCharsPerPage} chars) per page after deducting space for ${relevantFigures.length} figures and generated infographics, at most 5 sentences per paragraph, so they reach about 95% fill without large gaps.`} ZERO BLANK PAGES AUDIT: Every single page (1 to ${targetPages}) MUST contain ~${netWordsPerPage} words of dense R1+R2 scientific text alongside its paired figure/infographic. Never leave trailing empty pages, never repeat a sentence, and verify that extracted figures match the page topic. Expand every idea and sub-idea thoroughly while staying factual to the passages.

TASK
${task}

REFERENCE 1 PASSAGES${skipR1 ? ' (disabled, not supplied)' : ` (${ref1Label})`}
${skipR1 ? '(none)' : fmt(ref1Passages)}

REFERENCE 2 PASSAGES${hasRef2 ? ` (${ref2Label})` : ' (optional, not provided)'}
${hasRef2 ? fmt(ref2Passages) : '(none provided)'}

AVAILABLE FIGURES (semantically ranked, at most ${MAX_FIGURES}; use only these, reject all unrelated images)
${relevantFigures.map((f) => `${f.id} (${f.reference === 1 ? 'Primary source' : 'Expansion source'}, page ${f.page}) nearby text: ${f.context}`).join('\n') || '(none)'}`,
    })
    const allowed = new Set(relevantFigures.map((f) => f.id))
    const evidenceText = [...ref1Passages, ...ref2Passages].map((passage) => passage.text).join('\n\n')
    const rawSections = onePage
      ? output.sections.slice(0, 6).map((section) => ({ ...section, heading: stripReferenceCodes(cleanScientificText(section.heading)) }))
      : canonicalizeSections(output.sections, d.language, evidenceText)
    const sections = rawSections.map((section) => ({
      ...section,
      body: stripReferenceCodes(cleanScientificText(section.body)),
      sources: skipR1 ? section.sources.filter((source) => source.reference === 2) : section.sources,
      figureIds: [...new Set(section.figureIds.filter((id) => allowed.has(id)))],
    }))
    const usedIds = new Set<string>()
    sections.forEach((section) => {
      section.figureIds = section.figureIds.filter((id) => {
        if (usedIds.has(id)) return false
        usedIds.add(id)
        return true
      })
    })
    const figureCaptions = output.figureCaptions.filter((caption) => usedIds.has(caption.id)).map((caption) => ({
      ...caption,
      caption: stripReferenceCodes(cleanScientificText(caption.caption)),
      alt: stripReferenceCodes(cleanScientificText(caption.alt)),
    }))
    const lifeCycle = extractLifeCycle({ subject, mainTopic, subIdeas, passages: [...ref1Passages, ...ref2Passages] })
    return Response.json({
      ...output,
      title: stripReferenceCodes(cleanScientificText(output.title) || mainTopic || subject),
      subtitle: stripReferenceCodes(cleanScientificText(output.subtitle)),
      lead: stripReferenceCodes(cleanScientificText(output.lead)),
      takeaways: output.takeaways.map((takeaway) => stripReferenceCodes(cleanScientificText(takeaway))),
      sections,
      figureCaptions,
      ...(lifeCycle ? { lifeCycle } : {}),
    })
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Unknown local model error'
    console.error('[bki] compose fell back to local writing:', reason)
    return Response.json(
      localDocument(
        {
          ...d,
          subject,
          mainTopic,
          includeR1: !skipR1,
          subIdeas,
          sectionTitles,
          figures: relevantFigures,
          ref1Passages,
          ref2Name: d.ref2Name || undefined,
          ref2Passages,
        },
        reason,
      ),
      { headers: { 'X-BKI-Fallback': 'local' } },
    )
  }
}

