const textEncoder = new TextEncoder()

const encode = (value: string) => textEncoder.encode(value)

function concat(parts: Uint8Array[]) {
  const size = parts.reduce((sum, part) => sum + part.length, 0)
  const out = new Uint8Array(size)
  let offset = 0
  for (const part of parts) {
    out.set(part, offset)
    offset += part.length
  }
  return out
}

/** Assemble a PDF from object bodies. Body 0 becomes object 1 and must be the catalog. */
export function assemblePdf(objectBodies: (string | Uint8Array)[]) {
  const header = encode('%PDF-1.4\n')
  const chunks: Uint8Array[] = [header]
  const offsets = [0]
  let cursor = header.length

  objectBodies.forEach((body, index) => {
    const id = index + 1
    offsets[id] = cursor
    const head = encode(`${id} 0 obj\n`)
    const raw = typeof body === 'string' ? encode(body) : body
    const tail = encode('\nendobj\n')
    chunks.push(head, raw, tail)
    cursor += head.length + raw.length + tail.length
  })

  let xref = `xref\n0 ${objectBodies.length + 1}\n0000000000 65535 f \n`
  for (let id = 1; id <= objectBodies.length; id++) {
    xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`
  }
  chunks.push(encode(xref))
  chunks.push(encode(`trailer\n<< /Size ${objectBodies.length + 1} /Root 1 0 R >>\nstartxref\n${cursor}\n%%EOF\n`))
  return concat(chunks)
}

function pdfText(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

function winAnsi(value: string) {
  return value.replace(/\t/g, '  ').replace(/[^\x20-\x7E]/g, '?')
}

function wrapLine(text: string, width: number) {
  const lines: string[] = []
  for (const paragraph of text.split('\n')) {
    if (!paragraph.trim()) {
      lines.push('')
      continue
    }
    let line = ''
    for (const word of paragraph.split(/\s+/)) {
      const pieces = word.length > width ? word.match(new RegExp(`.{1,${width}}`, 'g')) ?? [word] : [word]
      for (const piece of pieces) {
        const next = line ? `${line} ${piece}` : piece
        if (next.length > width && line) {
          lines.push(line)
          line = piece
        } else {
          line = next
        }
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

/** Text-only PDF. Non-ASCII characters are preserved by the caller in ParsedPdf, not in this visual layer. */
export function buildTextPdf(pages: string[]) {
  const source = pages.length > 0 ? pages : ['(empty file)']
  const bodies: (string | Uint8Array)[] = ['', '', '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>']
  const pageIds: number[] = []

  for (const page of source) {
    const lines = wrapLine(winAnsi(page), 90).slice(0, 52)
    let stream = 'BT\n/F1 11 Tf\n50 800 Td\n14 TL\n'
    lines.forEach((line, index) => {
      stream += `(${pdfText(line)}) Tj\n`
      if (index < lines.length - 1) stream += 'T*\n'
    })
    if (lines.length === 0) stream += '( ) Tj\n'
    stream += 'ET'
    const contentId = bodies.length + 1
    bodies.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    const pageId = bodies.length + 1
    pageIds.push(pageId)
    bodies.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents ${contentId} 0 R /Resources << /Font << /F1 3 0 R >> >> >>`,
    )
  }

  bodies[0] = '<< /Type /Catalog /Pages 2 0 R >>'
  bodies[1] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`
  return assemblePdf(bodies)
}

export type JpegPage = { jpeg: Uint8Array; width: number; height: number }

/** One PDF page per JPEG, scaled onto A4. */
export function buildJpegPdf(pages: JpegPage[]) {
  const source = pages.length > 0 ? pages : []
  if (source.length === 0) return buildTextPdf(['(empty image)'])
  const bodies: (string | Uint8Array)[] = ['', '']
  const pageIds: number[] = []
  const pageWidth = 595
  const pageHeight = 842

  for (const page of source) {
    const stream = `q\n${pageWidth} 0 0 ${pageHeight} 0 0 cm\n/Im0 Do\nQ`
    bodies.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`)
    const imageId = bodies.length + 1
    const dictionary = `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`
    bodies.push(concat([encode(dictionary), page.jpeg, encode('\nendstream')]))
    const pageId = bodies.length + 1
    pageIds.push(pageId)
    bodies.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Contents ${imageId - 1} 0 R /Resources << /XObject << /Im0 ${imageId} 0 R >> >> >>`,
    )
  }

  bodies[0] = '<< /Type /Catalog /Pages 2 0 R >>'
  bodies[1] = `<< /Type /Pages /Count ${pageIds.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`
  return assemblePdf(bodies)
}
