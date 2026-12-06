import { describe, test, expect } from 'vitest'
import {
  resolveReferences,
  detectReferenceChange,
  isReferenceEmpty,
  emptyReferenceReports,
  tagFigureWithReference,
  buildCacheKey,
  ReferenceManager,
} from '../lib/reference-manager'

describe('dynamic R1/R2/R3 references per booklet', () => {
  test('each booklet resolves its own references', () => {
    const cfgA = {
      bookletId: 'booklet-a',
      references: {
        R1: { slot: 'R1' as const, bookletId: 'booklet-a', fileId: 'file-a1', version: 'v1' },
        R2: { slot: 'R2' as const, bookletId: 'booklet-a', fileId: 'file-a2', version: 'v1' },
      },
    }
    const cfgB = {
      bookletId: 'booklet-b',
      references: {
        R1: { slot: 'R1' as const, bookletId: 'booklet-b', fileId: 'file-b1', version: 'v1' },
      },
    }
    const a = resolveReferences(cfgA)
    const b = resolveReferences(cfgB)
    expect(a.map((r) => r.fileId)).toEqual(['file-a1', 'file-a2'])
    expect(b.map((r) => r.fileId)).toEqual(['file-b1'])
  })

  test('cache keys differ by booklet and file', () => {
    const k1 = buildCacheKey('b1', 'R1', 'f1', 'v1')
    const k2 = buildCacheKey('b2', 'R1', 'f1', 'v1')
    const k3 = buildCacheKey('b1', 'R1', 'f2', 'v1')
    expect(k1).not.toBe(k2)
    expect(k1).not.toBe(k3)
  })

  test('replacing a reference is detected', () => {
    const prev = { slot: 'R1' as const, bookletId: 'b', fileId: 'f1', version: 'v1' }
    const next = { slot: 'R1' as const, bookletId: 'b', fileId: 'f1', version: 'v2' }
    const change = detectReferenceChange(prev, next)
    expect(change.changed).toBe(true)
  })

  test('empty slot is reported, not silently reused', () => {
    const cfg = { bookletId: 'b', references: { R1: null } }
    const reports = emptyReferenceReports(cfg)
    expect(reports).toHaveLength(3)
    expect(reports.map((r) => r.slot)).toContain('R1')
    expect(reports[0].empty).toBe(true)
  })

  test('figure tagging carries booklet and slot metadata', () => {
    const fig = tagFigureWithReference({ id: 'f', caption: 'cap' } as any, {
      bookletId: 'b1',
      slot: 'R2',
      fileId: 'file-x',
      page: 7,
      version: 'v3',
      contentHash: 'h',
      caption: 'cap',
    })
    expect(fig.bookletId).toBe('b1')
    expect(fig.sourceSlot).toBe('R2')
    expect(fig.sourceFileId).toBe('file-x')
    expect(fig.sourceFileVersion).toBe('v3')
    expect(fig.provenance?.sourceReference).toBe(2)
    expect(fig.provenance?.sourcePage).toBe(7)
  })

  test('no stale reuse: manager cache invalidation returns a key', () => {
    const m = new ReferenceManager({ bookletId: 'b', references: {} })
    const key = m.invalidate('R1', 'f1')
    expect(key).toContain('invalidated')
  })
})
