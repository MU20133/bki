import { chromium } from 'playwright-core'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

const outDir = path.resolve(process.argv[2] ?? '.qa-reports/e2e-run')
await mkdir(outDir, { recursive: true })
const browser = await chromium.launch({ channel: 'chrome', headless: true })
const page = await browser.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
const consoleLines = []
page.on('console', (m) => consoleLines.push(`${m.type()}: ${m.text()}`))

await page.goto(process.argv[3] ?? 'http://localhost:3100/e2e', { waitUntil: 'domcontentloaded' })
let state
for (let i = 0; i < 400; i++) {
  state = await page.evaluate(() => window.__E2E ?? null).catch(() => null)
  if (state) break
  await page.waitForTimeout(2000)
}
if (!state || state.status !== 'done') {
  console.error('FAILED', state?.error ?? 'timeout', errors)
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
await writeFile(path.join(outDir, 'booklet.pdf'), Buffer.from(pdfBase64, 'base64'))
const figures = state.result.figures
for (const figure of figures) {
  const base64 = figure.src?.includes(',') ? figure.src.split(',')[1] : ''
  if (base64) await writeFile(path.join(outDir, `${figure.id}.png`), Buffer.from(base64, 'base64'))
}
const summary = { ...state.result, artifacts: { htmlChars: html.length, pdfBytes: Buffer.from(pdfBase64, 'base64').byteLength }, figures: figures.map(({ src, ...rest }) => rest) }
await writeFile(path.join(outDir, 'result.json'), JSON.stringify(summary, null, 2))
await writeFile(path.join(outDir, 'console.log'), consoleLines.join('\n'))
console.log(JSON.stringify({
  input: summary.input,
  qa: summary.qa,
  imageAudit: summary.imageAudit,
  pdf: { filename: summary.pdfAudit.filename, numPages: summary.pdfAudit.numPages, bytes: summary.pdfAudit.bytes, inkMin: Math.min(...summary.pdfAudit.ink), inkMax: Math.max(...summary.pdfAudit.ink) },
  figures: summary.figures,
  sectionsWithFigures: summary.sections.filter((s) => s.figures > 0).map((s) => `${s.id}:${s.figures}`),
  bodyChars: summary.sections.map((s) => s.bodyChars),
}, null, 2))
await browser.close()
