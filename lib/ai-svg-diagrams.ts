import type { ThemeColors } from './types'

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

/** Generates a 4-node connected Concept Map SVG for the opening page */
export function renderOverviewMapSvg(
  nodes: { code: string; label: string; summary: string }[],
  theme: ThemeColors
): string {
  if (!nodes.length) return ''
  const p = theme.primary || '#684A73'
  const s1 = theme.secondary1 || '#218C91'
  const s2 = theme.secondary2 || '#D79A2B'
  const palette = [p, s1, s2, p]
  const w = 166
  const gap = 12

  const items = nodes.slice(0, 4).map((n, i) => {
    const x = 8 + i * (w + gap)
    const c = palette.at(i % palette.length) ?? p
    const arrow = i < Math.min(nodes.length, 4) - 1
      ? `<path d="M ${x + w + 1} 42 L ${x + w + gap - 2} 42" stroke="${s2}" stroke-width="2.2" marker-end="url(#mapArrow)" />`
      : ''
    return `
      <g>
        <rect x="${x}" y="6" width="${w}" height="72" rx="6" fill="#FFFFFF" stroke="${c}" stroke-width="1.6" />
        <rect x="${x}" y="6" width="${w}" height="20" rx="5" fill="${c}" />
        <text x="${x + 8}" y="19" fill="#FFFFFF" font-size="9" font-weight="700" font-family="sans-serif">${esc(n.code)} · ${esc(n.label)}</text>
        <foreignObject x="${x + 7}" y="29" width="${w - 14}" height="45">
          <div xmlns="http://w3.org" style="font-size:8px;line-height:1.25;color:#252733;font-family:sans-serif;overflow:hidden;">
            ${esc(n.summary)}
          </div>
        </foreignObject>
        ${arrow}
      </g>`
  }).join('')

  return `
    <div class="ai-svg-box">
      <div class="ai-svg-caption">CONCEPTUAL OVERVIEW MAP · STRUCTURAL PATHWAY</div>
      <svg viewBox="0 0 720 84" width="100%" height="auto" style="display:block;">
        <defs>
          <marker id="mapArrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="${s2}" />
          </marker>
        </defs>
        ${items}
      </svg>
    </div>`
}

/** Generates a 3-step Mechanism of Action Flow SVG inside study units */
export function renderMechanismFlowSvg(steps: string[], theme: ThemeColors): string {
  const cleanSteps = steps.filter(Boolean).slice(0, 3)
  if (cleanSteps.length < 2) return ''
  const s1 = theme.secondary1 || '#218C91'
  const s2 = theme.secondary2 || '#D79A2B'
  const w = 216
  const gap = 18

  const boxes = cleanSteps.map((st, i) => {
    const x = 6 + i * (w + gap)
    const arrow = i < cleanSteps.length - 1
      ? `<path d="M ${x + w + 2} 25 L ${x + w + gap - 3} 25" stroke="${s2}" stroke-width="2" marker-end="url(#mechArrow)" />`
      : ''
    return `
      <g>
        <rect x="${x}" y="4" width="${w}" height="42" rx="5" fill="#F5F5F8" stroke="${s1}" stroke-width="1.3" />
        <circle cx="${x + 13}" cy="15" r="7" fill="${s1}" />
        <text x="${x + 13}" y="18" text-anchor="middle" fill="#FFFFFF" font-size="8" font-weight="700" font-family="sans-serif">${i + 1}</text>
        <foreignObject x="${x + 24}" y="7" width="${w - 28}" height="36">
          <div xmlns="http://w3.org" style="font-size:7.8px;line-height:1.22;color:#252733;font-family:sans-serif;overflow:hidden;">
            ${esc(st)}
          </div>
        </foreignObject>
        ${arrow}
      </g>`
  }).join('')

  return `
    <div class="mech-flow-wrap">
      <svg viewBox="0 0 690 50" width="100%" height="auto" style="display:block;">
        <defs>
          <marker id="mechArrow" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="${s2}" />
          </marker>
        </defs>
        ${boxes}
      </svg>
    </div>`
}