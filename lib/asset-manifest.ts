export type AssetMediaType =
  | 'clinical_photo'
  | 'ecg_strip'
  | 'radiology_gray'
  | 'vector_diagram'
  | 'infographic'

export type AssetStatus = 'REAL_SOURCE' | 'VECTOR_ILLUSTRATION' | 'PLACEHOLDER'

export type AssetProvenance = {
  source: string
  author?: string
  license: string
  url_or_file_origin: string
}

export type AssetTarget = {
  section_id: string
  page: number
  anchor: string
}

export type AssetLayout =
  | 'sidebar'
  | 'row'
  | 'wide_horizontal_strip'
  | 'framed_grayscale'
  | 'vector_svg'
  | 'infographic_block'
  | string

export type AssetManifestEntry = {
  asset_id: string
  figure_label: string
  media_type: AssetMediaType
  source_file: string
  sha256: string
  target: AssetTarget
  layout: AssetLayout
  caption: string
  alt_text: string
  required: boolean
  asset_status: AssetStatus
  provenance?: AssetProvenance
  original_page?: number
  render_width_px: number
  render_height_px: number
  source_width_px: number
  source_height_px: number
  effective_dpi: number
  min_source_resolution_px: number
}

export type AssetManifest = {
  version?: string
  book?: string
  assets: AssetManifestEntry[]
}

const REQUIRED_FIELDS: (keyof AssetManifestEntry)[] = [
  'asset_id',
  'figure_label',
  'media_type',
  'source_file',
  'sha256',
  'target',
  'layout',
  'caption',
  'alt_text',
  'required',
  'asset_status',
  'render_width_px',
  'render_height_px',
  'source_width_px',
  'source_height_px',
  'effective_dpi',
  'min_source_resolution_px',
]

const REQUIRED_TARGET_FIELDS: (keyof AssetTarget)[] = ['section_id', 'page', 'anchor']

export function validateAssetManifest(manifest: AssetManifest): { ok: boolean; errors: string[] } {
  const errors: string[] = []
  if (!manifest || !Array.isArray(manifest.assets)) {
    return { ok: false, errors: ['manifest.assets must be an array'] }
  }

  const assetIds = new Set<string>()
  const figureLabels = new Set<string>()

  manifest.assets.forEach((asset, index) => {
    const loc = `assets[${index}]`
    for (const field of REQUIRED_FIELDS) {
      if (asset == null || asset[field] === undefined || asset[field] === null || asset[field] === '') {
        errors.push(`${loc}: missing required field "${field}"`)
      }
    }
    if (asset?.target) {
      for (const field of REQUIRED_TARGET_FIELDS) {
        if (asset.target[field] === undefined || asset.target[field] === null || asset.target[field] === '') {
          errors.push(`${loc}.target: missing required field "${field}"`)
        }
      }
    }
    if (asset?.asset_id) {
      if (assetIds.has(asset.asset_id)) errors.push(`${loc}: duplicate asset_id "${asset.asset_id}"`)
      assetIds.add(asset.asset_id)
    }
    if (asset?.figure_label) {
      if (figureLabels.has(asset.figure_label)) errors.push(`${loc}: duplicate figure_label "${asset.figure_label}"`)
      figureLabels.add(asset.figure_label)
    }
    const allowedTypes: AssetMediaType[] = ['clinical_photo', 'ecg_strip', 'radiology_gray', 'vector_diagram', 'infographic']
    const allowedStatuses: AssetStatus[] = ['REAL_SOURCE', 'VECTOR_ILLUSTRATION']
    if (asset?.asset_status && !allowedStatuses.includes(asset.asset_status)) {
      errors.push(`${loc}: invalid asset_status "${asset.asset_status}"`)
    }
    if (asset?.asset_status === 'PLACEHOLDER') {
      errors.push(`${loc}: PLACEHOLDER assets are forbidden`)
    }
    const placeholderMarkers = /replace\s+with\s+real\s+image|placeholder|sample|unverified\s+mockup|mockup/i
    if (placeholderMarkers.test(`${asset?.caption ?? ''} ${asset?.alt_text ?? ''} ${asset?.source_file ?? ''}`)) {
      errors.push(`${loc}: placeholder text detected`)
    }
    if (asset?.asset_status === 'REAL_SOURCE') {
      if (!asset.provenance || !asset.provenance.source || !asset.provenance.license || !asset.provenance.url_or_file_origin) {
        errors.push(`${loc}: REAL_SOURCE requires provenance with source, license, and url_or_file_origin`)
      }
    }
    if (asset?.media_type && !allowedTypes.includes(asset.media_type)) {
      errors.push(`${loc}: invalid media_type "${asset.media_type}"`)
    }
    for (const numField of ['render_width_px', 'render_height_px', 'source_width_px', 'source_height_px', 'effective_dpi', 'min_source_resolution_px'] as const) {
      const v = asset?.[numField]
      if (typeof v !== 'number' || !Number.isFinite(v) || v <= 0) {
        errors.push(`${loc}: ${numField} must be a positive number`)
      }
    }
    if (typeof asset?.effective_dpi === 'number' && asset.effective_dpi < 300) {
      errors.push(`${loc}: effective_dpi must be at least 300`)
    }
  })

  return { ok: errors.length === 0, errors }
}

export function assertAssetManifest(manifest: AssetManifest): void {
  const { ok, errors } = validateAssetManifest(manifest)
  if (!ok) {
    throw new Error(`INVALID_ASSET_MANIFEST: ${errors.join('; ')}`)
  }
}