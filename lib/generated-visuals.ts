import { splitSentences } from './image-purification'
import type { GeneratedDocument } from './types'

/**
 * Visuals generated from the booklet's own structured content.
 *
 * Nothing here is fetched and no clinical value is invented: the chart plots
 * the length of each section (a property of the generated text) and the mind
 * map branches are the booklet's own section headings plus their opening
 * sentence. Both are deterministic SVG so the screen preview and the PDF path
 * render the same markup.
 */

const esc = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const shorten = (value: string, max: number) => {
  const clean = value.replace(/\s+/g, ' ').trim()
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean
}

export type ChartEntry = { label: string; value: number }

export type ContentChart = {
  heading: string
  caption: string
  unit: string
  series: ChartEntry[]
}

export type MindMapBranch = { label: string; items: string[] }

export type TopicMindMap = {
  heading: string
  root: string
  caption: string
  branches: MindMapBranch[]
}

export const CONTENT_CHART_TITLE = 'Content depth by section'

/** Sentences per section: a real property of this booklet, never a clinical claim. */
export function buildContentChart(doc: GeneratedDocument, maxBars = 6): ContentChart {
  const series = doc.sections.slice(0, maxBars).map((section) => ({
    label: shorten(section.heading, 34),
    value: splitSentences(section.body).length,
  }))
  return {
    heading: CONTENT_CHART_TITLE,
    caption: 'Sentences contributed by each section of this booklet.',
    unit: '',
    series: series.length ? series : [{ label: shorten(doc.title, 34), value: 1 }],
  }
}

/** Root = booklet topic, branches = its own sections and opening sentences. */
export function buildTopicMindMap(doc: GeneratedDocument, maxBranches = 5): TopicMindMap {
  const branches = doc.sections.slice(0, maxBranches).map((section) => {
    const opening = splitSentences(section.body)[0] ?? ''
    return {
      label: shorten(section.heading, 30),
      items: opening ? [shorten(opening, 74)] : [],
    }
  })
  return {
    heading: 'Topic map',
    root: shorten(doc.title, 28),
    caption: 'Topic and section map built from this booklet.',
    branches: branches.length ? branches : [{ label: shorten(doc.title, 30), items: [] }],
  }
}

export function renderBarChartSvg(series: ChartEntry[], options: { title: string; unit?: string }): string {
  const width = 720
  const rowHeight = 52
  const top = 56
  const bottom = 22
  const left = 250
  const right = 64
  const rows = Math.max(1, series.length)
  const height = top + rows * rowHeight + bottom
  const max = Math.max(1, ...series.map((entry) => entry.value))
  const plotWidth = width - left - right
  const unit = options.unit ?? ''
  const bars = series
    .map((entry, index) => {
      const y = top + index * rowHeight
      const barWidth = Math.max(2, Math.round((entry.value / max) * plotWidth))
      return `<g>
    <text x="${left - 12}" y="${y + 20}" text-anchor="end" font-size="13" fill="#334155">${esc(shorten(entry.label, 34))}</text>
    <rect x="${left}" y="${y + 5}" width="${barWidth}" height="22" rx="4" fill="#1E3A5F" opacity="${1 - index * 0.12}"/>
    <text x="${left + barWidth + 8}" y="${y + 21}" font-size="12" font-weight="700" fill="#0F172A">${entry.value}${esc(unit)}</text>
  </g>`
    })
    .join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%" role="img" aria-label="${esc(options.title)}">
  <title>${esc(options.title)}</title>
  <rect width="${width}" height="${height}" fill="#FFFFFF"/>
  <text x="24" y="30" font-size="15" font-weight="800" fill="#1E3A5F">${esc(options.title)}</text>
  ${bars}
</svg>`
}

export function renderMindMapSvg(
  root: string,
  branches: MindMapBranch[],
  options: { title: string },
): string {
  const width = 720
  const height = 420
  const rootX = 26
  const rootW = 198
  const branchX = 286
  const branchW = 408
  const count = Math.max(1, branches.length)
  const slot = (height - 48) / count
  const rootY = height / 2 - 44
  const centreY = height / 2

  const nodes = branches
    .map((branch, index) => {
      const y = 30 + index * slot
      const boxH = Math.min(slot - 10, 76)
      const item = branch.items[0] ?? ''
      return `<g>
    <path d="M${rootX + rootW} ${centreY} C ${rootX + rootW + 36} ${centreY}, ${branchX - 36} ${y + boxH / 2}, ${branchX} ${y + boxH / 2}" fill="none" stroke="#94A3B8" stroke-width="2"/>
    <rect x="${branchX}" y="${y}" width="${branchW}" height="${boxH}" rx="8" fill="#F8FAFC" stroke="#CBD5E1"/>
    <text x="${branchX + 14}" y="${y + 24}" font-size="13" font-weight="700" fill="#1E3A5F">${esc(shorten(branch.label, 40))}</text>
    ${item ? `<text x="${branchX + 14}" y="${y + 46}" font-size="11" fill="#334155">${esc(shorten(item, 62))}</text>` : ''}
  </g>`
    })
    .join('')

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="100%" height="100%" role="img" aria-label="${esc(options.title)}">
  <title>${esc(options.title)}</title>
  <rect width="${width}" height="${height}" fill="#FFFFFF"/>
  <rect x="${rootX}" y="${rootY}" width="${rootW}" height="88" rx="12" fill="#1E3A5F"/>
  <text x="${rootX + rootW / 2}" y="${rootY + 38}" text-anchor="middle" font-size="13" font-weight="800" fill="#FFFFFF">${esc(shorten(root, 28))}</text>
  <text x="${rootX + rootW / 2}" y="${rootY + 60}" text-anchor="middle" font-size="10" fill="#CBD5E1">TOPIC</text>
  ${nodes}
</svg>`
}
