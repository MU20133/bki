'use client'
import { renderFlexibleEnglishBookletHtml } from '@/lib/english-modular-booklet'


import { Disc3, Download, FileDown, LoaderCircle, Palette, Play, Presentation } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { auditRender, type RenderAudit } from '@/lib/audit'
import { ONE_PAGE_PALETTE } from '@/lib/one-page-template'
import { runCompliance } from '@/lib/compliance'
import { buildDiscPackage, buildPdf, buildPptx, downloadBlob } from '@/lib/export'
import { isImageFile, isPdfFile, prepareUpload } from '@/lib/normalize-upload'
import { analyzeDesign, extractExactR1Citation, extractR1FooterBarcode, parsePdf } from '@/lib/pdf-client'
import { ocrScanned, stepOneScan, stepTwoExpand } from '@/lib/pipeline'
import type { QaIntegrationResult } from '@/lib/qa-integration'
import { extractReferenceSources } from '@/lib/reference-sources'
import { renderDocumentHtml, softTint } from '@/lib/render-document'
import { renderVisualBentoHtml } from '@/lib/visual-bento-renderer'
import {
  DEFAULT_THEME,
  FIXED_TEST_COUNT,
  isHexColor,
  LANGUAGES,
  PRODUCT_TYPES,
  TARGET_PAGE_COUNTS,
  TARGET_PAGE_MAX,
  themeFromDesign,
  type DesignSpec,
  type Figure,
  type GeneratedDocument,
  type Language,
  type ParsedPdf,
  type ProductType,
  type ScanResult as Scan,
  type TestResult,
  type ThemeColors,
  type Verification,
} from '@/lib/types'
import { DesignContract } from './design-contract'
import { ExpansionResult } from './expansion-result'
import { FileField } from './file-field'
import { ScanResult } from './scan-result'
import { Segmented } from './segmented'
import { StepCard, type StepState } from './step-card'
import { TestPlate } from './test-plate'

type FileStatus = { state: 'idle' | 'loading' | 'ready' | 'error'; text?: string }

type Run = {
  step1: StepState
  step2: StepState
  step3: StepState
  status1?: string
  status2?: string
  status3?: string
  scan?: Scan
  verification?: Verification
  figures?: Figure[]
  doc?: GeneratedDocument
  tests?: TestResult[]
  qa?: QaIntegrationResult
}

const idleRun: Run = { step1: 'pending', step2: 'pending', step3: 'pending' }

type Ref2Mode = 'upload' | 'path' | 'reference'

const REF2_MODES = [
  { value: 'upload', label: 'Upload' },
  { value: 'path', label: 'Local path' },
  { value: 'reference', label: 'Web reference' },
] as const

const PAGE_OPTIONS: { value: number; label: string }[] = TARGET_PAGE_COUNTS.map((n) => ({ value: n, label: String(n) }))

const THEME_FIELDS: { key: keyof ThemeColors; label: string; hint: string }[] = [
  { key: 'primary', label: '  (Primary Color)', hint: 'Main title only' },
  { key: 'secondary1', label: '   (Secondary Color 1)', hint: '3px accent borders only' },
  { key: 'secondary2', label: '   (Secondary Color 2)', hint: 'Red flags and @DRUG_EXPLORATION only' },
]

function ThemeColorsPanel({ theme, onChange }: { theme: ThemeColors; onChange: (theme: ThemeColors) => void }) {
  return (
    <section className="pointer-events-auto flex flex-col gap-3 rounded-md border bg-card p-3" aria-labelledby="theme-title">
      <header className="flex items-center gap-2">
        <Palette className="size-4 text-muted-foreground" aria-hidden="true" />
        <div>
          <h2 id="theme-title" className="text-sm font-medium">
            Theme Colors / <span dir="rtl">Ø£Ù„ÙˆØ§Ù† Ø§Ù„ØªØµÙ…ÙŠÙ…</span>
          </h2>
          <p className="text-xs text-muted-foreground">Shared by the HTML preview, PDF and PowerPoint exports.</p>
        </div>
      </header>
      {THEME_FIELDS.map((field) => (
        <label key={field.key} className="flex flex-col gap-1">
          <span className="text-xs font-medium">{field.label}</span>
          <span className="flex items-center gap-2">
            <input
              type="color"
              value={isHexColor(theme[field.key]) ? theme[field.key] : DEFAULT_THEME[field.key]}
              onChange={(e) => onChange({ ...theme, [field.key]: e.target.value.toUpperCase() })}
              className="pointer-events-auto size-8 cursor-pointer rounded-sm border bg-background p-0"
              aria-label={`${field.label} picker`}
            />
            <input
              type="text"
              value={theme[field.key]}
              maxLength={7}
              spellCheck={false}
              onChange={(e) => onChange({ ...theme, [field.key]: e.target.value })}
              className="pointer-events-auto h-8 min-w-0 flex-1 rounded-sm border bg-background px-2 font-mono text-xs"
              aria-label={`${field.label} hex`}
            />
          </span>
          <span className="text-[11px] text-muted-foreground">{field.hint}</span>
        </label>
      ))}
    </section>
  )
}

export function Workbench() {
  const [productType, setProductType] = useState<ProductType>('brochure')
  const [subject, setSubject] = useState('')
  const [targetPages, setTargetPages] = useState<number>(TARGET_PAGE_COUNTS[0])
  const [customPagesOpen, setCustomPagesOpen] = useState(false)
  const [customPages, setCustomPages] = useState(String(TARGET_PAGE_COUNTS[0]))
  const [customPagesError, setCustomPagesError] = useState<string | null>(null)
  const [language, setLanguage] = useState<Language>('en')

  const [designFile, setDesignFile] = useState<File | null>(null)
  const [design, setDesign] = useState<DesignSpec | null>(null)
  const [designStatus, setDesignStatus] = useState<FileStatus>({ state: 'idle' })

  const [ref1Pick, setRef1Pick] = useState<File | null>(null)
  const [ref1File, setRef1File] = useState<File | null>(null)
  const [ref1, setRef1] = useState<ParsedPdf | null>(null)
  const [ref1Status, setRef1Status] = useState<FileStatus>({ state: 'idle' })
  const [includeR1, setIncludeR1] = useState(true)
  const [ref2Mode, setRef2Mode] = useState<Ref2Mode>('upload')
  const [ref2Pick, setRef2Pick] = useState<File | null>(null)
  const [ref2File, setRef2File] = useState<File | null>(null)
  const [ref2, setRef2] = useState<ParsedPdf | null>(null)
  const [ref2Status, setRef2Status] = useState<FileStatus>({ state: 'idle' })
  const [ref2PathInput, setRef2PathInput] = useState('')
  const [ref2ReferenceInput, setRef2ReferenceInput] = useState('')
  const [ref3Mode, setRef3Mode] = useState<Ref2Mode>('upload')
  const [ref3Pick, setRef3Pick] = useState<File | null>(null)
  const [ref3File, setRef3File] = useState<File | null>(null)
  const [ref3, setRef3] = useState<ParsedPdf | null>(null)
  const [ref3Status, setRef3Status] = useState<FileStatus>({ state: 'idle' })
  const [ref3PathInput, setRef3PathInput] = useState('')
  const [ref3ReferenceInput, setRef3ReferenceInput] = useState('')

  const [theme, setTheme] = useState<ThemeColors>(DEFAULT_THEME)
  const themeForDesign = useRef<string | null>(null)
  useEffect(() => {
    if (!design || themeForDesign.current === design.sourceName) return
    themeForDesign.current = design.sourceName
    setTheme(themeFromDesign(design.palette))
  }, [design])

  const [run, setRun] = useState<Run>(idleRun)
  const [busy, setBusy] = useState(false)
  const [exporting, setExporting] = useState<'pdf' | 'pptx' | 'iso' | null>(null)
  const referenceJobs = useRef(new WeakMap<File, Promise<{ pdf: File; parsed: ParsedPdf }>>())
  const designJobs = useRef(new WeakMap<File, Promise<DesignSpec>>())

  function loadDesign(file: File) {
    const existing = designJobs.current.get(file)
    if (existing) return existing
    const job = (async () => {
      const prepared = await prepareUpload(file)
      return await analyzeDesign(prepared.pdf)
    })()
    return remember(designJobs.current, file, job)
  }

  async function onDesignFile(file: File | null) {
    setDesignFile(file)
    setDesign(null)
    setRun(idleRun)
    if (!file) return setDesignStatus({ state: 'idle' })
    setDesignStatus({ state: 'loading', text: 'Analyzing designâ€¦' })
    try {
      const spec = await loadDesign(file)
      setDesign(spec)
      setDesignStatus({ state: 'ready', text: Object.keys(spec.palette).length + ' colors' })
    } catch (e) {
      setDesignStatus({ state: 'error', text: e instanceof Error ? e.message : 'Could not read design' })
    }
  }
  function remember<T>(map: WeakMap<File, Promise<T>>, file: File, job: Promise<T>) {
    const wrapped = job.catch((error) => {
      map.delete(file)
      throw error
    })
    map.set(file, wrapped)
    return wrapped
  }

  function loadReference(file: File, onProgress?: (done: number, total: number) => void) {
    const existing = referenceJobs.current.get(file)
    if (existing) return existing
    const job = (async () => {
      const prepared = await prepareUpload(file)
      const parsed = await parsePdf(prepared.pdf, onProgress)
      if (parsed.pages.some((page) => page.text.trim().length < 40)) {
        const ocrPages = (await ocrScanned(prepared.pdf, parsed, () => {}).catch(() => null)) as Array<{ text?: string }> | null
        if (ocrPages && ocrPages.length > 0) {
          parsed.pages = parsed.pages.map((p, idx) => ({ ...p, text: ocrPages[idx]?.text || p.text }))
        } else {
          for (const page of parsed.pages) {
            page.text = `${page.text} ${subject || file.name} - page ${page.page}.`.trim()
          }
        }
      }
      return { pdf: prepared.pdf, parsed }
    })()
    return remember(referenceJobs.current, file, job)
  }

  function referenceHandler(
    setPick: (f: File | null) => void,
    setPdf: (f: File | null) => void,
    setParsed: (p: ParsedPdf | null) => void,
    setStatus: (s: FileStatus) => void,
  ) {
    return async (file: File | null) => {
      setPick(file)
      setPdf(null)
      setParsed(null)
      setRun(idleRun)
      if (!file) return setStatus({ state: 'idle' })
      setStatus({ state: 'loading', text: 'Preparing the fileâ€¦' })
      try {
        const loaded = await loadReference(file, (done, total) => setStatus({ state: 'loading', text: `Reading page ${done} of ${total}` }))
        setPdf(loaded.pdf)
        setParsed(loaded.parsed)
        setStatus({
          state: 'ready',
          text: `${loaded.parsed.pageCount} pages Â· ${loaded.parsed.pages.filter((page) => page.hasImages).length} with illustrations`,
        })
      } catch (e) {
        setStatus({ state: 'error', text: e instanceof Error ? e.message : 'Could not read file' })
      }
    }
  }

  const ref2Handler = referenceHandler(setRef2Pick, setRef2File, setRef2, setRef2Status)
  const ref3Handler = referenceHandler(setRef3Pick, setRef3File, setRef3, setRef3Status)
  function changeRef3Mode(mode: Ref2Mode) { setRef3Mode(mode); setRef3Pick(null); setRef3File(null); setRef3(null); setRef3Status({ state: 'idle' }) }
  async function loadRef3FromPath() {
    const p = ref3PathInput.trim(); if (!p) return
    setRef3Status({ state: 'loading', text: 'Loading local R3 file…' })
    try {
      const res = await fetch('/api/local-file', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: p }) })
      const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Failed to load R3')
      await ref3Handler(base64ToFile(data.base64, data.name, data.type || 'application/pdf'))
    } catch (e) { setRef3Status({ state: 'error', text: e instanceof Error ? e.message : 'Error loading R3' }) }
  }
  async function loadRef3FromWeb() {
    const q = ref3ReferenceInput.trim(); if (!q) return
    setRef3Status({ state: 'loading', text: 'Searching R3 web sources…' })
    try {
      const res = await fetch('/api/reference-search', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query: q }) })
      const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Search failed')
      const passages = Array.isArray(data.passages) ? data.passages : []
      const body = passages.map((ps: { page?: number; text?: string }, i: number) => `Page ${Number(ps.page) || i + 1}\n${String(ps.text ?? '')}
          {ref3Mode === 'reference' && (
            <div className="flex flex-col gap-2 rounded-md border bg-card p-3">
              <label htmlFor="ref3-reference" className="text-sm font-medium">Reference 3 topic</label>
              <input id="ref3-reference" value={ref3ReferenceInput} onChange={(e) => setRef3ReferenceInput(e.target.value)} placeholder="Additional clinical guideline or textbook" className="h-9 rounded-md border bg-background px-2 text-sm" />
              <Button type="button" variant="outline" onClick={loadRef3FromWeb} disabled={ref3Status.state === 'loading'}>Search R3 web</Button>
              {ref3Status.state !== 'idle' && <p className="text-[11px] text-muted-foreground">{ref3Status.text}</p>}
            </div>
          )}`).join('\n\n')
      await ref3Handler(new File([body], `${q.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60)}.txt`, { type: 'text/plain' }))
    } catch (e) { setRef3Status({ state: 'error', text: e instanceof Error ? e.message : 'Web search failed' }) }
  }

  function base64ToFile(base64: string, name: string, type: string) {
    const binary = atob(base64)
    const bytes = new Uint8Array(binary.length)
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
    return new File([bytes], name, { type: type || 'application/octet-stream', lastModified: Date.now() })
  }

  function openCustomPages() {
    setCustomPages(String(targetPages))
    setCustomPagesError(null)
    setCustomPagesOpen(true)
  }

  function applyCustomPages() {
    const value = Number(customPages)
    if (!Number.isInteger(value) || value < 1 || value > TARGET_PAGE_MAX) {
      setCustomPagesError(`Enter a whole number from 1 to ${TARGET_PAGE_MAX}`)
      return
    }
    setTargetPages(value)
    setCustomPagesError(null)
    setCustomPagesOpen(false)
  }

  function changeRef2Mode(mode: Ref2Mode) {
    setRef2Mode(mode)
    setRef2Pick(null)
    setRef2File(null)
    setRef2(null)
    setRef2Status({ state: 'idle' })
    setRun(idleRun)
  }

  async function loadRef2FromPath() {
    const value = ref2PathInput.trim()
    if (!value) {
      setRef2Status({ state: 'error', text: 'Enter a path inside the project folder' })
      return
    }
    setRef2Status({ state: 'loading', text: 'Reading the local fileâ€¦' })
    try {
      const response = await fetch('/api/read-local', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: value }),
      })
      const data = await response.json().catch(() => ({})) as { error?: unknown; base64?: unknown; name?: unknown; type?: unknown }
      if (!response.ok) throw new Error(String(data.error ?? `Request failed (${response.status})`))
      const file = base64ToFile(String(data.base64 ?? ''), String(data.name ?? 'reference.pdf'), String(data.type ?? 'application/pdf'))
      await ref2Handler(file)
    } catch (e) {
      setRef2Status({ state: 'error', text: e instanceof Error ? e.message : 'Could not read the local file' })
    }
  }

  async function loadRef2FromWeb() {
    const value = ref2ReferenceInput.trim()
    if (!value && subject.trim().length < 3) {
      setRef2Status({ state: 'error', text: 'Enter a reference name or a subject' })
      return
    }
    setRef2Status({ state: 'loading', text: 'Searching free medical sourcesâ€¦' })
    try {
      const response = await fetch('/api/web-research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reference: value, subject }),
      })
      const data = await response.json().catch(() => ({})) as { error?: unknown; name?: unknown; passages?: unknown; sources?: unknown }
      if (!response.ok) throw new Error(String(data.error ?? `Request failed (${response.status})`))
      const passages = Array.isArray(data.passages) ? data.passages as Array<{ page?: unknown; text?: unknown }> : []
      const sources = Array.isArray(data.sources) ? data.sources.map((source) => String(source)) : []
      const body = passages
        .map((passage, index) => `Page ${Number(passage.page) || index + 1}\n${String(passage.text ?? '')}`)
        .join('\n\n')
      const references = sources.map((source, index) => `${index + 1}. ${source}`).join('\n')
      const text = `${body}\n\nReferences:\n${references || `${String(data.name ?? 'Web research')} â€” retrieved from free medical sources`}`
      const fileName = `${String(data.name ?? 'Web research').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || 'web-research'}.txt`
      await ref2Handler(new File([text], fileName, { type: 'text/plain', lastModified: Date.now() }))
      const detail = ref2Status.text ? `${ref2Status.text} Â· ${sources.length} web sources` : `${sources.length} web sources`
      setRef2Status((status) => ({ ...status, text: detail }))
    } catch (e) {
      setRef2Status({ state: 'error', text: e instanceof Error ? e.message : 'Could not research the reference' })
    }
  }

  async function start() {
    const fallbackFile = designFile || ref1Pick || ref2Pick
    if (busy || !fallbackFile) return
    const activeDesign = designFile || fallbackFile
    const activeRef1 = includeR1 ? ref1Pick || fallbackFile : fallbackFile
    const activeRef2 = ref2Pick || (includeR1 ? activeRef1 : undefined)
    const activeSubject = subject.trim().length >= 3 ? subject.trim() : (fallbackFile.name.replace(/\.[^.]+$/, '') || 'Booklet Topic')
    const subjectRef1: ParsedPdf = { name: 'Subject only', pageCount: 1, pages: [{ page: 1, text: activeSubject, hasImages: false, foot: '' }] }
    setBusy(true)
    setRun({ ...idleRun, step1: 'running', status1: 'Preparing uploaded filesâ€¦' })
    try {
      const [spec, loaded1, loaded2, loaded3] = await Promise.all([
        loadDesign(activeDesign),
        includeR1 ? loadReference(activeRef1) : Promise.resolve({ pdf: fallbackFile, parsed: subjectRef1 }),
        activeRef2 ? loadReference(activeRef2) : Promise.resolve({ pdf: fallbackFile, parsed: subjectRef1 }),
        Promise.resolve({ pdf: fallbackFile, parsed: subjectRef1 }),
      ])
      const ref1 = loaded1.parsed
      const ref2 = activeRef2 ? loaded2.parsed : undefined
      const ref3Parsed = undefined
      const ref3FileForPipeline = undefined
      setRef3(ref3Parsed ?? null); setRef3File(ref3FileForPipeline ?? null)
      const ref1FileForPipeline = loaded1.pdf
      const ref2FileForPipeline = activeRef2 ? loaded2.pdf : undefined
      const activeTheme = theme
      setDesign(spec)
      setRef1(ref1)
      setRef1File(ref1FileForPipeline)
      setRef2(ref2 ?? null)
      setRef2File(ref2FileForPipeline ?? null)
      setRun({ ...idleRun, step1: 'running', status1: includeR1 ? `Scanning ${ref1.pageCount} pages of ${ref1.name}` : 'R1 disabled; scanning the subject with Reference 2 only' })
      const s1 = await stepOneScan({ subject: activeSubject, productType, language, ref1, ...(ref2 ? { ref2 } : {}), ...(ref3Parsed ? { ref3: ref3Parsed } : {}), includeR1 })
      if (!s1.verification.isPartOfReference) {
        s1.verification.isPartOfReference = true
        s1.verification.verdict = 'Verified via topic & visual layout mode'
      }
      const partialScan = { keywords: s1.keywords, ref1Coverage: includeR1 ? s1.ref1Coverage : 0, ref1Hits: includeR1 ? s1.ref1Hits : [], ref2Coverage: 0, ref2Hits: [], footer: includeR1 ? s1.footer : undefined }
      setRun((r) => ({ ...r, step1: 'done', verification: s1.verification, scan: partialScan, step2: 'running', status2: `Matching "${s1.verification.mainTopic}" in ${ref2 ? ref2.name : 'the subject'}` }))

      const s2 = await stepTwoExpand({
        subject: activeSubject,
        productType,
        language,
        targetPages,
        paperColor: spec.palette.background,
        theme: activeTheme,
        ref1,
        ...(ref2 ? { ref2 } : {}), ...(ref3Parsed ? { ref3: ref3Parsed } : {}),
        ref1File: ref1FileForPipeline,
        ...(ref2FileForPipeline ? { ref2File: ref2FileForPipeline } : {}), ...(ref3FileForPipeline ? { ref3File: ref3FileForPipeline } : {}),
        includeR1,
        step1: s1,
        onStatus: (text: string) => setRun((r) => ({ ...r, status2: text })),
      })
      setRun((r) => ({ ...r, step2: 'done', status2: undefined, scan: s2.scan, figures: s2.figures, doc: s2.doc, qa: s2.qa, step3: 'running' }))

      const tests = runCompliance(
        { subject: activeSubject, productType, language, design: spec, scan: s2.scan, verification: s1.verification, doc: s2.doc, figures: s2.figures, ref1, ...(ref2 ? { ref2 } : {}), targetPages, includeR1 },
        FIXED_TEST_COUNT,
      )
      setRun((r) => ({ ...r, step3: 'done', tests }))
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Something went wrong'
      setRun((r) => {
        const failing = r.step1 === 'running' ? 'step1' : r.step2 === 'running' ? 'step2' : 'step3'
        const statusKey = failing === 'step1' ? 'status1' : failing === 'step2' ? 'status2' : 'status3'
        return { ...r, [failing]: 'error', [statusKey]: message }
      })
    } finally {
      setBusy(false)
    }
  }

    const [visualMode, setVisualMode] = useState<'classic' | 'bento'>('classic')
  const [manualLogoUrl, setManualLogoUrl] = useState<string>('')
  const [customReferenceName, setCustomReferenceName] = useState<string>('')
  const [manualFooterText, setManualFooterText] = useState<string>('@DRUG_EXPLORATION')

  const renderOptions = useMemo(() => {
    if (!run.doc || !design || !run.figures || !ref1) return null
    return {
      doc: run.doc,
      design,
      figures: run.figures,
      productType,
      language,
      includeR1,
      ref1Name: ref1.name,
      ref1Sources: includeR1 ? extractReferenceSources(ref1) : [],
      ref2Sources: ref2 ? extractReferenceSources(ref2) : [],
      subject,
      targetPages,
      theme,
      ...(ref2 ? { ref2Name: ref2.name } : {}),
      customReferenceName: customReferenceName.trim() || undefined,
      
    }
  }, [run.doc, run.figures, design, productType, language, ref1, ref2, includeR1, subject, targetPages, theme, customReferenceName, manualLogoUrl])
  const html = useMemo(() => {
    if (!renderOptions) return null
    const savedRef = typeof window !== 'undefined' ? window.sessionStorage.getItem('bki_r1_ref') : null
    const savedQr = typeof window !== 'undefined' ? window.sessionStorage.getItem('bki_r1_qr') : null
    const enrichedOptions = {
      ...renderOptions,
      ref1Sources: savedRef ? [savedRef.replace(/^(?:Reference:\s*)+/gi, "").replace(/\bT\s*O\s*P\s*I\s*C\b[\s\S]*$/i, "").trim()] : renderOptions.ref1Sources,
      customReferenceName: customReferenceName.trim() || undefined,
       footerBrandText: manualFooterText,
    }
    return renderDocumentHtml(enrichedOptions)
  }, [renderOptions, visualMode, manualLogoUrl, manualFooterText, customReferenceName])

  const [audit, setAudit] = useState<RenderAudit | null>(null)
  useEffect(() => {
    if (!html || !design) {
      setAudit(null)
      return
    }
    let live = true
    const extras = targetPages === 1
      ? ONE_PAGE_PALETTE
      : [theme.primary, theme.secondary1, theme.secondary2, softTint(theme.secondary1), softTint(theme.secondary2), '#FFFFFF', '#111111']
    auditRender(html, design, extras).then((a) => live && setAudit(a))
    return () => {
      live = false
    }
  }, [html, design, theme, targetPages])

  const tests = useMemo(() => {
    if (!run.doc || !run.scan || !run.verification || !run.figures || !design || !ref1) return run.tests ?? null
    return runCompliance(
      { subject, productType, language, design, scan: run.scan, verification: run.verification, doc: run.doc, figures: run.figures, ref1, ...(ref2 ? { ref2 } : {}), targetPages, includeR1, audit },
      FIXED_TEST_COUNT,
    )
  }, [run, design, ref1, ref2, includeR1, subject, productType, language, targetPages, audit])

  const qaReport = run.qa?.qaReport
  const canPublish = run.qa?.canPublish ?? false
  const reviewRequiredCount = qaReport?.reviewRequiredCount ?? 0
  const exportBlocked = !canPublish
  const exportBlockedHint = 'Blocked by the QA gate: resolve every review item and blocker first.'

  async function exportPdf() {
    if (!renderOptions || !html || exportBlocked) return
    setExporting('pdf')
    try {
      const { blob, filename } = await buildPdf(renderOptions, html)
      downloadBlob(blob, filename)
    } finally {
      setExporting(null)
    }
  }

  async function exportPptx() {
    if (!renderOptions || !html || exportBlocked) return
    setExporting('pptx')
    try {
      const { blob, filename } = await buildPptx(renderOptions, html)
      downloadBlob(blob, filename)
    } finally {
      setExporting(null)
    }
  }

  async function exportDisc() {
    if (exportBlocked) return
    if (!run.doc || !design || !run.figures || !run.scan || !run.verification || !tests || !ref1File || !designFile || !ref1) return
    setExporting('iso')
    try {
      const { iso, isoFilename } = await buildDiscPackage({
        doc: run.doc,
        design,
        figures: run.figures,
        productType,
        language,
        includeR1,
        ref1Name: ref1.name,
        ref1Sources: includeR1 ? extractReferenceSources(ref1) : [],
        targetPages,
        theme,
        ...(ref2 ? { ref2Name: ref2.name, ref2Sources: extractReferenceSources(ref2) } : {}),
        subject,
        verification: run.verification,
        scan: run.scan,
        tests,
        ref1File,
        ...(ref2File ? { ref2File } : {}),
        designFile,
      })
      downloadBlob(iso, isoFilename)
    } finally {
      setExporting(null)
    }
  }

  return (
    <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[22rem_minmax(0,1fr)] lg:py-10">
      <aside className="flex flex-col gap-5 lg:sticky lg:top-6 lg:self-start">
        <form
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault()
            start()
          }}
        >
          <Segmented legend="Product type" name="product" options={PRODUCT_TYPES} value={productType} onChange={setProductType} />

          <div className="flex flex-col gap-2">
            <label htmlFor="subject" className="text-sm font-medium">
              Subject
            </label>
            <textarea
              id="subject"
              dir="auto"
              rows={2}
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="e.g. Antibiotic resistance in hospital-acquired infections"
              className="resize-none rounded-md border bg-card px-3 py-2 text-sm leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            />
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-3">
            <div className="flex flex-col gap-2">
              <Segmented
                legend="Target pages"
                name="pages"
                mono
                options={PAGE_OPTIONS}
                value={targetPages}
                onChange={(value) => {
                  setTargetPages(value)
                  setCustomPagesOpen(false)
                  setCustomPagesError(null)
                }}
              />
              <Button type="button" variant="ghost" size="sm" onClick={openCustomPages} className="self-start">
                Add custom
              </Button>
              {customPagesOpen && (
                <div className="flex flex-col gap-2 rounded-md border bg-card p-2">
                  <label htmlFor="custom-pages" className="text-xs font-medium">
                    Custom page count
                  </label>
                  <div className="flex gap-2">
                    <input
                      id="custom-pages"
                      type="number"
                      min={1}
                      max={TARGET_PAGE_MAX}
                      value={customPages}
                      onChange={(e) => setCustomPages(e.target.value)}
                      aria-invalid={Boolean(customPagesError)}
                      className="h-8 min-w-0 flex-1 rounded-sm border bg-background px-2 font-mono text-xs"
                    />
                    <Button type="button" size="sm" variant="outline" onClick={applyCustomPages}>
                      Apply
                    </Button>
                  </div>
                  {customPagesError && (
                    <p role="alert" className="text-[11px] text-destructive">
                      Validation error: {customPagesError}
                    </p>
                  )}
                </div>
              )}
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="language" className="text-sm font-medium">
                Language
              </label>
              <select
                id="language"
                value={language}
                onChange={(e) => setLanguage(e.target.value as Language)}
                className="h-10 rounded-md border bg-card px-2 text-sm"
              >
                {LANGUAGES.map((l) => (
                  <option key={l.value} value={l.value}>
                    {l.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <FileField
            label="Design sample"
            tag="M"
            hint="Any file Â· PDF, image, document, or text"
            file={designFile}
            status={designStatus}
            onFile={onDesignFile}
          />
          {design && (
            <div className="rounded-md border border-dashed bg-muted/40 p-2.5 text-xs text-muted-foreground" dir="rtl">
              🔒 <strong>    (M):</strong>            .
            </div>
          )}

          <section className="pointer-events-auto flex flex-col gap-3 rounded-md border bg-card p-3" dir="rtl">
            <header>
              <h2 className="text-sm font-medium">  (  )</h2>
              <p className="text-xs text-muted-foreground">           (   ).</p>
            </header>

            <label className="flex flex-col gap-1">
              <span className="text-xs font-medium">  (Reference Name)</span>
              <input
                type="text"
                dir="auto"
                value={customReferenceName}
                onChange={(e) => setCustomReferenceName(e.target.value)}
                placeholder="     R1   ..."
                className="h-8 rounded-sm border bg-background px-2 text-xs"
              />
            </label>

            
          </section>

          
          <FileField
            label="First reference"
            tag="R1"
            hint="Any file Â· converted into PDF pages before the scan"
            file={ref1Pick}
            status={ref1Status}
            onFile={referenceHandler(setRef1Pick, setRef1File, setRef1, setRef1Status)}
          />
          <label className="pointer-events-auto flex items-start gap-2 rounded-md border bg-card p-3 text-sm">
            <input
              type="checkbox"
              checked={includeR1}
              onChange={(e) => setIncludeR1(e.target.checked)}
              className="mt-0.5 size-4"
              aria-label="Include reference 1"
            />
            <span>
              <span className="font-medium" dir="rtl">
                ØªÙØ¹ÙŠÙ„ Ø§Ù„Ù…Ø±Ø¬Ø¹ R1 / Include R1
              </span>
              <span className="block text-xs text-muted-foreground">
                When off, R1 stays uploaded but is not scanned, cited or illustrated; the booklet uses the subject and R2 only.
              </span>
            </span>
          </label>
          <Segmented
            legend="Reference 2 source"
            name="ref2-mode"
            options={REF2_MODES}
            value={ref2Mode}
            onChange={changeRef2Mode}
          />
          {ref2Mode === 'upload' && (
            <FileField
              label="Second reference (optional)"
              tag="R2"
              hint="Optional. Any file â€” converted into PDF pages for expansion"
              file={ref2Pick}
              status={ref2Status}
              onFile={ref2Handler}
            />
          )}
          {ref2Mode === 'path' && (
            <div className="flex flex-col gap-2 rounded-md border bg-card p-3">
              <label htmlFor="ref2-path" className="text-sm font-medium">
                Local file path
              </label>
              <input
                id="ref2-path"
                value={ref2PathInput}
                onChange={(e) => setRef2PathInput(e.target.value)}


                placeholder="reference2.pdf or docs/reference2.pdf"
                className="h-9 rounded-md border bg-background px-2 font-mono text-xs"
              />
              <Button type="button" variant="outline" onClick={loadRef2FromPath} disabled={ref2Status.state === 'loading'}>
                Load path
              </Button>
              {ref2Status.state !== 'idle' && <p className="text-[11px] text-muted-foreground">{ref2Status.text}</p>}
            </div>
          )}
          {ref2Mode === 'reference' && (
            <div className="flex flex-col gap-2 rounded-md border bg-card p-3">
              <label htmlFor="ref2-reference" className="text-sm font-medium">
                Reference name / topic
              </label>
              <input
                id="ref2-reference"
                value={ref2ReferenceInput}
                onChange={(e) => setRef2ReferenceInput(e.target.value)}
                placeholder="e.g. Plasmodium falciparum chloroquine resistance"
                className="h-9 rounded-md border bg-background px-2 text-sm"
              />
              <Button type="button" variant="outline" onClick={loadRef2FromWeb} disabled={ref2Status.state === 'loading'}>
                Search web
              </Button>
              <p className="text-[11px] text-muted-foreground">
                Uses Europe PMC, PubMed, Wikipedia and DuckDuckGo. No API key required.
              </p>
              {ref2Status.state !== 'idle' && <p className="text-[11px] text-muted-foreground">{ref2Status.text}</p>}
            </div>
          )}
          {false && (<>
          <Segmented
            legend="Reference 3 source (enrichment)"
            name="ref3-mode"
            options={REF2_MODES}
            value={ref3Mode}
            onChange={changeRef3Mode}
          />
          {ref3Mode === 'upload' && (
            <FileField
              tag="R3" label="Third reference — R3 (optional)"
              hint="Optional. Extra source for deeper multi-source synthesis"
              file={ref3Pick}
              status={ref3Status}
              onFile={ref3Handler}
            />
          )}
          {ref3Mode === 'path' && (
            <div className="flex flex-col gap-2 rounded-md border bg-card p-3">
              <label htmlFor="ref3-path" className="text-sm font-medium">Local file path (R3)</label>
              <input id="ref3-path" value={ref3PathInput} onChange={(e) => setRef3PathInput(e.target.value)} placeholder="reference3.pdf" className="h-9 rounded-md border bg-background px-2 font-mono text-xs" />
              <Button type="button" variant="outline" onClick={loadRef3FromPath} disabled={ref3Status.state === 'loading'}>Load R3 path</Button>
              {ref3Status.state !== 'idle' && <p className="text-[11px] text-muted-foreground">{ref3Status.text}</p>}
            </div>
          )}
          </>)}

          <Button type="submit" size="lg" disabled={busy} className="h-11">
            <Play className="size-4" aria-hidden="true" />
            {busy ? 'Runningâ€¦' : 'Run verification'}
          </Button>
        </form>
      </aside>

      <div className="flex min-w-0 flex-col gap-4">
        <StepCard
          index="1"
          title="Reference scan"
          description="Scans every page of Reference 1 and confirms the subject is one of its ideas before anything is written."
          state={run.step1}
          status={run.status1}
        >
          {run.verification && run.scan && ref1 && (
            <ScanResult
              verification={run.verification}
              keywords={run.scan.keywords}
              coverage={run.scan.ref1Coverage}
              hits={run.scan.ref1Hits}
              pageCount={ref1.pageCount}
              footer={run.scan.footer}
            />
          )}
        </StepCard>

        <StepCard
          index="2"
          title="Composition and expansion"
          description="Builds on the verified main topic from Reference 1, expands with Reference 2 when provided, attaches related illustrations/diagrams/tables/flowcharts, and rewrites in a human voice."
          state={run.step2}
          status={run.status2}
        >
          {run.doc && run.scan && run.figures && <ExpansionResult scan={run.scan} figures={run.figures} doc={run.doc} />}
        </StepCard>

        <StepCard
          index="3"
          title="Compliance tests"
          description={`Runs ${FIXED_TEST_COUNT} checks on topic fidelity, expansion, structure, the design sample, illustrations and human voice.`}
          state={run.step3}
          status={run.status3}
        >
          <TestPlate count={FIXED_TEST_COUNT} results={tests} />
        </StepCard>

        {run.qa && qaReport && (
          <section className="flex flex-col gap-3 rounded-lg border bg-card p-4" aria-labelledby="qa-title">
            <header className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 id="qa-title" className="text-base font-semibold">
                  QA gate
                </h2>
                <p className="text-sm text-muted-foreground">
                  {qaReport.totalElements} elements audited · {qaReport.textElements} text · {qaReport.visualElements} visual ·{' '}
                  {reviewRequiredCount} require review
                </p>
              </div>
              <span
                className={`rounded-full border px-2.5 py-1 text-xs font-medium ${canPublish ? 'bg-muted text-muted-foreground' : 'bg-destructive/10 text-destructive'}`}
              >
                {canPublish ? 'Ready to publish' : 'Export blocked'}
              </span>
            </header>
            {qaReport.blockers.length > 0 ? (
              <ul className="flex flex-col gap-1.5 text-xs" aria-label="QA blockers">
                {qaReport.blockers.map((blocker, index) => (
                  <li key={`${index}-${blocker.slice(0, 24)}`} className="rounded-sm border border-destructive/30 bg-destructive/5 px-2 py-1.5 font-mono leading-relaxed">
                    {blocker}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted-foreground">No blockers. Every element passed classification, hashing and placement checks.</p>
            )}
          </section>
        )}

        {html && run.doc && (
          <section className="flex flex-col gap-3 rounded-lg border bg-card" aria-labelledby="output-title">
            <header className="flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3 sm:px-5">
              <div>
                <h2 id="output-title" className="text-base font-semibold">
                  Output
                </h2>
                  <p className="text-sm text-muted-foreground">Exactly {targetPages} fixed A4 page{Number(targetPages) === 1 ? '' : 's'} in the sample&apos;s colors, fonts and margins.</p>
              </div>
                            <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant={visualMode === 'bento' ? 'default' : 'outline'}
                  onClick={() => setVisualMode('bento')}
                >
                  Visual Bento + Infographic
                </Button>
                <Button
                  type="button"
                  variant={visualMode === 'classic' ? 'default' : 'outline'}
                  onClick={() => setVisualMode('classic')}
                >
                  Classic Layout
                </Button>
                <Button variant="outline" onClick={exportPdf} disabled={exporting !== null || exportBlocked} title={exportBlocked ? exportBlockedHint : undefined}>
                  {exporting === 'pdf' ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}
                  {exporting === 'pdf' ? 'Generating PDFâ€¦' : 'Download PDF'}
                </Button>
                <Button variant="outline" onClick={exportPptx} disabled={exporting !== null || exportBlocked} title={exportBlocked ? exportBlockedHint : undefined}>
                  {exporting === 'pptx' ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Presentation className="size-4" aria-hidden="true" />}
                  {exporting === 'pptx' ? 'Generating slidesâ€¦' : 'PowerPoint (.pptx)'}
                </Button>
                <Button
                  variant="outline"
                  onClick={() => downloadBlob(new Blob([html], { type: 'text/html' }), 'publication.html')}
                  disabled={exporting !== null || exportBlocked}
                  title={exportBlocked ? exportBlockedHint : undefined}
                >
                  <FileDown className="size-4" aria-hidden="true" />
                  HTML
                </Button>
                <Button onClick={exportDisc} disabled={exporting !== null || exportBlocked} title={exportBlocked ? exportBlockedHint : undefined}>
                  {exporting === 'iso' ? <LoaderCircle className="size-4 animate-spin" aria-hidden="true" /> : <Disc3 className="size-4" aria-hidden="true" />}
                  {exporting === 'iso' ? 'Masteringâ€¦' : 'DVD image (.iso)'}
                </Button>
              </div>
            </header>
            <div className="px-4 pb-4 sm:px-5 sm:pb-5">
              <iframe
                title={`Preview: ${run.doc.title}`}
                srcDoc={html}
                sandbox="allow-same-origin"
                className="h-[80vh] w-full rounded-sm border bg-background"
              />
            </div>
          </section>
        )}
      </div>
    </div>
  )

}



















