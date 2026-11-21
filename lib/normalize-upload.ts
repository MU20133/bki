'use client'

import JSZip from 'jszip'
import { buildJpegPdf, buildTextPdf } from './pdf-bytes'
import type { ParsedPdf } from './types'

export type PreparedUpload = {
  pdf: File
  parsed?: ParsedPdf
}

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'ico', 'avif'])
const TEXT_EXT = new Set(['txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'rtf', 'log', 'text'])
const cache = new WeakMap<File, Promise<PreparedUpload>>()

export function fileExtension(file: File) {
  const match = /\.([a-z0-9]+)$/i.exec(file.name.trim())
  return match ? match[1].toLowerCase() : ''
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/** Short type label shown next to the file name: PDF, DOCX, image/png, … */
export function fileKindLabel(file: File) {
  const ext = fileExtension(file)
  if (ext) return ext.toUpperCase()
  return file.type || 'UNKNOWN'
}

export function isPdfFile(file: File) {
  return file.type === 'application/pdf' || fileExtension(file) === 'pdf'
}

export function isImageFile(file: File) {
  return file.type.startsWith('image/') || IMAGE_EXT.has(fileExtension(file))
}

function pdfName(file: File) {
  const base = file.name.replace(/\.[^.]+$/, '') || 'upload'
  return `${base}.pdf`
}

function asPdf(file: File, bytes: Uint8Array) {
  return new File([bytes], pdfName(file), { type: 'application/pdf', lastModified: file.lastModified })
}

function decodeXml(value: string) {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
}

function stripTags(value: string) {
  return decodeXml(value.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

function mostlyText(value: string) {
  if (!value) return false
  const sample = value.slice(0, 4000)
  let printable = 0
  for (let i = 0; i < sample.length; i++) {
    const code = sample.charCodeAt(i)
    if (code === 9 || code === 10 || code === 13 || (code >= 32 && code !== 0xfffd)) printable++
  }
  return printable / sample.length > 0.85
}

async function zipText(file: File, path: string, split: (xml: string) => string) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const xml = await zip.file(path)?.async('string')
  if (!xml) return ''
  return split(xml).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

async function docxText(file: File) {
  return zipText(file, 'word/document.xml', (xml) =>
    stripTags(xml.replace(/<w:p\b[^>]*\/>/g, '\n').replace(/<w:p\b[^>]*>/g, '\n').replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n')),
  )
}

async function odtText(file: File) {
  return zipText(file, 'content.xml', (xml) => stripTags(xml.replace(/<text:p\b[^>]*>/g, '\n').replace(/<text:line-break\/>/g, '\n')))
}

async function pptxText(file: File) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const slides = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  const chunks: string[] = []
  for (const name of slides) {
    const xml = await zip.file(name)?.async('string')
    if (xml) chunks.push(stripTags(xml.replace(/<a:p\b[^>]*>/g, '\n')))
  }
  return chunks.join('\n\n').trim()
}

async function xlsxText(file: File) {
  const zip = await JSZip.loadAsync(await file.arrayBuffer())
  const shared = await zip.file('xl/sharedStrings.xml')?.async('string')
  const strings = shared
    ? [...shared.matchAll(/<si[\s\S]*?<\/si>/g)].map((match) => stripTags(match[0])).filter(Boolean)
    : []
  const sheets = Object.keys(zip.files)
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  const rows: string[] = []
  for (const name of sheets) {
    const xml = await zip.file(name)?.async('string')
    if (!xml) continue
    rows.push(name)
    for (const row of xml.match(/<row\b[\s\S]*?<\/row>/g) ?? []) {
      const cells = [...row.matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)].map((match) => {
        const ref = /t="s"/.test(match[1])
        const value = match[2].match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? ''
        return ref ? (strings[Number(value)] ?? '') : decodeXml(value)
      })
      if (cells.some(Boolean)) rows.push(cells.join('\t'))
    }
  }
  return rows.join('\n').trim()
}

function legacyDocText(bytes: Uint8Array) {
  const utf16: string[] = []
  let run = ''
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8)
    if (code >= 32 && code !== 0xfffd && code < 0xfffe) {
      run += String.fromCharCode(code)
    } else if (run.length >= 8) {
      utf16.push(run)
      run = ''
    } else {
      run = ''
    }
  }
  if (run.length >= 8) utf16.push(run)
  if (utf16.join(' ').length > 40) return utf16.join('\n')

  let ascii = ''
  const lines: string[] = []
  for (const byte of bytes) {
    if (byte >= 32 && byte < 127) ascii += String.fromCharCode(byte)
    else if (ascii.length >= 6) {
      lines.push(ascii)
      ascii = ''
    } else ascii = ''
  }
  if (ascii.length >= 6) lines.push(ascii)
  return lines.join('\n')
}

function coverText(file: File) {
  return [`File: ${file.name}`, `Format: ${fileKindLabel(file)}`, `MIME: ${file.type || 'unknown'}`, `Size: ${formatFileSize(file.size)}`, '', 'Imported into the booklet pipeline as a document page.'].join('\n')
}

function paginate(text: string) {
  const clean = text.replace(/\u0000/g, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim()
  const source = clean || '(empty file)'
  const max = 1800
  const pages: string[] = []
  let rest = source
  while (rest.length > 0 && pages.length < 40) {
    if (rest.length <= max) {
      pages.push(rest)
      break
    }
    let cut = rest.lastIndexOf('\n', max)
    if (cut < max * 0.4) cut = rest.lastIndexOf(' ', max)
    if (cut < max * 0.4) cut = max
    pages.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest.length > 0 && pages.length === 40) {
    pages[39] += '\n\n[Import truncated after 40 pages.]'
  }
  return pages.filter((page) => page.length > 0)
}

async function extractText(file: File) {
  const ext = fileExtension(file)
  try {
    if (ext === 'docx' || ext === 'docm') return (await docxText(file)) || coverText(file)
    if (ext === 'odt') return (await odtText(file)) || coverText(file)
    if (ext === 'pptx') return (await pptxText(file)) || coverText(file)
    if (ext === 'xlsx') return (await xlsxText(file)) || coverText(file)
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (ext === 'doc') return legacyDocText(bytes) || coverText(file)
    const decoded = new TextDecoder('utf-8', { fatal: false }).decode(bytes)
    if (ext === 'html' || ext === 'htm' || ext === 'rtf' || /<html[\s>]/i.test(decoded.slice(0, 500))) return stripTags(decoded) || coverText(file)
    if (TEXT_EXT.has(ext) || file.type.startsWith('text/') || mostlyText(decoded)) return decoded.trim() || coverText(file)
  } catch {
    return coverText(file)
  }
  return coverText(file)
}

function textToParsed(file: File, pages: string[]): ParsedPdf {
  return {
    name: file.name,
    pageCount: pages.length,
    pages: pages.map((text, index) => ({ page: index + 1, text, hasImages: false, foot: '' })),
  }
}

function loadImage(file: File) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const url = URL.createObjectURL(file)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Could not read the image'))
    }
    img.src = url
  })
}

function canvasToJpeg(canvas: HTMLCanvasElement) {
  return new Promise<Uint8Array>((resolve, reject) => {
    canvas.toBlob(async (blob) => {
      if (!blob) {
        reject(new Error('Could not encode the page'))
        return
      }
      resolve(new Uint8Array(await blob.arrayBuffer()))
    }, 'image/jpeg', 0.85)
  })
}

async function imageToPdf(file: File) {
  const img = await loadImage(file)
  const maxWidth = 1240
  const maxHeight = 1754
  const scale = Math.min(maxWidth / img.width, maxHeight / img.height, 2)
  const width = Math.max(1, Math.round(img.width * scale))
  const height = Math.max(1, Math.round(img.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas unavailable')
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, width, height)
  ctx.drawImage(img, 0, 0, width, height)
  const jpeg = await canvasToJpeg(canvas)
  return asPdf(file, buildJpegPdf([{ jpeg, width, height }]))
}

async function createPrepared(file: File): Promise<PreparedUpload> {
  if (isPdfFile(file)) return { pdf: file }
  if (isImageFile(file)) {
    try {
      return { pdf: await imageToPdf(file) }
    } catch {
      // Fall through and import the file as text pages instead of rejecting it.
    }
  }
  const pages = paginate(await extractText(file))
  return { pdf: asPdf(file, buildTextPdf(pages)), parsed: textToParsed(file, pages) }
}

/** Normalize any upload to a PDF the rest of the pipeline can open. Repeated calls reuse the same promise. */
export function prepareUpload(file: File) {
  const cached = cache.get(file)
  if (cached) return cached
  const job = createPrepared(file).catch((error) => {
    cache.delete(file)
    throw error
  })
  cache.set(file, job)
  return job
}
