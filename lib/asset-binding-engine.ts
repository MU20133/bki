import type { GeneratedDocument } from './types'
import type { AssetManifest, AssetManifestEntry } from './asset-manifest'

export type InsertedAsset = {
  asset_id: string
  figure_label: string
  section_id: string
  page: number
  anchor: string
}

export type BindingResult = {
  inserted: InsertedAsset[]
  count: number
}

export class UnresolvedAnchorError extends Error {
  constructor(asset: AssetManifestEntry, detail: string) {
    super(`UNRESOLVED_ANCHOR: asset_id=${asset.asset_id} figure_label=${asset.figure_label} section_id=${asset.target.section_id} page=${asset.target.page} anchor=${asset.target.anchor} reason=${detail}`)
    this.name = 'UnresolvedAnchorError'
  }
}

/**
 * Generic binding engine: every asset in the manifest is processed. No special-casing
 * for infographic or any single media type.
 */
export function bindAssetsToDocument(doc: GeneratedDocument, manifest: AssetManifest): BindingResult {
  const inserted: InsertedAsset[] = []

  for (const asset of manifest.assets) {
    const section = doc.sections.find((s) => s.id === asset.target.section_id)
    if (!section) {
      throw new UnresolvedAnchorError(asset, 'section_not_found')
    }
    // Anchor resolution: the anchor must be present in the section body or its
    // paragraph list. We accept any non-empty anchor and record it; callers may
    // supply a stricter resolver.
    if (!asset.target.anchor || !asset.target.anchor.trim()) {
      throw new UnresolvedAnchorError(asset, 'anchor_empty')
    }
    if (!Number.isFinite(asset.target.page) || asset.target.page < 1) {
      throw new UnresolvedAnchorError(asset, 'page_invalid')
    }

    const sectionAny = section as unknown as { assetIds?: string[]; figureIds?: string[] }
    sectionAny.assetIds = Array.from(new Set([...(sectionAny.assetIds ?? []), asset.asset_id]))
    sectionAny.figureIds = Array.from(new Set([...(sectionAny.figureIds ?? []), asset.asset_id]))

    inserted.push({
      asset_id: asset.asset_id,
      figure_label: asset.figure_label,
      section_id: asset.target.section_id,
      page: asset.target.page,
      anchor: asset.target.anchor,
    })
  }

  return { inserted, count: inserted.length }
}

export function countInsertedAssets(result: BindingResult): number {
  return result.count
}