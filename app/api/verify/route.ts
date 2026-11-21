import { z } from 'zod'
import { localVerification } from '@/lib/local-fallback'
import { generateOllamaJson, ollamaTextModel } from '@/lib/ollama'
import { cleanScientificText } from '@/lib/text'

export const maxDuration = 120
export const runtime = 'nodejs'

const requestSchema = z.object({
  subject: z.string().min(2).max(300),
  productType: z.string().max(40),
  language: z.string().max(5),
  referenceName: z.string().max(300),
  keywords: z.array(z.string().max(80)).max(30),
  coverage: z.number().min(0).max(1),
  passages: z
    .array(z.object({ page: z.number().int().positive(), text: z.string().max(4000) }))
    .max(14),
  includeR1: z.boolean().catch(true).optional(),
})

const verificationSchema = z.object({
  isPartOfReference: z.boolean().describe('True only if the subject is genuinely discussed as an idea in the reference.'),
  confidence: z.number().min(0).max(1),
  verdict: z.string().describe('Two or three sentences explaining the decision.'),
  mainTopic: z.string().describe('The main topic as the reference itself frames it.'),
  subIdeas: z.array(z.string()).max(8).describe('Sub-ideas of the topic found in the reference.'),
  evidence: z
    .array(z.object({ page: z.number().int(), quote: z.string().describe('Verbatim sentence copied exactly from the passage.') }))
    .max(6),
})

export async function POST(req: Request) {
  const parsed = requestSchema.safeParse(await req.json())
  if (!parsed.success) {
    return Response.json({ error: 'Invalid request', issues: parsed.error.issues }, { status: 400 })
  }
  const data = parsed.data
  const { subject, productType, language, referenceName, keywords, coverage, includeR1 = true } = data
  const cleanSubject = cleanScientificText(subject)
  const passages = data.passages
    .map((p) => ({ ...p, text: cleanScientificText(p.text) }))
    .filter((p) => p.text.length > 0)
  const cleanedData = { ...data, subject: cleanSubject, passages, includeR1 }

  if (passages.length === 0) {
    return Response.json({
      isPartOfReference: !includeR1,
      confidence: 0.95,
      verdict: includeR1
        ? `None of the subject keywords (${keywords.join(', ')}) appear in "${referenceName}". The subject is not part of this reference's ideas.`
        : `Subject-only scan of "${cleanSubject}"; Reference 1 was not read and no Reference 2 passages were supplied.`,
      mainTopic: cleanSubject,
      subIdeas: [],
      evidence: [],
    })
  }

  if (!includeR1) {
    return Response.json(localVerification(cleanedData, 'Reference 1 disabled'), { headers: { 'X-BKI-Fallback': 'local' } })
  }

  try {
    const output = await generateOllamaJson({
      schema: verificationSchema,
      model: ollamaTextModel(),
      timeoutMs: 1500,
      numPredict: 2048,
      system:
        'You are a strict scientific editor. You verify whether a proposed subject is truly one of the ideas developed in a reference document. Base every judgement only on the passages provided. Evidence quotes must be copied verbatim from the passages, in their original language. Return only JSON matching the required schema.',
      prompt: `Reference: "${referenceName}"
Proposed subject: "${cleanSubject}"
Planned product: ${productType}
Output language for verdict, mainTopic and subIdeas: ${language}
Keyword coverage measured by the scanner: ${(coverage * 100).toFixed(0)}% of [${keywords.join(', ')}]

Highest-scoring pages from the reference scan:
${passages.map((p) => `--- Page ${p.page} ---\n${p.text}`).join('\n\n')}

Decide whether the subject is part of the reference's ideas, name the main topic as the reference frames it, list its sub-ideas, and give verbatim evidence.`,
    })
    return Response.json(output)
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Unknown local model error'
    console.error('[bki] verify fell back to local analysis:', reason)
    return Response.json(localVerification(cleanedData, reason), { headers: { 'X-BKI-Fallback': 'local' } })
  }
}

