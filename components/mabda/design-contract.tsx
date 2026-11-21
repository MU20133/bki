'use client'

import type { DesignPalette, DesignSpec } from '@/lib/types'

const ROLES: { key: keyof DesignPalette; label: string }[] = [
  { key: 'background', label: 'Paper' },
  { key: 'text', label: 'Text' },
  { key: 'primary', label: 'Primary' },
  { key: 'accent', label: 'Accent' },
  { key: 'muted', label: 'Muted' },
]

async function readFonts(files: FileList | null, design: DesignSpec): Promise<DesignSpec> {
  const list = [...(files ?? [])]
  if (list.length === 0) return design
  const fonts: Record<string, string> = {}
  const families = design.detectedFonts.length ? design.detectedFonts : [design.headingFont, design.bodyFont].filter(Boolean)
  for (const [index, file] of list.entries()) {
    const family = families[index] ?? file.name.replace(/\.[^.]+$/, '').trim()
    fonts[family] = await new Promise<string>((resolve) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.readAsDataURL(file)
    })
  }
  return { ...design, fonts }
}

export function DesignContract({ design, onChange }: { design: DesignSpec; onChange: (d: DesignSpec) => void }) {
  return (
    <div className="flex flex-col gap-3 rounded-md border bg-card p-3">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-medium">Style contract</p>
        <p className="font-mono text-xs text-muted-foreground">locked to sample</p>
      </div>
      <div className="grid grid-cols-5 gap-2">
        {ROLES.map((r) => (
          <label key={r.key} className="flex flex-col items-center gap-1">
            <span className="relative block size-9 overflow-hidden rounded-sm border" style={{ backgroundColor: design.palette[r.key] }} aria-label={`${r.label} color`} />
            <span className="text-xs text-muted-foreground">{r.label}</span>
            <span className="font-mono text-[11px] leading-none">{design.palette[r.key]}</span>
          </label>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <FontInput label="Heading font" value={design.headingFont} readOnly={design.detectedFonts.length > 0} onChange={(v) => onChange({ ...design, headingFont: v })} />
        <FontInput label="Body font" value={design.bodyFont} readOnly={design.detectedFonts.length > 0} onChange={(v) => onChange({ ...design, bodyFont: v })} />
      </div>
      <label className="flex flex-col gap-1">
        <span className="text-xs text-muted-foreground">Font files (.ttf .otf .woff2): embedded in the output and on the disc, so it looks right offline</span>
        <input
          type="file"
          accept=".ttf,.otf,.woff,.woff2"
          multiple
          onChange={async (e) => onChange(await readFonts(e.target.files, design))}
          className="text-xs"
        />
      </label>
      <div className="flex flex-col gap-1 border-t pt-3">
        <span className="text-xs text-muted-foreground">Footer owner name (copied from the design sample)</span>
        <div className="flex items-center gap-3">
          {design.footer.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={design.footer.logo} alt="Footer logo from the design sample" className="h-9 w-auto rounded-sm border" />
          )}
          <input
            value={design.footer.owner}
            readOnly
            className="h-8 flex-1 rounded-sm border bg-background px-2 text-sm"
          />
        </div>
        <p className="text-xs text-muted-foreground">Every page ends with the topic label, topic title, owner, QR mark and a simple page number. The full References block appears only above the last page&apos;s footer.</p>
      </div>
      <div className="flex flex-col gap-1 border-t pt-3">
        <span className="text-xs text-muted-foreground">Geometry read from the sample (locked)</span>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px] text-muted-foreground">
          <span>heading {design.layout.headingFontPx}px</span>
          <span>body {design.layout.bodyFontPx}px</span>
          <span>caption {design.layout.captionFontPx}px</span>
          <span>margins {design.layout.marginTopMm}/{design.layout.marginRightMm}/{design.layout.marginBottomMm}/{design.layout.marginLeftMm}mm</span>
          <span>header {design.layout.headerMm}mm</span>
          <span>footer {design.layout.footerMm}mm</span>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        {design.detectedFonts.length > 0
          ? `Fonts found in sample: ${design.detectedFonts.join(', ')}`
          : 'Image sample: fonts cannot be read from pixels — type the exact font names used in the form.'}
      </p>
    </div>
  )
}

function FontInput({ label, value, readOnly, onChange }: { label: string; value: string; readOnly: boolean; onChange: (v: string) => void }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}{readOnly ? ' (from M)' : ''}</span>
      <input
        value={value}
        readOnly={readOnly}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 rounded-sm border bg-background px-2 text-sm"
        style={{ fontFamily: `"${value}", sans-serif` }}
      />
    </label>
  )
}
