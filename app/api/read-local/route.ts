import { readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { NextResponse } from 'next/server'
import { MAX_SOURCE_BYTES } from '@/lib/types'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const ALLOWED_EXTENSIONS = new Set([
  'pdf', 'doc', 'docx', 'docm', 'odt', 'pptx', 'xlsx',
  'txt', 'md', 'markdown', 'csv', 'tsv', 'json', 'xml', 'html', 'htm', 'rtf', 'log', 'text',
  'png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'svg', 'ico', 'avif',
])

const MIME_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  txt: 'text/plain',
  md: 'text/plain',
  markdown: 'text/plain',
  csv: 'text/csv',
  tsv: 'text/tab-separated-values',
  json: 'application/json',
  xml: 'application/xml',
  html: 'text/html',
  htm: 'text/html',
  rtf: 'application/rtf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  svg: 'image/svg+xml',
  ico: 'image/x-icon',
  avif: 'image/avif',
}

function resolveProjectPath(input: string) {
  const root = path.resolve(process.cwd())
  const candidate = path.isAbsolute(input) ? input : path.resolve(root, input)
  const resolved = path.normalize(path.resolve(candidate))
  if (resolved !== root && !resolved.startsWith(root + path.sep)) {
    throw new Error('The path must be inside the project folder')
  }
  const lower = resolved.toLowerCase()
  if (lower.includes(`${path.sep}appdata${path.sep}`) || lower.includes(`${path.sep}temp${path.sep}`)) {
    throw new Error('App data and temp folders are not allowed')
  }
  return resolved
}

export async function POST(request: Request) {
  let body: { path?: unknown }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
  }

  const raw = typeof body.path === 'string' ? body.path.trim().replace(/^"|"$/g, '') : ''
  if (!raw) return NextResponse.json({ error: 'A file path is required' }, { status: 400 })

  let target: string
  try {
    target = resolveProjectPath(raw)
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Invalid path' }, { status: 400 })
  }

  const extension = path.extname(target).slice(1).toLowerCase()
  if (!ALLOWED_EXTENSIONS.has(extension)) {
    return NextResponse.json({ error: `Unsupported file type: .${extension || 'unknown'}` }, { status: 400 })
  }

  const info = await stat(target).catch(() => null)
  if (!info?.isFile()) return NextResponse.json({ error: 'No file exists at that path' }, { status: 404 })
  if (info.size > MAX_SOURCE_BYTES) {
    return NextResponse.json({ error: `File exceeds the ${Math.round(MAX_SOURCE_BYTES / 1024 / 1024)} MB limit` }, { status: 413 })
  }

  const bytes = await readFile(target)
  return NextResponse.json({
    name: path.basename(target),
    base64: bytes.toString('base64'),
    type: MIME_TYPES[extension] ?? 'application/octet-stream',
    size: info.size,
  })
}
