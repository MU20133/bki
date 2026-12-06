import { z } from 'zod'
import { localOcr } from '@/lib/local-fallback'
import { generateOllamaJson, ollamaVisionModel } from '@/lib/ollama'

export const maxDuration = 180
export const runtime = 'nodejs'

const requestSchema = z.object({
  language: z.string().max(5).optional(),
  referenceName: z.string().max(300).optional(),
  pages: z
    .array(z.object({ page: z.number().int().positive(), image: z.string().startsWith('data:image/').max(4_000_000) }))
    .min(1)
    .max(4),
})

const resultSchema = z.object({
  pages: z.array(
    z.object({
      page: z.number().int(),
      text: z.string().describe('All text on the page in reading order, in the original language.'),
      footer: z.string().describe('Text in the bottom 14% of the page, or an empty string.'),
    }),
  ),
})

export async function POST(req: Request) {
  const parsed = requestSchema.safeParse(await req.json())
  if (!parsed.success) return Response.json({ error: 'Invalid request' }, { status: 400 })
  const { pages, language, referenceName } = parsed.data

  try {
    const output = await generateOllamaJson({
      schema: resultSchema,
      model: ollamaVisionModel(),
      timeoutMs: 180_000,
      numPredict: 4096,
      messages: [
        { role: 'system', content: 'You transcribe scanned document pages exactly. Never summarise, translate or add words. Return only JSON matching the required schema.' },
        {
          role: 'user',
          content: `Transcribe these ${pages.length} scanned pages. Page numbers in image order: ${pages.map((p) => p.page).join(', ')}.`,
          images: pages.map((p) => p.image),
        },
      ],
    })
    return Response.json(output)
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'Unknown local model error'
    console.error('[bki] ocr fell back to placeholder text:', reason)
    return Response.json(localOcr({ pages, language, referenceName }), { headers: { 'X-BKI-Fallback': 'local' } })
  }
}
