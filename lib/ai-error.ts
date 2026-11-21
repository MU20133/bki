import { OllamaError } from './ollama'

export function aiErrorResponse(error: unknown, fallback: string) {
  const candidate = error as { name?: unknown; status?: unknown }
  if (error instanceof OllamaError || (error instanceof Error && candidate.name === 'OllamaError')) {
    const status = typeof candidate.status === 'number' && candidate.status >= 400 && candidate.status < 600 ? candidate.status : 502
    return Response.json({ error: error.message }, { status })
  }

  const message = error instanceof Error ? error.message : ''
  if (/credit card/i.test(message)) {
    return Response.json(
      { error: 'AI Gateway needs a credit card on file for this Vercel team before it can serve requests. Add one in your Vercel dashboard (AI → Add credit card) to unlock the free credits, then run again.' },
      { status: 402 },
    )
  }
  if (/rate limit|429/i.test(message)) {
    return Response.json({ error: 'The AI Gateway rate limit was reached. Wait a moment and run again.' }, { status: 429 })
  }
  return Response.json({ error: message ? message.slice(0, 600) : fallback }, { status: 502 })
}
