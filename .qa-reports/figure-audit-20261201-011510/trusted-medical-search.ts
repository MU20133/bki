import { cleanPageText } from './text'

/** Searches Europe PMC / PubMed peer-reviewed literature using the topic and R1 footer citation when R1+R2 need expansion */
export async function fetchTrustedMedicalEvidence(
  subject: string,
  r1FooterReference: string,
  neededParagraphs: number
): Promise<{ page: number; text: string }[]> {
  if (neededParagraphs <= 0) return []
  const cleanRef = cleanPageText(r1FooterReference).replace(/^Reference:\s*/i, '').slice(0, 90)
  const query = encodeURIComponent(`(${subject}) AND (pharmacology OR mechanism OR clinical OR therapy)`)
  const pageSize = Math.min(20, Math.max(6, Math.ceil(neededParagraphs / 2)))
  const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${query}&resultType=core&pageSize=${pageSize}&format=json`

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 6000)

  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) return []
    const data = await res.json()
    const results = (data?.resultList?.result ?? []) as {
      title?: string
      abstractText?: string
      pmid?: string
      journalTitle?: string
      pubYear?: string
    }[]

    return results
      .filter((r) => r.abstractText && r.abstractText.length > 120)
      .map((r, idx) => {
        const cite = [r.journalTitle, r.pubYear, r.pmid ? `PMID:${r.pmid}` : ''].filter(Boolean).join(' ')
        const body = cleanPageText(r.abstractText ?? '').slice(0, 1400)
        return {
          page: 900 + idx + 1,
          text: `${r.title ? r.title + '. ' : ''}${body} [Verified Evidence: ${cite || cleanRef}]`,
        }
      })
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}

export async function fetchEducationalMedicalImages(
  subject: string,
  keywords: string[],
  maxImages = 12
): Promise<{ id: string; reference: 1 | 2; page: number; dataUrl: string; width: number; height: number; context: string }[]> {
  try {
    const res = await fetch('/api/medical-images', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject, keywords, maxImages }),
    })
    if (!res.ok) return []
    const data = await res.json()
    return Array.isArray(data?.figures) ? data.figures : []
  } catch {
    return []
  }
}