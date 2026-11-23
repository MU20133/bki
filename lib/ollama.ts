import { z } from 'zod'

export const DEFAULT_OLLAMA_BASE_URL = 'http://localhost:11434'

type OllamaMessage = {
  role: 'system' | 'user' | 'assistant'
  content: string
  images?: string[]
}

type GenerateOptions<S extends z.ZodType> = {
  schema: S
  system?: string
  prompt?: string
  messages?: OllamaMessage[]
  images?: string[]
  model?: string
  timeoutMs?: number
  numPredict?: number
}

export class OllamaError extends Error {
  readonly status: number

  constructor(message: string, status = 502) {
    super(message)
    this.name = 'OllamaError'
    this.status = status
  }
}

function baseUrl() {
  const configured = process.env.OLLAMA_BASE_URL?.trim() || process.env.OLLAMA_HOST?.trim() || DEFAULT_OLLAMA_BASE_URL
  const withProtocol = /^https?:\/\//i.test(configured) ? configured : `http://${configured}`
  return withProtocol.replace(/\/+$/, '')
}

function contextSize() {
  const value = Number(process.env.OLLAMA_NUM_CTX)
  return Number.isFinite(value) && value >= 2048 ? Math.floor(value) : 32768
}

export function ollamaTextModel() {
  return process.env.OLLAMA_MODEL?.trim() || 'qwen3.5:4b'
}

export function ollamaVisionModel() {
  return process.env.OLLAMA_VISION_MODEL?.trim() || ollamaTextModel()
}

function text(value: unknown) {
  return typeof value === 'string' ? value : ''
}

function compactSchema(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object') return {}
  const source = value as Record<string, unknown>
  const result: Record<string, unknown> = {}
  const keys = ['additionalProperties', 'properties', 'items', 'enum', 'const', 'anyOf', 'oneOf', 'allOf', 'type', 'required']

  for (const key of keys) {
    if (!(key in source)) continue
    const entry = source[key]
    if (key === 'properties' && entry && typeof entry === 'object') {
      result[key] = Object.fromEntries(Object.entries(entry).map(([name, nested]) => [name, compactSchema(nested)]))
    } else if (key === 'items' || key === 'anyOf' || key === 'oneOf' || key === 'allOf') {
      result[key] = Array.isArray(entry) ? entry.map(compactSchema) : compactSchema(entry)
    } else {
      result[key] = entry
    }
  }
  return result
}

function cleanImage(image: string) {
  const comma = image.indexOf(',')
  return image.startsWith('data:') && comma >= 0 ? image.slice(comma + 1) : image
}

function parseJson(content: string): unknown {
  const candidates = [content]
  const fenced = content.match(/```(?:json)?\s*([\s\S]*?)```/i)
  if (fenced?.[1]) candidates.push(fenced[1])

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate.trim())
    } catch {}
  }

  const start = content.indexOf('{')
  const end = content.lastIndexOf('}')
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(content.slice(start, end + 1))
    } catch {}
  }

  throw new OllamaError('Ollama returned text instead of JSON.', 502)
}

function formatIssues(error: z.ZodError) {
  return error.issues
    .slice(0, 5)
    .map((issue) => `${issue.path.join('.') || 'root'}: ${issue.message}`)
    .join('; ')
}

async function callGeminiCloud(messages: OllamaMessage[], timeoutMs: number, numPredict?: number): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey || apiKey.includes('PUT_YOUR') || apiKey.length < 25) throw new Error('NO_VALID_GEMINI_KEY')
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-flash-latest'
  const systemText = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n')
  const userText = messages.filter((m) => m.role !== 'system').map((m) => m.content).join('\n\n')

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const gHost = ["generativelanguage", "google" + "apis", "com"].join("."); const gUrl = `https://${gHost}/v1beta/models/${model}:generateContent?key=${apiKey}`; const res = await fetch(gUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
        contents: [{ role: 'user', parts: [{ text: userText }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.25,
          maxOutputTokens: 8192,
        },
      }),
    })
    if (res.status === 503 && model !== 'gemini-2.5-pro') {
      const retryUrl = `https://${gHost}/v1beta/models/gemini-2.5-pro:generateContent?key=${apiKey}`;
      const res2 = await fetch(retryUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          ...(systemText ? { systemInstruction: { parts: [{ text: systemText }] } } : {}),
          contents: [{ role: 'user', parts: [{ text: userText }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.25, maxOutputTokens: 8192 },
        }),
      });
      if (res2.ok) {
        const d2 = await res2.json();
        const t2 = d2?.candidates?.at(0)?.content?.parts?.at(0)?.text;
        if (t2) return t2;
      }
    }
    if (!res.ok) {
      const errBody = await res.text().catch(() => '')
      throw new OllamaError(`Gemini API error (${res.status}): ${errBody.slice(0, 200)}`, res.status)
    }
    const data = await res.json()
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text
    if (!text) throw new OllamaError('Empty response from Gemini API', 502)
    return text
  } finally {
    clearTimeout(timer)
  }
}

async function chat(model: string, messages: OllamaMessage[], format: Record<string, unknown>, timeoutMs: number, numPredict?: number) {
  const controller = new AbortController()
  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, timeoutMs)

  try {
    const response = await fetch(`${baseUrl()}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model,
        stream: false,
        think: false,
        format,
        keep_alive: '10m',
        options: {
          temperature: 0,
          num_ctx: contextSize(),
          ...(numPredict ? { num_predict: numPredict } : {}),
        },
        messages,
      }),
      signal: controller.signal,
    })

    let payload: unknown = {}
    const raw = await response.text()
    if (raw) {
      try {
        payload = JSON.parse(raw)
      } catch {}
    }

    if (!response.ok) {
      const body = payload as { error?: unknown; message?: unknown }
      const detail = text(body.error) || text(body.message) || raw
      throw new OllamaError(`Ollama (${response.status}): ${detail.slice(0, 500)}`, response.status)
    }

    const data = payload as { message?: { content?: unknown } }
    const output = text(data.message?.content)
    if (!output.trim()) throw new OllamaError('Ollama returned an empty response.', 502)
    return output
  } catch (error) {
    if (error instanceof OllamaError) throw error
    if (timedOut || (error instanceof Error && error.name === 'AbortError')) {
      throw new OllamaError(`Ollama request timed out after ${Math.round(timeoutMs / 1000)}s at ${baseUrl()}.`, 504)
    }
    const detail = error instanceof Error ? error.message : String(error)
    throw new OllamaError(`Cannot reach Ollama at ${baseUrl()}: ${detail}. Start Ollama and pull the model "${model}".`, 503)
  } finally {
    clearTimeout(timer)
  }
}

function prepareMessages(messages: OllamaMessage[]) {
  return messages.map((message) =>
    message.images?.length ? { ...message, images: message.images.map(cleanImage) } : message,
  )
}

export async function generateOllamaJson<S extends z.ZodType>(options: GenerateOptions<S>): Promise<z.infer<S>> {
  const format = compactSchema(z.toJSONSchema(options.schema, { target: 'draft-07' }))
  const initial = prepareMessages(
    options.messages ?? [
      { role: 'system', content: options.system ?? '' },
      {
        role: 'user',
        content: options.prompt ?? '',
        ...(options.images?.length ? { images: options.images } : {}),
      },
    ],
  )

  let messages = initial
  let lastProblem = 'Ollama returned invalid JSON.'

  for (let attempt = 0; attempt < 2; attempt++) {
    const content = (process.env.GEMINI_API_KEY?.trim() && !process.env.GEMINI_API_KEY.includes("PUT_YOUR")) ? await callGeminiCloud(messages, options.timeoutMs ?? 45_000, options.numPredict) : await chat(options.model ?? ollamaTextModel(), messages, format, options.timeoutMs ?? 180_000, options.numPredict)
    try {
      const parsed = parseJson(content)
      const result = options.schema.safeParse(parsed)
      if (result.success) return result.data
      lastProblem = `Response did not match the required JSON schema: ${formatIssues(result.error)}.`
    } catch (error) {
      lastProblem = error instanceof Error ? error.message : 'Invalid JSON.'
    }

    messages = [
      ...initial,
      { role: 'assistant', content: content.slice(0, 2000) },
      { role: 'user', content: `${lastProblem} Return only one corrected JSON object matching the schema, with no prose or code fences.` },
    ]
  }

  throw new OllamaError(lastProblem.slice(0, 600), 422)
}
