import type { Figure } from './types'
import { classifyFigure } from './image-classification'
import { figureImageSrc } from './types'

export const TARGET_MEDICAL_IMAGES = 10
export const INFOGRAPHIC_TARGET = 4
export const INFOGRAPHIC_MIN = 1
export const INFOGRAPHIC_MAX = 7

export type ImageAllocation = {
  target: number
  infographics: number
  medical: number
}

export type ImageSourceCounts = {
  R1: number
  R2: number
  R3: number
}

export function isInfographic(figure: Figure): boolean {
  if (figure.tier === 'generated_svg') return true
  if ((figure.medicalFigureType ?? '').toUpperCase() === 'INFOGRAPHIC') return true
  return false
}

const PLACEHOLDER_MARKERS = /replace\s+with\s+real\s+image|placeholder|sample|unverified\s+mockup|mockup/i

export function hasValidImage(figure: Figure): boolean {
  const src = figureImageSrc(figure)
  if (!src || !src.trim()) return false
  if (!figure.sha256 || !figure.sha256.trim()) return false
  const haystack = `${src} ${figure.caption ?? ''} ${figure.alt ?? ''} ${figure.topic ?? ''}`
  if (PLACEHOLDER_MARKERS.test(haystack)) return false
  return true
}

export function determineInfographicCount(subject: string): number {
  const text = (subject || '').toLowerCase()
  let count = INFOGRAPHIC_TARGET

  if (/histopatholog|pathology|microscopy|histology/.test(text)) count = 1
  else if (/cardiology|cardiac|ecg|electrocardi/.test(text)) count = 2
  else if (/clinical medicine|clinical practice/.test(text)) count = 2
  else if (/anatomy|anatomical|cross-section/.test(text)) count = 6
  else if (/pharmacology|drug|pharmacologic/.test(text)) count = 6
  else if (/diagnostic|diagnosis/.test(text)) count = 1

  return Math.min(INFOGRAPHIC_MAX, Math.max(INFOGRAPHIC_MIN, count))
}

export function allocateImageSlots(subject: string): ImageAllocation {
  const infographics = determineInfographicCount(subject)
  return {
    target: TARGET_MEDICAL_IMAGES,
    infographics,
    medical: TARGET_MEDICAL_IMAGES - infographics,
  }
}

export function countSources(figures: Figure[]): ImageSourceCounts {
  const counts: ImageSourceCounts = { R1: 0, R2: 0, R3: 0 }
  for (const figure of figures) {
    if (figure.source === 'R1') counts.R1++
    else if (figure.source === 'R2') counts.R2++
    else if (figure.source === 'R3') counts.R3++
  }
  return counts
}

export function dedupeFigures(figures: Figure[]): Figure[] {
  const seen = new Set<string>()
  const result: Figure[] = []
  for (const figure of figures) {
    if (!hasValidImage(figure)) continue
    const key = figure.sha256 ?? ''
    if (key && seen.has(key)) continue
    if (key) seen.add(key)
    result.push(figure)
  }
  return result
}

export function selectDistributedFigures(figures: Figure[], subject: string): Figure[] {
  const allocation = allocateImageSlots(subject)
  const valid = dedupeFigures(figures).filter((figure) => classifyFigure(figure, subject).accepted)
  const infographics = valid.filter(isInfographic)
  const medical = valid.filter((f) => !isInfographic(f))

  const selected: Figure[] = []
  const selectedHashes = new Set<string>()

  const take = (pool: Figure[], limit: number) => {
    let taken = 0
    for (const figure of pool) {
      if (taken >= limit) break
      const key = figure.sha256 ?? ''
      if (key && selectedHashes.has(key)) continue
      selected.push(figure)
      if (key) selectedHashes.add(key)
      taken++
    }
  }

  take(infographics, allocation.infographics)
  take(medical, allocation.medical)

  // Fill any remaining slots with any eligible unique figure (never duplicates).
  if (selected.length < allocation.target) {
    take([...infographics, ...medical], allocation.target - selected.length)
  }

  return selected.slice(0, allocation.target)
}
