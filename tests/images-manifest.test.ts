import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  getFigureById,
  loadImagesManifestFigures,
  manifestMatchesSource,
  normalizeFigureId,
  validateImagesManifest,
  type ImagesManifest,
} from '../lib/images-manifest'
import { sha256Hex } from '../lib/sha256'

const bytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 1, 2, 3, 4])
const checksum = sha256Hex(bytes)

function manifestWith(overrides: Record<string, unknown> = {}): ImagesManifest {
  return {
    schemaVersion: '1.0',
    sourcePdf: 'sample.pdf',
    pageCount: 10,
    renderDpi: 300,
    figures: {
      'fig-3-5': {
        figureId: 'fig-3-5',
        figureLabel: 'Fig 3.5',
        sourcePage: 3,
        classification: 'ecg_waveform',
        x: 10,
        y: 20,
        width: 400,
        height: 120,
        aspectRatio: 3.3333,
        dpi: 300,
        filePath: 'assets/processed/fig-3-5.png',
        sourceFilePath: 'assets/source/fig-3-5.png',
        checksum,
        sourceChecksum: checksum,
        widthPx: 1600,
        heightPx: 480,
        caption: 'ECG strip',
        hasVector: false,
        hasRaster: true,
        status: 'extracted',
        ...overrides,
      },
    },
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('images manifest', () => {
  it('accepts a finalized manifest with checksummed entries', () => {
    expect(validateImagesManifest(manifestWith())).toEqual({ ok: true, errors: [] })
  })

  it('rejects plan entries and empty checksums', () => {
    const result = validateImagesManifest(manifestWith({ status: 'planned', checksum: '' }))
    expect(result.ok).toBe(false)
    expect(result.errors.join(' ')).toContain('not finalized')
    expect(result.errors.join(' ')).toContain('checksum')
  })

  it('loads a figure through the manifest and verifies its bytes', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes.slice().buffer })))
    const figures = await loadImagesManifestFigures(manifestWith())
    expect(figures).toHaveLength(1)
    expect(figures[0].id).toBe('fig-3-5')
    expect(figures[0].src).toBe('/assets/processed/fig-3-5.png')
    expect(figures[0].sha256).toBe(checksum)
    expect(figures[0].imageClass).toBe('ecg_waveform')
    expect(figures[0].provenance!.sourcePage).toBe(3)
  })

  it('fails loudly on a 404 instead of silently returning a broken figure', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) })))
    await expect(loadImagesManifestFigures(manifestWith())).rejects.toThrow(/IMAGE_MANIFEST_ASSET_MISSING/)
  })

  it('fails loudly when the file bytes do not match the manifest checksum', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer })))
    await expect(loadImagesManifestFigures(manifestWith())).rejects.toThrow(/IMAGE_MANIFEST_CHECKSUM_MISMATCH/)
  })

  it('resolves a requested figure id by exact key or controlled normalization only', () => {
    const manifest = manifestWith()
    expect(getFigureById(manifest, 'fig-3-5')?.figureId).toBe('fig-3-5')
    expect(getFigureById(manifest, 'Fig 3.5')?.figureId).toBe('fig-3-5')
    expect(getFigureById(manifest, 'figure 3.5')?.figureId).toBe('fig-3-5')
    expect(getFigureById(manifest, 'Fig 3.6')).toBeUndefined()
    expect(normalizeFigureId('  Figure 3.5 ')).toBe('3-5')
  })

  it('matches a manifest to the document it was extracted from, and nothing else', () => {
    const manifest = { ...manifestWith(), sourcePdfSha256: 'aaaa' }
    expect(manifestMatchesSource(manifest, { name: 'other.pdf', sha256: 'aaaa' })).toBe(true)
    expect(manifestMatchesSource(manifest, { name: 'sample.pdf', sha256: 'bbbb' })).toBe(false)
    expect(manifestMatchesSource(manifestWith(), { name: 'sample.pdf' })).toBe(true)
    expect(manifestMatchesSource(manifestWith(), { name: 'other.pdf' })).toBe(false)
  })
})
