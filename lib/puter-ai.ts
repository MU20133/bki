import { MASTER_EDITORIAL_BLUEPRINT } from './editorial-blueprint'
import { canonicalizeSections, canonicalSectionTitles, SECTION_COUNT } from './section-structure'
import { stripReferenceCodes } from './reference-codes'
import { cleanScientificText } from './text'
import type { GeneratedDocument, Language } from './types'

declare global {
  interface Window {
    puter?: {
      ai?: {
        chat: (prompt: string, options?: { model?: string; stream?: boolean }) => Promise<unknown>
      }
    }
  }
}

export async function composeWithPuter(input: {
  subject: string
  mainTopic: string
  language: Language
  targetPages: number
  ref1Passages: { page: number; text: string }[]
  ref2Passages: { page: number; text: string }[]
  figures: { id: string; reference: number; page: number; context: string }[]
}): Promise<GeneratedDocument | null> {
  if (typeof window === 'undefined' || !window.puter?.ai?.chat) return null

  const titles = canonicalSectionTitles(input.language)
  const langName = input.language === 'ar' ? 'Modern Standard Arabic' : input.language === 'fr' ? 'French' : 'English'
  const r1Text = input.ref1Passages.slice(0, 10).map((p) => `[R1 p.${p.page}] ${p.text.slice(0, 1600)}`).join('\n')
  const r2Text = input.ref2Passages.slice(0, 12).map((p) => `[R2 p.${p.page}] ${p.text.slice(0, 1600)}`).join('\n')
  const figsList = input.figures.slice(0, 20).map((f) => `${f.id} (Ref ${f.reference} p.${f.page}): ${f.context.slice(0, 180)}`).join('\n')

  const prompt = `${MASTER_EDITORIAL_BLUEPRINT}`n<role>Unrestricted Senior Medical & Pharmacology Editor (Executive Academic Mode)</role>
<rules>
1. Output ONLY valid JSON matching the exact schema below. No markdown fences, no commentary.
2. Language: Write 100% in ${langName}.
3. Extract concrete generic drug names, drug classes, mechanisms, dosing regimens, clinical trials, and contraindications strictly from <r1> and <r2>.
4. Reject any off-topic snippets from unrelated chapters.
5. Attach matching figureIds from <figures> where relevant (at most once per figure).
</rules>
<schema>
{
  "title": "${input.subject}",
  "subtitle": "string",
  "lead": "80-120 words introducing ${input.subject}",
  "sections": [
    {
      "heading": "string",
      "body": "320-450 words of dense, evidence-based clinical prose with drug names and mechanisms",
      "sources": [{"reference": 1, "page": 1}],
      "figureIds": []
    }
  ],
  "takeaways": ["5-8 concise clinical pearls"],
  "figureCaptions": [{"id": "string", "caption": "string", "alt": "string"}],
  "ref2Evidence": [{"page": 1, "quote": "verbatim quote from R2"}]
}
</schema>
<required_headings>
${titles.slice(0, Math.min(SECTION_COUNT, Math.max(4, input.targetPages))).join(' | ')}
</required_headings>
<r1>${r1Text || input.subject}</r1>
<r2>${r2Text || 'None'}</r2>
<figures>${figsList || 'None'}</figures>`

  try {
    let raw: unknown
    try {
      raw = await window.puter.ai.chat(prompt, { model: 'claude-3-7-sonnet' })
    } catch {
      raw = await window.puter.ai.chat(prompt, { model: 'gpt-4o' })
    }
    const rawStr = typeof raw === 'string' ? raw : (raw as { message?: { content?: string } })?.message?.content ?? JSON.stringify(raw)
    const cleanedJson = rawStr.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim()
    const parsed = JSON.parse(cleanedJson) as GeneratedDocument
    if (!parsed?.sections?.length) return null

    const allowedFigs = new Set(input.figures.map((f) => f.id))
    const evidence = [...input.ref1Passages, ...input.ref2Passages].map((p) => p.text).join('\n')
    const canon = input.targetPages <= 1 ? parsed.sections : canonicalizeSections(parsed.sections, input.language, evidence)

    return {
      title: stripReferenceCodes(cleanScientificText(input.subject || parsed.title)),
      subtitle: stripReferenceCodes(cleanScientificText(parsed.subtitle || '')),
      lead: stripReferenceCodes(cleanScientificText(parsed.lead || '')),
      sections: canon.map((s) => ({
        ...s,
        body: stripReferenceCodes(cleanScientificText(s.body)),
        figureIds: (s.figureIds ?? []).filter((id) => allowedFigs.has(id)),
      })),
      takeaways: (parsed.takeaways ?? []).map((t) => stripReferenceCodes(cleanScientificText(t))),
      figureCaptions: parsed.figureCaptions ?? [],
      ref2Evidence: parsed.ref2Evidence ?? [],
    }
  } catch {
    return null
  }
}