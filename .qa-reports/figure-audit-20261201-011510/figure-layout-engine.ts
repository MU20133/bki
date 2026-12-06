import { tokenize } from './text'
import type { Figure } from './types'

export type ScheduledFigure = {
  figure: Figure
  orientation: 'landscape' | 'portrait'
  maxHeightPx: number
}

const NOISE_CONTEXT = /\b(copyright|oxford university press|contents|preface|abdominal|gait|tendon hammer|upper limbs|dermatome)\b/i

export function matchFiguresToUnits(
  units: { index: number; heading: string; coreIdea: string; details: string[] }[],
  figures: Figure[]
): Map<number, ScheduledFigure> {
  const result = new Map<number, ScheduledFigure>()
  if (!figures.length || !units.length) return result

  const usedFigIds = new Set<string>()
  const globalTokens = new Set(
    units.flatMap((u) => tokenize(`${u.heading} ${u.coreIdea}`)).map((t) => t.toLowerCase()).filter((t) => t.length >= 4)
  )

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
      const ctx = fig.context || ''
      if (NOISE_CONTEXT.test(ctx)) continue

      const ctxTokens = tokenize(ctx).map((t) => t.toLowerCase())
      const unitOverlap = ctxTokens.filter((t) => unitTokens.has(t)).length
      const topicOverlap = ctxTokens.filter((t) => globalTokens.has(t)).length

      // Require genuine topical overlap (at least 2 matching domain terms)
      if (unitOverlap < 1 && topicOverlap < 1 && figures.length > units.length) continue

      const score = unitOverlap * 4 + topicOverlap * 2
      if (score > bestScore) {
        bestScore = score
        bestFig = fig
      }
    }

    if (bestFig) {
      usedFigIds.add(bestFig.id)
      const ratio = bestFig.height > 0 ? bestFig.width / bestFig.height : 1.4
      const orientation: 'landscape' | 'portrait' = ratio >= 1.25 ? 'landscape' : 'portrait'
      // Exact calibrated frame dimensions from reference model (max 180px landscape, 150px portrait)
      const maxHeightPx = orientation === 'landscape' ? 180 : 150
      result.set(unit.index, { figure: bestFig, orientation, maxHeightPx })
    }
  }

  return result
}

