/* eslint-disable @next/next/no-img-element */
import type { Figure, GeneratedDocument, ScanResult } from '@/lib/types'

type Props = { scan: ScanResult; figures: Figure[]; doc: GeneratedDocument }

export function ExpansionResult({ scan, figures, doc }: Props) {
  const used = new Set(doc.sections.flatMap((s) => s.figureIds))
  const fromR2 = doc.sections.filter((s) => s.sources.some((x) => x.reference === 2)).length
  return (
    <div className="flex flex-col gap-4">
      <dl className="grid grid-cols-3 gap-3 border-b pb-4">
        <Stat label="R2 pages matched" value={String((scan?.ref2Hits ?? []).slice(0, 8).length)} />
        <Stat label="Sections using R2" value={`${fromR2}/${(doc?.sections ?? []).length}`} />
        <Stat label="Figures attached" value={`${used.size}/${(figures ?? []).length}`} />
      </dl>

      <ol className="flex flex-col gap-2">
        {doc.sections.map((s, i) => (
          <li key={i} className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
            <span className="font-medium" dir="auto">
              {s.heading}
            </span>
            <span className="flex gap-1">
              {s.sources.slice(0, 5).map((x, j) => (
                <span
                  key={j}
                  className={
                    x.reference === 1
                      ? 'rounded-sm bg-secondary px-1.5 font-mono text-[11px]'
                      : 'rounded-sm bg-primary px-1.5 font-mono text-[11px] text-primary-foreground'
                  }
                >
                  R{x.reference}·p{x.page}
                </span>
              ))}
            </span>
          </li>
        ))}
      </ol>

      {(figures ?? []).length > 0 ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {figures.map((f) => {
            const cap = doc.figureCaptions.find((c) => c.id === f.id)
            return (
              <li key={f.id} className="flex flex-col gap-1.5">
                <div className="relative overflow-hidden rounded-sm border bg-background">
                  <img src={f.dataUrl} alt={cap?.alt ?? `Figure from Reference ${f.reference}, page ${f.page}`} className="aspect-[4/3] w-full object-contain" />
                  {!used.has(f.id) && (
                    <span className="absolute inset-x-0 bottom-0 bg-foreground/80 px-1.5 py-0.5 text-center font-mono text-[10px] text-background">
                      not attached
                    </span>
                  )}
                </div>
                <p className="font-mono text-[11px] text-muted-foreground">{f.id}</p>
                {cap && (
                  <p className="text-xs leading-snug" dir="auto">
                    {cap.caption}
                  </p>
                )}
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No embedded illustrations, diagrams, tables, or charts were found in the selected references.</p>
      )}
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="font-mono text-lg tabular-nums">{value}</dd>
    </div>
  )
}
