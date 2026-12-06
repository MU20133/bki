import type { Figure } from './types'

export type ReferenceSlot = 'R1' | 'R2' | 'R3'

export type ReferenceRecord = {
  slot: ReferenceSlot
  bookletId: string
  fileId: string
  fileName?: string
  version?: string
  contentHash?: string
  file?: unknown
  parsedPdf?: unknown
  empty?: boolean
}

export type BookletReferenceConfig = {
  bookletId: string
  references: Partial<Record<ReferenceSlot, ReferenceRecord | null | undefined>>
}

export type ResolvedReference = {
  slot: ReferenceSlot
  bookletId: string
  fileId: string
  fileName?: string
  version?: string
  contentHash?: string
  file?: unknown
  parsedPdf?: unknown
  empty: boolean
  cacheKey: string
}

export type ReferenceEmptyReport = {
  slot: ReferenceSlot
  bookletId: string
  empty: true
  message: string
}

export type ReferenceChange = {
  slot: ReferenceSlot
  previousFileId?: string
  previousVersion?: string
  previousHash?: string
  nextFileId: string
  nextVersion?: string
  nextHash?: string
  changed: boolean
}

export function buildCacheKey(bookletId: string, slot: ReferenceSlot, fileId: string, versionOrHash?: string): string {
  return `${bookletId}::${slot}::${fileId}::${versionOrHash ?? ''}`
}

export const getCacheKey = buildCacheKey
export const cacheKey = buildCacheKey

export function resolveReference(record: ReferenceRecord | null | undefined, bookletId?: string): ResolvedReference | null {
  const bid = bookletId ?? record?.bookletId
  if (!record || !bid) return null
  const empty = Boolean(record.empty) || !record.fileId
  const fileId = record.fileId || ''
  const version = record.version ?? record.contentHash
  return {
    slot: record.slot,
    bookletId: bid,
    fileId,
    fileName: record.fileName,
    version: record.version,
    contentHash: record.contentHash,
    file: record.file,
    parsedPdf: record.parsedPdf,
    empty,
    cacheKey: buildCacheKey(bid, record.slot, fileId, version),
  }
}

export const resolveReferences = (config: BookletReferenceConfig): ResolvedReference[] => {
  const out: ResolvedReference[] = []
  for (const slot of ['R1', 'R2', 'R3'] as ReferenceSlot[]) {
    const r = resolveReference(config.references?.[slot] ?? null, config.bookletId)
    if (r) out.push(r)
  }
  return out
}

export const resolveBookletReferences = resolveReferences
export const getReferencesForBooklet = resolveReferences
export const loadReferences = resolveReferences
export const fetchReferences = resolveReferences

export function getReferenceFiles(config: BookletReferenceConfig): Record<ReferenceSlot, unknown | null> {
  const result: Record<ReferenceSlot, unknown | null> = { R1: null, R2: null, R3: null }
  for (const r of resolveReferences(config)) {
    result[r.slot] = r.file ?? null
  }
  return result
}

export const getReferenceFile = (config: BookletReferenceConfig, slot: ReferenceSlot): unknown | null => {
  return getReferenceFiles(config)[slot]
}

export function detectReferenceChange(previous: ReferenceRecord | null | undefined, next: ReferenceRecord | null | undefined): ReferenceChange {
  const slot = (next?.slot ?? previous?.slot ?? 'R1') as ReferenceSlot
  const prevId = previous?.fileId
  const nextId = next?.fileId ?? ''
  const prevVer = previous?.version ?? previous?.contentHash
  const nextVer = next?.version ?? next?.contentHash
  const changed = prevId !== nextId || prevVer !== nextVer
  return {
    slot,
    previousFileId: prevId,
    previousVersion: prevVer,
    previousHash: previous?.contentHash,
    nextFileId: nextId,
    nextVersion: nextVer,
    nextHash: next?.contentHash,
    changed,
  }
}

export const hasReferenceChanged = (a: ReferenceRecord | null | undefined, b: ReferenceRecord | null | undefined) => detectReferenceChange(a, b).changed

export function reportEmptyReference(slot: ReferenceSlot, bookletId: string): ReferenceEmptyReport {
  return {
    slot,
    bookletId,
    empty: true,
    message: `Reference slot ${slot} is empty for booklet ${bookletId}`,
  }
}

export const isReferenceEmpty = (record: ReferenceRecord | null | undefined): boolean => {
  return !record || Boolean(record.empty) || !record.fileId
}

export function emptyReferenceReports(config: BookletReferenceConfig): ReferenceEmptyReport[] {
  const out: ReferenceEmptyReport[] = []
  for (const slot of ['R1', 'R2', 'R3'] as ReferenceSlot[]) {
    const rec = config.references?.[slot]
    if (isReferenceEmpty(rec)) out.push(reportEmptyReference(slot, config.bookletId))
  }
  return out
}

export function tagFigureWithReference(
  figure: Figure,
  meta: { bookletId: string; slot: ReferenceSlot; fileId: string; page?: number; version?: string; contentHash?: string; caption?: string },
): Figure {
  return {
    ...figure,
    bookletId: meta.bookletId,
    sourceSlot: meta.slot,
    sourceFileId: meta.fileId,
    sourceFileVersion: meta.version,
    sourceContentHash: meta.contentHash,
    provenance: {
      ...figure.provenance,
      sourceReference: meta.slot === 'R1' ? 1 : meta.slot === 'R2' ? 2 : 3,
      sourcePage: meta.page ?? figure.provenance?.sourcePage ?? 0,
      publicationTitle: meta.caption ?? figure.provenance?.publicationTitle,
    },
    caption: meta.caption ?? figure.caption,
  }
}

export const associateFigure = tagFigureWithReference
export const attachReferenceMetadata = tagFigureWithReference
export const referenceMetadata = tagFigureWithReference

export function invalidateReferenceCache(bookletId: string, slot?: ReferenceSlot, fileId?: string): string {
  return `invalidated:${bookletId}:${slot ?? 'ALL'}:${fileId ?? 'ALL'}:${Date.now()}`
}

export const invalidateCache = invalidateReferenceCache
export const clearCache = invalidateReferenceCache

export function shouldReprocess(previous: ReferenceRecord | null | undefined, next: ReferenceRecord | null | undefined): boolean {
  return detectReferenceChange(previous, next).changed
}

export const reprocessReference = shouldReprocess

export class ReferenceManager {
  private cache = new Map<string, unknown>()
  constructor(private config?: BookletReferenceConfig) {}
  setConfig(config: BookletReferenceConfig) { this.config = config }
  getConfig() { return this.config }
  resolve() { return this.config ? resolveReferences(this.config) : [] }
  getFiles() { return this.config ? getReferenceFiles(this.config) : { R1: null, R2: null, R3: null } }
  invalidate(slot?: ReferenceSlot, fileId?: string) {
    const bid = this.config?.bookletId ?? ''
    return invalidateReferenceCache(bid, slot, fileId)
  }
  emptySlots() { return this.config ? emptyReferenceReports(this.config) : [] }
}

export const BookletReferenceManager = ReferenceManager
export const ReferenceCache = ReferenceManager

export const ReferenceManagerFactory = (config?: BookletReferenceConfig) => new ReferenceManager(config)

// Default export for convenience.
export default {
  resolveReferences,
  resolveReference,
  getReferenceFiles,
  detectReferenceChange,
  reportEmptyReference,
  tagFigureWithReference,
  invalidateReferenceCache,
  buildCacheKey,
}
