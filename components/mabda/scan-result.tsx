import type { FooterScan, Passage, Verification } from '@/lib/types'
import { cn } from '@/lib/utils'

type Props = {
  verification: Verification
  keywords: string[]
  coverage: number
  hits: Passage[]
  pageCount: number
  footer?: FooterScan
}

export function ScanResult({ verification, keywords = [], coverage, hits = [], pageCount, footer }: Props) {
  const ok = verification.isPartOfReference
  const hitPages = new Set((hits ?? []).slice(0, 12).map((h) => h.page))
  const maxScore = (hits ?? [])[0]?.score ?? 1
  return (
    <div className="flex flex-col gap-4">
      <div
        className={cn(
          'flex flex-col gap-1 rounded-md border-l-0 p-3',
          ok ? 'bg-primary text-primary-foreground' : 'bg-destructive text-destructive-foreground',
        )}
      >
        <p className="font-mono text-xs uppercase tracking-wider">
          {ok ? 'Verified' : 'Not part of the reference'} · confidence {Math.round(verification.confidence * 100)}%
        </p>
        <p className="text-sm leading-relaxed">{verification.verdict}</p>
      </div>

      {footer && (
        <p className="font-mono text-xs text-muted-foreground">
          Page-bottom scan: {footer.pages.length ? `subject found at the bottom of ${footer.pages.slice(0, 8).map((p) => `p${p}`).join(', ')}` : 'no subject terms in page footers'} · reference list: {footer.list ? 'subject found' : 'not found'}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
          Page scan · {hitPages.size} of {pageCount} pages matched · keyword coverage {Math.round(coverage * 100)}%
        </p>
        <div className="flex h-8 items-end gap-px" aria-hidden="true">
          {Array.from({ length: pageCount }, (_, i) => {
            const hit = hits.find((h) => h.page === i + 1)
            const h = hit ? Math.max(18, (hit.score / maxScore) * 100) : 8
            return (
              <span
                key={i}
                className={cn('flex-1 rounded-t-[1px]', hit && hitPages.has(i + 1) ? 'bg-primary' : hit ? 'bg-primary/40' : 'bg-border')}
                style={{ height: `${h}%` }}
              />
            )
          })}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {keywords.map((k) => (
            <span key={k} className="rounded-sm border bg-background px-1.5 py-0.5 font-mono text-xs">
              {k}
            </span>
          ))}
        </div>
      </div>

      {ok && (
        <dl className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Main topic (Reference 1)</dt>
            <dd className="text-sm font-medium">{verification.mainTopic}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Sub-ideas</dt>
            <dd className="text-sm leading-relaxed">{verification.subIdeas.join(' · ') || '—'}</dd>
          </div>
        </dl>
      )}

      {verification.evidence.length > 0 && (
        <ul className="flex flex-col gap-2">
          {verification.evidence.map((e, i) => (
            <li key={i} className="flex gap-3 text-sm">
              <span className="shrink-0 font-mono text-xs text-muted-foreground">p.{e.page}</span>
              <q className="leading-relaxed text-pretty" dir="auto">
                {e.quote}
              </q>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
