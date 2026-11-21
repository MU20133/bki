import type { DesignPalette } from './types'

type RGB = [number, number, number]

export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '')
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
}

export function rgbToHex([r, g, b]: RGB) {
  return `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`.toUpperCase()
}

function luminance([r, g, b]: RGB) {
  const c = [r, g, b].map((v) => {
    const s = v / 255
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

export function contrastRatio(a: string, b: string) {
  const la = luminance(hexToRgb(a))
  const lb = luminance(hexToRgb(b))
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)
}

function saturation([r, g, b]: RGB) {
  const max = Math.max(r, g, b) / 255
  const min = Math.min(r, g, b) / 255
  const l = (max + min) / 2
  if (max === min) return 0
  return l > 0.5 ? (max - min) / (2 - max - min) : (max - min) / (max + min)
}

function distance(a: RGB, b: RGB) {
  return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2)
}

/** Exact colors from the sample (no quantization) so Paper/Primary/Text/Accent are copied literally. */
export function extractSwatches(data: Uint8ClampedArray, maxSwatches = 8): string[] {
  const counts = new Map<number, { count: number; rgb: RGB }>()
  for (let i = 0; i < data.length; i += 16) {
    if (data[i + 3] < 200) continue
    const r = data[i]
    const g = data[i + 1]
    const b = data[i + 2]
    const key = (r << 16) | (g << 8) | b
    const hit = counts.get(key) ?? { count: 0, rgb: [r, g, b] as RGB }
    hit.count++
    counts.set(key, hit)
  }
  const sorted = [...counts.values()].sort((a, b) => b.count - a.count)
  const picked: RGB[] = []
  for (const c of sorted) {
    if (picked.every((p) => distance(p, c.rgb) > 48)) picked.push(c.rgb)
    if (picked.length >= maxSwatches) break
  }
  return picked.map(rgbToHex)
}

export function classifyPalette(swatches: string[]): DesignPalette {
  const fallback: DesignPalette = {
    background: '#FFFFFF',
    text: '#1A1A1A',
    primary: '#1F4E79',
    accent: '#C8102E',
    muted: '#6B7280',
  }
  if (swatches.length === 0) return fallback
  const items = swatches.map((hex) => ({ hex, rgb: hexToRgb(hex), lum: luminance(hexToRgb(hex)) }))
  const background = items[0].hex
  const bgLum = items[0].lum
  const darkFirst = bgLum < 0.4
  const textCandidate = [...items.slice(1)].sort((a, b) =>
    darkFirst ? b.lum - a.lum : a.lum - b.lum,
  )[0]
  const text =
    textCandidate && contrastRatio(textCandidate.hex, background) >= 4.5
      ? textCandidate.hex
      : darkFirst
        ? '#F5F5F5'
        : '#1A1A1A'
  const chromatic = items
    .filter((i) => i.hex !== background && i.hex !== text)
    .map((i) => ({ ...i, sat: saturation(i.rgb) }))
    .filter((i) => i.sat > 0.25)
  const primary = chromatic[0]?.hex ?? fallback.primary
  const accent = chromatic.find((c) => distance(c.rgb, hexToRgb(primary)) > 80)?.hex ?? chromatic[1]?.hex ?? fallback.accent
  const neutral = items.find((i) => saturation(i.rgb) < 0.15 && i.hex !== background && i.hex !== text)
  return {
    background,
    text,
    primary,
    accent,
    muted: neutral?.hex ?? fallback.muted,
  }
}
