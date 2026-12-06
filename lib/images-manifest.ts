import { sha256Hex } from './sha256'
import type { Figure, FigureClass } from './types'

/**
 * The only supported contract for figures extracted from a source PDF.
 *
 * Every figure is an XObject (raster, vector or mixed) that was written to disk at
 * ingest time and checksummed.  Nothing here resolves a filename by convention: the
 * manifest is the lookup table, and a missing asset is a hard error rather than a
 * silently broken image.
 */
export const IMAGE_CLASSIFICATIONS = [
  'clinical_photo',
  'ecg_waveform',
  'radiology',
  'diagram_algo',
  'ambiguous',
] as const

export type ImageClassification = (typeof IMAGE_CLASSIFICATIONS)[number]

export type ImageManifestTextItem = {
  text: string
  bbox: [number, number, number, number]
  origin?: [number, number]
  font?: string
  size?: number
}

export type ImageManifestEntry = {
  figureId: string
  figureLabel?: string | null
  sourcePage: number
  classification: ImageClassification
  classificationReason?: string
  x: number
  y: number
  width: number
  height: number
  aspectRatio: number
  dpi: number
  filePath: string
  sourceFilePath: string
  textLayerPath?: string | null
  checksum: string
  sourceChecksum: string
  widthPx: number
  heightPx: number
  sourceWidthPx?: number
  sourceHeightPx?: number
  sourceDpi?: number
  upscaled?: boolean
  caption?: string
  pageWidth?: number
  pageHeight?: number
  widthFraction?: number
  heightFraction?: number
  hasRaster?: boolean
  hasVector?: boolean
  labelCount?: number
  textContentItems?: ImageManifestTextItem[]
  status?: 'planned' | 'extracted' | 'failed'
  failureReason?: string
}

export type ImagesManifest = {
  schemaVersion: string
  sourcePdf: string
  sourcePdfSha256?: string
  pageCount: number
  pagesExtracted?: number
  renderDpi: number
  minEffectiveDpi?: number
  classifications?: string[]
  figures: Record<string, ImageManifestEntry>
}

const REQUIRED_ENTRY_FIELDS: (keyof ImageManifestEntry)[] = [
  'figureId',
  'sourcePage',
  'classification',
  'x',
  'y',
  'width',
  'height',
  'aspectRatio',
  'dpi',
  'filePath',
  'sourceFilePath',
  'checksum',
  'sourceChecksum',
  'widthPx',
  'heightPx',
]

export function validateImagesManifest(manifest: ImagesManifest): { ok: boolean; errors: string[] } {
  const errors: string[] = []
  if (!manifest || typeof manifest !== 'object') {
    return { ok: false, errors: ['manifest must be an object'] }
  }
  if (manifest.schemaVersion !== '1.0') {
    errors.push(`unsupported schemaVersion "${manifest.schemaVersion}"`)
  }
  if (!manifest.figures || typeof manifest.figures !== 'object' || Array.isArray(manifest.figures)) {
    return { ok: false, errors: ['manifest.figures must be an object keyed by figureId'] }
  }

  for (const [key, entry] of Object.entries(manifest.figures)) {
    const loc = `figures[${key}]`
    if (!entry || typeof entry !== 'object') {
      errors.push(`${loc}: entry must be an object`)
      continue
    }
    for (const field of REQUIRED_ENTRY_FIELDS) {
      if (entry[field] === undefined || entry[field] === null || entry[field] === '') {
        errors.push(`${loc}: missing required field "${field}"`)
      }
    }
    if (entry.figureId && entry.figureId !== key) {
      errors.push(`${loc}: figureId "${entry.figureId}" does not match its manifest key`)
    }
    if (entry.status && entry.status !== 'extracted') {
      errors.push(`${loc}: manifest is not finalized (status=${entry.status})`)
    }
    if (entry.classification && !IMAGE_CLASSIFICATIONS.includes(entry.classification)) {
      errors.push(`${loc}: invalid classification "${entry.classification}"`)
    }
    for (const field of ['x', 'y', 'width', 'height', 'aspectRatio', 'dpi', 'widthPx', 'heightPx'] as const) {
      const value = entry[field]
      if (typeof value !== 'number' || !Number.isFinite(value)) {
        errors.push(`${loc}: ${field} must be a finite number`)
      }
    }
    if (typeof entry.width === 'number' && entry.width <= 0) errors.push(`${loc}: width must be positive`)
    if (typeof entry.height === 'number' && entry.height <= 0) errors.push(`${loc}: height must be positive`)
    if (typeof entry.dpi === 'number' && entry.dpi < 200) errors.push(`${loc}: dpi below 200 for print`)
    for (const field of ['filePath', 'sourceFilePath'] as const) {
      const path = entry[field]
      if (typeof path !== 'string') continue
      if (!path.startsWith('assets/')) errors.push(`${loc}: ${field} must live under assets/`)
      if (path.includes('..') || path.includes('\\')) errors.push(`${loc}: ${field} must be a clean posix relative path`)
    }
    if (typeof entry.checksum === 'string' && !/^[0-9a-f]{64}$/i.test(entry.checksum)) {
      errors.push(`${loc}: checksum must be a 64-character SHA-256 hex digest`)
    }
  }

  if (errors.length === 0 && Object.keys(manifest.figures).length === 0) {
    errors.push('manifest contains no figures')
  }
  return { ok: errors.length === 0, errors }
}

export function assertImagesManifest(manifest: ImagesManifest): void {
  const { ok, errors } = validateImagesManifest(manifest)
  if (!ok) throw new Error(`INVALID_IMAGES_MANIFEST: ${errors.join('; ')}`)
}

const FIGURE_ID_NOISE = /^(?:figure|fig|table|scheme|chart)\s*/i

/**
 * Controlled normalization of a requested figure identifier.
 *
 * `Fig 3.14`, `fig-3-14`, `Figure 3.14` and `3.14` all resolve to the same key; nothing
 * else is guessed, so a request can never silently land on an unrelated figure.
 */
export function normalizeFigureId(figureId: string): string {
  return figureId
    .replace(/\s+/g, ' ')
    .trim()
    .replace(FIGURE_ID_NOISE, '')
    .replace(/[.\s]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .toLowerCase()
}

/**
 * The single retrieval interface for extracted figures.
 *
 * Exact manifest keys win; otherwise only the normalized form of the same key is
 * accepted.  There is no fuzzy matching and no positional fallback: a miss returns
 * `undefined` so the caller can report it instead of rendering a different image.
 */
export function getFigureById(manifest: ImagesManifest, figureId: string): ImageManifestEntry | undefined {
  const direct = manifest.figures[figureId]
  if (direct) return direct
  const wanted = normalizeFigureId(figureId)
  if (!wanted) return undefined
  for (const entry of Object.values(manifest.figures)) {
    if (normalizeFigureId(entry.figureId) === wanted) return entry
    if (entry.figureLabel && normalizeFigureId(entry.figureLabel) === wanted) return entry
  }
  return undefined
}

/** True when a published manifest was produced from the document now being processed. */
export function manifestMatchesSource(
  manifest: ImagesManifest,
  source: { name?: string; sha256?: string },
): boolean {
  if (source.sha256 && manifest.sourcePdfSha256) return manifest.sourcePdfSha256 === source.sha256
  if (source.name && manifest.sourcePdf) return manifest.sourcePdf === source.name
  return false
}

export function manifestAssetUrl(filePath: string): string {
  if (filePath.startsWith('/')) return filePath
  return `/${filePath.replace(/^\.?\//, '')}`
}

function medicalTypeFor(classification: ImageClassification): Figure['medicalFigureType'] {
  switch (classification) {
    case 'clinical_photo':
      return 'CLINICAL_PHOTO'
    case 'ecg_waveform':
      return 'ECG_DIAGNOSTIC_TRACING'
    case 'radiology':
      return 'RADIOLOGY'
    case 'diagram_algo':
      return 'MEDICAL_DIAGRAM'
    default:
      return 'OTHER_MEDICAL'
  }
}

function visualCategoryFor(classification: ImageClassification): string {
  switch (classification) {
    case 'clinical_photo':
      return 'CLINICAL_PHOTOGRAPH'
    case 'ecg_waveform':
      return 'ECG_TRACING'
    case 'radiology':
      return 'RADIOLOGY_IMAGE'
    case 'diagram_algo':
      return 'MEDICAL_DIAGRAM'
    default:
      return 'UNKNOWN_IMAGE'
  }
}

/**
 * Load every figure through the manifest.  A 404, a checksum mismatch or an
 * unfinalized plan entry fails loudly instead of producing a broken <img>.
 */
export async function loadImagesManifestFigures(
  manifest: ImagesManifest,
  options: { reference?: 1 | 2 | 3; concurrency?: number } = {},
): Promise<Figure[]> {
  assertImagesManifest(manifest)
  const reference = options.reference ?? 2
  const entries = Object.values(manifest.figures).sort(
    (a, b) => a.sourcePage - b.sourcePage || a.y - b.y || a.x - b.x || a.figureId.localeCompare(b.figureId),
  )
  const figures: Array<Figure | undefined> = new Array(entries.length)
  let cursor = 0

  async function worker() {
    while (cursor < entries.length) {
      const index = cursor++
      const entry = entries[index]
      const url = manifestAssetUrl(entry.filePath)
      const response = await fetch(url)
      if (!response.ok) {
        throw new Error(
          `IMAGE_MANIFEST_ASSET_MISSING: figureId=${entry.figureId} page=${entry.sourcePage} url=${url} status=${response.status}`,
        )
      }
      const bytes = new Uint8Array(await response.arrayBuffer())
      if (bytes.byteLength === 0) {
        throw new Error(`IMAGE_MANIFEST_ASSET_EMPTY: figureId=${entry.figureId} url=${url}`)
      }
      const actual = sha256Hex(bytes)
      if (actual !== entry.checksum) {
        throw new Error(
          `IMAGE_MANIFEST_CHECKSUM_MISMATCH: figureId=${entry.figureId} expected=${entry.checksum} actual=${actual}`,
        )
      }
      const classification = entry.classification as ImageClassification
      const caption = (entry.caption || entry.figureLabel || entry.figureId).replace(/\s+/g, ' ').trim()
      figures[index] = {
        id: entry.figureId,
        reference: 1,
        page: entry.sourcePage ?? 1,
        context: caption,
        tier: 'extracted_reference',
        topic: caption,
        relevanceScore: 1,
        dataUrl: url,
        src: url,
        sha256: entry.checksum,
        caption,
        alt: caption,
        width: entry.widthPx,
        height: entry.heightPx,
        provenance: {
          sourceReference: reference,
          sourcePage: entry.sourcePage,
          captionSource: entry.figureLabel ? 'figure_label' : 'page_heading',
          figureId: entry.figureLabel ?? undefined,
          originalCaption: entry.caption,
        },
        imageClass: classification as FigureClass,
        medicalFigureType: medicalTypeFor(classification),
        visualCategory: visualCategoryFor(classification),
        pdfObjectType:
          entry.hasVector && entry.hasRaster ? 'mixed_vector_text' : entry.hasVector ? 'vector' : 'image_xobject',
        colorMode: classification === 'radiology' || classification === 'ecg_waveform' ? 'grayscale' : 'color',
        classificationConfidence: classification === 'ambiguous' ? 0.4 : 0.95,
        nearbyText: entry.classificationReason,
      }
    }
  }

  const concurrency = Math.max(1, Math.min(options.concurrency ?? 8, entries.length))
  await Promise.all(Array.from({ length: concurrency }, () => worker()))
  return figures.filter((figure): figure is Figure => Boolean(figure))
}
