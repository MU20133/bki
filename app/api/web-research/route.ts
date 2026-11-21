import { NextResponse } from 'next/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type Finding = { label: string; text: string }
type Passage = { page: number; text: string }

const HEADERS = { 'User-Agent': 'bki-booklet/1.0 (medical booklet research)' }

function stripMarkup(value: string) {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/\s+/g, ' ')
    .trim()
}

function clean(value: unknown, max = 2400) {
  const text = stripMarkup(typeof value === 'string' ? value : '')
  if (text.length < 60) return ''
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}

async function get(url: string, asJson: true): Promise<Record<string, unknown>>
async function get(url: string, asJson: false): Promise<string>
async function get(url: string, asJson: boolean) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12_000)
  try {
    const response = await fetch(url, { headers: HEADERS, signal: controller.signal })
    if (!response.ok) throw new Error(`Research provider returned ${response.status}`)
    return asJson ? await response.json() : await response.text()
  } finally {
    clearTimeout(timer)
  }
}

async function europePmc(query: string): Promise<Finding[]> {
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(query)}&format=json&pageSize=6&resultType=core`
  const data = await get(url, true)
  const results = ((data.resultList as { result?: unknown } | undefined)?.result ?? []) as Array<Record<string, unknown>>
  return results.map((result) => {
    const title = String(result.title ?? 'Untitled study')
    const text = clean([title, result.authorString, result.pubYear, result.journalTitle, stripMarkup(String(result.abstractText ?? ''))].filter(Boolean).join('\n'))
    return { label: `Europe PMC: ${title} (${String(result.source ?? '')}:${String(result.id ?? '')})`, text }
  })
}

async function pubMed(query: string): Promise<Finding[]> {
  const searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(query)}&retmode=json&retmax=6&sort=relevance`
  const search = await get(searchUrl, true)
  const ids = ((search.esearchresult as { idlist?: unknown } | undefined)?.idlist ?? []) as string[]
  if (ids.length === 0) return []
  const summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${encodeURIComponent(ids.join(','))}&retmode=json`
  const summary = await get(summaryUrl, true)
  const records = (summary.result ?? {}) as Record<string, Record<string, unknown>>
  return ids.map((id) => {
    const record = records[id] ?? {}
    const title = String(record.title ?? `PubMed ${id}`)
    const authors = Array.isArray(record.authors) ? record.authors.map((author) => String((author as { name?: unknown }).name ?? '')).filter(Boolean).join(', ') : ''
    return { label: `PubMed: ${title} (PMID ${id})`, text: clean([title, authors, record.source, record.pubdate].filter(Boolean).join('\n')) }
  })
}

async function wikipedia(reference: string, subject: string): Promise<Finding[]> {
  const title = reference || subject
  const url = `https://en.wikipedia.org/w/api.php?action=query&prop=extracts&explaintext=1&redirects=1&format=json&titles=${encodeURIComponent(title)}`
  const data = await get(url, true)
  const pages = (data.query as { pages?: unknown } | undefined)?.pages ?? {}
  return Object.values(pages as Record<string, Record<string, unknown>>).flatMap((page) => {
    const name = String(page.title ?? title)
    const extract = clean(page.extract)
    if (!extract) return []
    const chunks = extract.match(/[\s\S]{1,2400}/g) ?? []
    return chunks.slice(0, 4).map((chunk) => ({ label: `Wikipedia: ${name}`, text: stripMarkup(chunk) }))
  })
}

async function duckDuckGo(query: string): Promise<Finding[]> {
  const url = `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`
  const data = await get(url, true)
  const findings: Finding[] = []
  const abstract = clean(data.AbstractText)
  if (abstract) findings.push({ label: `DuckDuckGo: ${String(data.Heading || 'Instant answer')}`, text: abstract })
  const topics = (data.RelatedTopics ?? []) as Array<Record<string, unknown>>
  for (const topic of topics.slice(0, 6)) {
    const text = clean(topic.Text)
    if (text) findings.push({ label: `DuckDuckGo: ${stripMarkup(String(topic.FirstURL || query))}`, text })
  }
  return findings
}

export async function POST(request: Request) {
  let body: { reference?: unknown; subject?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const reference = typeof body.reference === 'string' ? body.reference.trim().slice(0, 300) : ''
  const subject = typeof body.subject === 'string' ? body.subject.trim().slice(0, 300) : ''
  const query = [reference, subject].filter(Boolean).join(' ')
  if (!query) return NextResponse.json({ error: 'A reference name or subject is required' }, { status: 400 })

  const settled = await Promise.allSettled([
    europePmc(query),
    pubMed(query),
    wikipedia(reference, subject),
    duckDuckGo(query),
  ])
  const findings = settled.flatMap((result) => (result.status === 'fulfilled' ? result.value : []))

  const sources: string[] = []
  const passages: Passage[] = []
  for (const finding of findings) {
    const text = clean(finding.text)
    if (!text || passages.length >= 16) break
    if (sources.includes(finding.label)) continue
    sources.push(finding.label)
    passages.push({ page: passages.length + 1, text })
  }

  if (passages.length === 0) {
    sources.push(`Web research: ${reference || subject}`)
    passages.push({ page: 1, text: clean(`Subject: ${subject || reference}. Requested reference: ${reference || subject}. No external provider returned usable text; expand only from the supplied subject and mark claims conservatively.`) })
  }

  const name = `Web research — ${reference || subject}`
  return NextResponse.json({ name, sources, passages })
}
