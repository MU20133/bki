import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const outDir = path.resolve(process.argv[2] ?? '.e2e/runs/audit')
const url = process.argv[3]
if (!url) throw new Error('usage: node .e2e/audit.mjs <outDir> <url>')
await mkdir(outDir, { recursive: true })

const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage({ viewport: { width: 1000, height: 1400 } })
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text().slice(0, 300))
})

await page.goto(url, { waitUntil: 'domcontentloaded' })
const started = Date.now()
let state = null
for (let i = 0; i < 900; i++) {
  state = await page.evaluate(() => window.__E2E ?? null).catch(() => null)
  if (state) break
  if (i % 15 === 0) {
    const status = await page.locator('#e2e-status').innerText().catch(() => '?')
    console.log(`[${Math.round((Date.now() - started) / 1000)}s] ${status.replace(/\s+/g, ' ').slice(0, 200)}`)
  }
  await page.waitForTimeout(2000)
}
if (!state || state.status !== 'done') {
  console.error('FAILED', state?.error ?? 'timeout', errors.slice(0, 5))
  await browser.close()
  process.exit(1)
}

const { html } = state.result.artifacts
const pdfBase64 = await page.evaluate(async () => {
  const buffer = new Uint8Array(await window.__E2E_FILE.pdf.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < buffer.length; i += chunk) binary += String.fromCharCode(...buffer.subarray(i, i + chunk))
  return btoa(binary)
})
await writeFile(path.join(outDir, 'booklet.html'), html, 'utf8')
const pdf = Buffer.from(pdfBase64, 'base64')
await writeFile(path.join(outDir, 'booklet.pdf'), pdf)

// ---- geometry audit of the real rendered DOM -------------------------------
const htmlPage = await browser.newPage({ viewport: { width: 1200, height: 1600 } })
await htmlPage.goto('about:blank')
await htmlPage.setContent(html, { waitUntil: 'load' })
await htmlPage.waitForTimeout(1200)

const geometry = await htmlPage.evaluate(() => {
  const result = { pages: [], problems: [], imageCount: 0, figureCount: 0, overlapping: 0, clipped: 0 }
  const pages = [...document.querySelectorAll('section.page')]
  for (const [index, page] of pages.entries()) {
    const pageNo = Number(page.dataset.page)
    const total = Number(page.dataset.total)
    const pageRect = page.getBoundingClientRect()
    const footer = page.querySelector('footer.tail')
    const footerRect = footer ? footer.getBoundingClientRect() : null
    const bottom = page.querySelector('.page-bottom')
    const info = {
      pageNo,
      total,
      footerNumber: footer?.querySelector('.tail-page')?.textContent?.trim() ?? null,
      bottomZone: Boolean(bottom),
      visuals: 0,
      images: 0,
      topZoneImages: 0,
      brokenImages: 0,
      overflow: Math.max(0, page.scrollHeight - page.clientHeight),
      clipped: 0,
      overlaps: 0,
      bottomBottom: null,
      footerTop: footerRect ? Number((footerRect.top - pageRect.top).toFixed(1)) : null,
    }

    const top = page.querySelector('.page-top')
    info.textOverflow = top ? Math.max(0, top.scrollHeight - top.clientHeight) : 0
    if (info.textOverflow > 2) {
      info.textClipped = true
      result.problems.push(`page ${pageNo}: text zone overflows by ${info.textOverflow}px`)
    }

    if (bottom) {
      const bRect = bottom.getBoundingClientRect()
      info.bottomBottom = Number((bRect.bottom - pageRect.top).toFixed(1))
      const slots = [...bottom.querySelectorAll('.visual-slot')]
      info.visuals = slots.length
      const rects = []
      for (const slot of slots) {
        const r = slot.getBoundingClientRect()
        rects.push(r)
        if (r.bottom > bRect.bottom + 1 || r.top < bRect.top - 1 || r.right > bRect.right + 1 || r.left < bRect.left - 1) {
          info.clipped += 1
          result.problems.push(`page ${pageNo}: visual clipped by its zone`)
        }
        if (footerRect && r.bottom > footerRect.top + 1) {
          info.clipped += 1
          result.problems.push(`page ${pageNo}: visual runs into the footer`)
        }
        if (r.height < 4 || r.width < 4) {
          result.problems.push(`page ${pageNo}: visual has no drawn size`)
        }
      }
      // pairwise overlap of the visual slots (only direct neighbours can overlap)
      for (let i = 0; i < rects.length; i++) {
        for (let j = i + 1; j < rects.length; j++) {
          const a = rects[i]
          const b = rects[j]
          const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left))
          const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top))
          if (ix * iy > 4) {
            info.overlaps += 1
            result.problems.push(`page ${pageNo}: visual ${i + 1} overlaps visual ${j + 1} by ${Math.round(ix)}x${Math.round(iy)}px`)
          }
        }
      }
      if (bRect.bottom > pageRect.bottom + 1) result.problems.push(`page ${pageNo}: bottom zone overflows the sheet`)
    }

    const bottomImgs = bottom ? [...bottom.querySelectorAll('img')] : []
    const topImgs = [...page.querySelectorAll('.page-top img')]
    info.images = bottomImgs.length
    info.topZoneImages = topImgs.length
    for (const img of [...bottomImgs, ...topImgs]) {
      if (!img.naturalWidth) info.brokenImages += 1
    }
    info.figures = bottom ? bottom.querySelectorAll('figure.fig').length : 0
    result.imageCount += bottomImgs.length + topImgs.length
    result.figureCount += info.figures
    result.overlapping += info.overlaps
    result.clipped += info.clipped
    result.pages.push(info)
  }
  return result
})

// ---- screenshots of every rendered page ------------------------------------
const shots = path.join(outDir, 'pages')
await mkdir(shots, { recursive: true })
const rendered = await browser.newPage({ viewport: { width: 1000, height: 1400 } })
await rendered.goto('about:blank')
await rendered.setContent(html, { waitUntil: 'load' })
await rendered.waitForTimeout(1200)
const pageCount = await rendered.locator('section.page').count()
for (let i = 0; i < pageCount; i++) {
  await rendered.locator('section.page').nth(i).screenshot({ path: path.join(shots, `page-${String(i + 1).padStart(2, '0')}.png`) })
}

const summary = {
  url,
  input: state.result.input,
  figures: state.result.figures?.length ?? null,
  imageAudit: state.result.imageAudit,
  imageGate: state.result.imageGate,
  exclusions: state.result.exclusions,
  pdfAudit: { numPages: state.result.pdfAudit?.numPages, bytes: pdf.length, inkMin: Math.min(...(state.result.pdfAudit?.ink ?? [0])), inkMax: Math.max(...(state.result.pdfAudit?.ink ?? [0])) },
  sectionsWithFigures: (state.result.sections ?? []).filter((s) => s.figures > 0).map((s) => `${s.id}:${s.figures}`),
  geometry: { ...geometry, pages: geometry.pages.slice(0, 60) },
  errors: errors.slice(0, 10),
}
await writeFile(path.join(outDir, 'audit.json'), JSON.stringify(summary, null, 2), 'utf8')
console.log(JSON.stringify(summary, null, 2))
await browser.close()
