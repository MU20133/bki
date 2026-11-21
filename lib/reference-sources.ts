import { stripReferenceCodes } from './reference-codes'
import type { ParsedPdf } from './types'

/** The single scholarly pharmacology citation allowed in the printed booklet (R1). */
export const PRIMARY_ACADEMIC_REFERENCE = 'Katzung BG. Basic & Clinical Pharmacology, 16th ed. McGraw-Hill; 2024.'

const REFERENCE_HEADING = /(?:^|[\n.!?]\s*)(?:references|bibliography|works\s+cited|further\s+reading|selected\s+readings|المراجع|المصادر)\b\s*[:.]?/gi
const NUMBERED = /(?:^|\n)\s*(?:\[\s*\d+\s*\]|\(?\d+[.)]|[-•–—])\s+/gm
const AUTHOR_START = /\b[\p{L}][\p{L}'’-]*\s+[A-Z]\.(?:\s*[A-Z]\.)?/u
const FILE_NAME = /\.(?:pdf|docx?|pptx?|txt|xlsx?|csv)\b/i
const FOOTER_ARTIFACTS = /\bT\s*O\s*P\s*I\s*C\b[\s\S]*?(?=@|T\s*E\s*L\s*E\s*G\s*R\s*A\s*M|$)|\bTOPIC\b[\s\S]*?(?=@|TELEGRAM|$)|@\s*D\s*R\s*U\s*G\s*[_\s-]*E\s*X\s*P\s*L\s*O\s*R\s*A\s*T\s*I\s*O\s*N\b|\bT\s*E\s*L\s*E\s*G\s*R\s*A\s*M\b|\bpp?\.\s*\d+(?:\s*[-–]\s*\d+)?\b/gi

/** Any handbook/second-source attribution. Its content may inform the prose, but it is never a citation. */
export const HANDBOOK_ATTRIBUTION = /\b(?:oxford(?:\s+university\s+press)?|handbook\s+of\s+clinical\s+medicine|handbook|ohcm|oup|wilkinson(?:\s+ib)?)\b|\bfrom\s+the\s+reference\s+sources\b|\bfurther\s+reference\s+material\b/giu

/** True when a candidate reference line belongs to a secondary handbook, never to R1. */
export function isHandbookCitation(value: string): boolean {
  HANDBOOK_ATTRIBUTION.lastIndex = 0
  return HANDBOOK_ATTRIBUTION.test(value)
}

function reset(pattern: RegExp) {
  pattern.lastIndex = 0
  return pattern
}

/**
 * Remove every trace of the secondary handbook from scientific prose while
 * keeping the medical facts themselves. Works on whole lines, parenthetical
 * page badges and individual sentences.
 */
export function stripSecondaryReferenceAttribution(value: string): string {
  if (!value) return ''

  const withoutAttributedLines = value
    .split(/\n+/)
    .filter((line) => !isHandbookCitation(line))
    .join(' ')

  const withoutBadges = withoutAttributedLines
    .replace(/\((?:[^()]|\([^()]*\)){0,140}\)/g, (badge) => (isHandbookCitation(badge) ? ' ' : badge))
    .replace(/\[[^[\]]{0,140}\]/g, (badge) => (isHandbookCitation(badge) ? ' ' : badge))

  const withoutAttributedSentences = withoutBadges
    .split(/(?<=[.!?؟。])\s+/u)
    .filter((sentence) => !isHandbookCitation(sentence))
    .join(' ')

  return withoutAttributedSentences
    .replace(new RegExp(HANDBOOK_ATTRIBUTION.source, 'giu'), ' ')
    .replace(/\(\s*\)|\[\s*\]/g, ' ')
    .replace(/\s*[,;:·|]\s*(?=[,;:·|.;!?)])/g, ' ')
    .replace(/\s*[-–—]\s*(?=[,;:·|.;!?)])/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.()\-–—"']+|[\s,;:.()\-–—"']+$/g, '')
    .trim()
}

/** Canonicalise the R1 citation; never emit a file name or a second reference. */
export function canonicalAcademicReference(value: string): string {
  const sanitized = stripReferenceCodes(stripSecondaryReferenceAttribution(value))
    .replace(/^reference\s*[:]?\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim()
  if (/katzung/i.test(sanitized) && /basic\s*&?\s*(?:and\s*)?clinical\s*pharmacology/i.test(sanitized)) {
    return PRIMARY_ACADEMIC_REFERENCE
  }
  return sanitized
}

export function sanitizeReferenceText(raw: string) {
  return stripSecondaryReferenceAttribution(stripReferenceCodes(raw))
    .replace(FOOTER_ARTIFACTS, ' ')
    .replace(/\bTOPIC\b/gi, ' ')
    .replace(/@\s*D\s*R\s*U\s*G\s*[_\s-]*E\s*X\s*P\s*L\s*O\s*R\s*A\s*T\s*I\s*O\s*N\b/gi, ' ')
    .replace(/\bT\s*E\s*L\s*E\s*G\s*R\s*A\s*M\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s,;:.()\-–—"']+|[\s,;:.()\-–—"']+$/g, '')
    .trim()
}

const clean = (raw: string) => {
  const value = sanitizeReferenceText(raw)
    .replace(/^\s*(?:\[?\s*\d+\s*\]?|[-•–—])\s+/, '')
    .replace(/[\s,;:]+$/, '')
    .trim()
  return FILE_NAME.test(value) || value.length < 18 || value.length > 360 ? '' : value
}

const score = (entry: string) => {
  const hits = SIGNALS.filter((re) => reset(re).test(entry)).length
  const hasSourceAnchor = reset(/\bet\s+al\.?/i).test(entry) || reset(AUTHOR_START).test(entry) || reset(/\b(?:19|20)\d{2}\b/).test(entry)
  return hits >= 2 && hasSourceAnchor ? hits : 0
}

const SIGNALS: RegExp[] = [
  /\bet\s+al\.?/i,
  /\b(?:19|20)\d{2}\b/,
  /\b\d+(?:st|nd|rd|th)\s+(?:ed\.?|edition)\b/i,
  /\b(?:ed|eds|edition|vol|volume|pp|pages|publisher|press|university|institute|mcgraw|hill|elsevier|wiley|lippincott|springer|cambridge|academic|doi|isbn|https?:\/\/|www\.)/i,
  AUTHOR_START,
  /\b(?:journal|review|lancet|jama|bmj|nature|science|pharmacology|medicine|clinical|textbook|guidelines|committee)\b/i,
]

function splitEntries(source: string): string[] {
  const numbered = source.split(NUMBERED).map((part) => part.trim()).filter(Boolean)
  if (numbered.length >= 2 && numbered.some((entry) => score(clean(entry)) > 0)) return numbered

  const lines = source.split(/\n+/).map((line) => line.trim()).filter(Boolean)
  if (lines.length > 1) {
    const grouped: string[] = []
    for (const line of lines) {
      const startsNew = reset(AUTHOR_START).test(line) || reset(NUMBERED).test(line) || /\bet\s+al\.?/i.test(line)
      if (startsNew || grouped.length === 0) grouped.push(line)
      else grouped[grouped.length - 1] += ` ${line}`
    }
    const usable = grouped.map(clean).filter(Boolean)
    if (usable.some((entry) => score(entry) > 0)) return grouped
  }

  const sentences = source.split(/(?<=[.!?])\s+(?=[\p{Lu}[(])/u).map((part) => part.trim()).filter(Boolean)
  const inline = Array.from(
    source.matchAll(/\b[A-Z][\p{L}'’-]+(?:\s+[A-Z]\.){1,3}[^.!?\n]{10,220}\.|\b[A-Z][\p{L}'’-]+(?:\s+[A-Z][\p{L}'’-]+){0,2}\s+et\s+al\.?[^.!?\n]{10,220}\./gu),
  ).map((match) => match[0].trim())
  return [...inline, ...sentences]
}

function primaryFrom(candidates: string[]): string {
  const parts = candidates
    .flatMap((source) => source.split(/\s*(?:[·|]|\n+)\s*/))
    .map((part) => canonicalAcademicReference(part))
    .filter((part) => part.length >= 18 && !FILE_NAME.test(part) && !isHandbookCitation(part) && !/^pp?\.\s*\d+$/i.test(part))

  if (parts.some((part) => /katzung/i.test(part) && /basic\s*&?\s*(?:and\s*)?clinical\s*pharmacology/i.test(part))) {
    return PRIMARY_ACADEMIC_REFERENCE
  }
  return parts[0] ?? ''
}

/** One clean footer reference line: a single scholarly citation, no handbook, no file name. */
export function cleanReferenceLine(sources: string[]): string {
  const primary = primaryFrom(sources)
  return primary ? `Reference: ${primary.length > 340 ? `${primary.slice(0, 339).trimEnd()}…` : primary}` : ''
}

/** Academic citations printed inside a reference PDF — never the uploaded file name, never a handbook. */
export function extractReferenceSources(ref: ParsedPdf | null | undefined): string[] {
  if (!ref?.pages?.length) return []
  const full = ref.pages.map((page) => page.text ?? '').join('\n').trim()
  if (!full) return []

  reset(REFERENCE_HEADING)
  let section = ''
  let match: RegExpExecArray | null
  while ((match = REFERENCE_HEADING.exec(full))) section = full.slice(match.index + match[0].length)
  const primary = section.trim().length >= 30 ? section : full

  const picked: string[] = []
  const seen = new Set<string>()
  for (const source of [primary, full]) {
    for (const raw of splitEntries(source)) {
      const entry = clean(raw)
      if (!entry || score(entry) === 0) continue
      const key = entry.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 60)
      if (!key || seen.has(key)) continue
      seen.add(key)
      picked.push(entry)
    }
  }

  const primaryCitation = primaryFrom(picked) || primaryFrom([full])
  if (primaryCitation) return [primaryCitation]
  return /katzung/i.test(full) && /basic\s*&?\s*(?:and\s*)?clinical\s*pharmacology/i.test(full) ? [PRIMARY_ACADEMIC_REFERENCE] : []
}
