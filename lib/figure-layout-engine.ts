import { tokenize } from './text'
import type { Figure } from './types'

export type ScheduledFigure = {
  figure: Figure
  orientation: 'landscape' | 'portrait'
  maxHeightPx: number
}

/** Matches each extracted figure to its single most relevant unit without duplicates */
export function matchFiguresToUnits(
  units: { index: number; heading: string; coreIdea: string; details: string[] }[],
  figures: Figure[]
): Map<number, ScheduledFigure> {
  const result = new Map<number, ScheduledFigure>()
  if (!figures.length || !units.length) return result

  const usedFigIds = new Set<string>()

  for (const unit of units) {
    const unitTokens = new Set(
      tokenize(`${unit.heading} ${unit.coreIdea} ${unit.details.slice(0, 2).join(' ')}`)
        .map((t) => t.toLowerCase())
        .filter((t) => t.length >= 4)
    )

    let bestFig: Figure | undefined
    let bestScore = 0

    for (const fig of figures) {
      if (usedFigIds.has(fig.id)) continue
      const ctxTokens = tokenize(fig.context || '').map((t) => t.toLowerCase())
      const overlap = ctxTokens.filter((t) => unitTokens.has(t)).length
      // Slight affinity boost if figure page aligns near unit order
      const score = overlap * 3 + (fig.page === unit.index + 2 ? 1 : 0)
      if (score > bestScore) {
        bestScore = score
        bestFig = fig
      }
    }

    // Fallback to next unused figure only if high-confidence match wasn't found and figures remain
    if (!bestFig && result.size < figures.length) {
      bestFig = figures.find((f) => !usedFigIds.has(f.id))
    }

    if (bestFig) {
      usedFigIds.add(bestFig.id)
      const ratio = bestFig.height > 0 ? bestFig.width / bestFig.height : 1.4
      const orientation: 'landscape' | 'portrait' = ratio >= 1.3 ? 'landscape' : 'portrait'
      const maxHeightPx = orientation === 'landscape' ? 115 : 125
      result.set(unit.index, { figure: bestFig, orientation, maxHeightPx })
    }
  }

  return result
}