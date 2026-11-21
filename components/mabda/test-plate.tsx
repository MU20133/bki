'use client'

import { useState } from 'react'
import type { TestResult } from '@/lib/types'
import { cn } from '@/lib/utils'

const COLUMNS: Record<number, number> = { 15: 5, 25: 5, 33: 11, 45: 9, 100: 10 }
const ROW_LABELS = 'ABCDEFGHIJKLMNOPQRST'

type Props = { count: number; results: TestResult[] | null }

export function TestPlate({ count, results }: Props) {
  const [selected, setSelected] = useState<number | null>(null)
  const cols = COLUMNS[count] ?? 10
  const rows = Math.ceil(count / cols)
  const tally = { pass: 0, warn: 0, fail: 0, na: 0 }
  results?.forEach((r) => tally[r.status]++)
  const active = selected !== null && results ? results[selected] : null
  const issues = results?.filter((r) => r.status === 'warn' || r.status === 'fail') ?? []

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">Test plate · {count} wells</p>
          <p className="text-2xl font-semibold tabular-nums">
            {results ? `${tally.pass}/${count - tally.na} passed` : 'Awaiting sample'}
          </p>
        </div>
        {results && (
          <dl className="flex gap-4 font-mono text-xs">
            <Legend className="bg-primary" label="Pass" value={tally.pass} />
            <Legend className="bg-accent" label="Warn" value={tally.warn} />
            <Legend className="bg-destructive" label="Fail" value={tally.fail} />
            <Legend className="bg-muted" label="N/A" value={tally.na} />
          </dl>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border-2 border-foreground/80 bg-card p-3 sm:p-4">
        <div
          className="grid min-w-max gap-1.5 sm:gap-2"
          style={{ gridTemplateColumns: `1.25rem repeat(${cols}, minmax(1.5rem, 2.25rem))` }}
          role="grid"
          aria-label="Compliance test results"
        >
          <span aria-hidden="true" />
          {Array.from({ length: cols }, (_, c) => (
            <span key={c} className="text-center font-mono text-[10px] text-muted-foreground" aria-hidden="true">
              {c + 1}
            </span>
          ))}
          {Array.from({ length: rows }, (_, r) => (
            <Row key={r}>
              <span className="flex items-center font-mono text-[10px] text-muted-foreground" aria-hidden="true">
                {ROW_LABELS[r]}
              </span>
              {Array.from({ length: cols }, (_, c) => {
                const i = r * cols + c
                if (i >= count) return <span key={c} aria-hidden="true" />
                const res = results?.[i]
                return (
                  <button
                    key={c}
                    type="button"
                    role="gridcell"
                    onClick={() => setSelected(i)}
                    aria-label={res ? `${res.id} ${res.name}: ${res.status}` : `Test ${i + 1} pending`}
                    aria-pressed={selected === i}
                    disabled={!res}
                    className={cn(
                      'aspect-square w-full rounded-full border-2 transition-transform',
                      !res && 'border-border bg-background',
                      res?.status === 'pass' && 'border-primary bg-primary',
                      res?.status === 'warn' && 'border-accent bg-accent',
                      res?.status === 'fail' && 'border-destructive bg-destructive',
                      res?.status === 'na' && 'border-border bg-muted',
                      res && 'hover:scale-110 focus-visible:scale-110',
                      selected === i && 'ring-2 ring-foreground ring-offset-2 ring-offset-card',
                    )}
                    style={res ? { animation: `well-in 300ms ease-out ${i * 18}ms both` } : undefined}
                  />
                )
              })}
            </Row>
          ))}
        </div>
      </div>

      <div className="min-h-16 rounded-md border bg-card p-3 text-sm" aria-live="polite">
        {active ? (
          <div className="flex flex-col gap-1">
            <p className="font-mono text-xs text-muted-foreground">
              {active.id} · {active.category}
            </p>
            <p className="font-medium">{active.name}</p>
            <p className="text-muted-foreground">{active.detail}</p>
          </div>
        ) : (
          <p className="text-muted-foreground">
            {results ? 'Select a well to read its result.' : 'Each well is one compliance test against the design sample, both references and the human-voice rules.'}
          </p>
        )}
      </div>

      {issues.length > 0 && (
        <details className="rounded-md border bg-card">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium">
            {issues.length} item{issues.length === 1 ? '' : 's'} to review
          </summary>
          <ul className="flex flex-col divide-y border-t">
            {issues.map((r) => (
              <li key={r.id} className="flex gap-3 px-3 py-2 text-sm">
                <span
                  className={cn('mt-1.5 size-2 shrink-0 rounded-full', r.status === 'warn' ? 'bg-accent' : 'bg-destructive')}
                  aria-hidden="true"
                />
                <span className="flex flex-col">
                  <span>
                    <span className="font-mono text-xs text-muted-foreground">{r.id}</span> {r.name}
                  </span>
                  <span className="text-muted-foreground">{r.detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function Row({ children }: { children: React.ReactNode }) {
  return (
    <div role="row" className="contents">
      {children}
    </div>
  )
}

function Legend({ className, label, value }: { className: string; label: string; value: number }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className={cn('size-2.5 rounded-full', className)} aria-hidden="true" />
      <dt>{label}</dt>
      <dd className="tabular-nums">{value}</dd>
    </div>
  )
}
