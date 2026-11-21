import { Loader2 } from 'lucide-react'
import { cn } from '@/lib/utils'

export type StepState = 'pending' | 'running' | 'done' | 'blocked' | 'error'

const STATE_LABEL: Record<StepState, string> = {
  pending: 'Pending',
  running: 'Running',
  done: 'Complete',
  blocked: 'Rejected',
  error: 'Error',
}

type Props = {
  index: string
  title: string
  description: string
  state: StepState
  status?: string
  children?: React.ReactNode
}

export function StepCard({ index, title, description, state, status, children }: Props) {
  return (
    <section
      className={cn('rounded-lg border bg-card', state === 'pending' && 'opacity-70')}
      aria-labelledby={`step-${index}`}
    >
      <header className="flex items-start gap-4 border-b px-4 py-3 sm:px-5">
        <span
          className={cn(
            'mt-0.5 flex h-7 min-w-7 items-center justify-center rounded-sm border px-1.5 font-mono text-xs',
            state === 'done' && 'border-primary bg-primary text-primary-foreground',
            state === 'running' && 'border-primary text-primary',
            (state === 'blocked' || state === 'error') && 'border-destructive bg-destructive text-destructive-foreground',
          )}
          aria-hidden="true"
        >
          {state === 'running' ? <Loader2 className="size-3.5 animate-spin" /> : index}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3">
            <h2 id={`step-${index}`} className="text-base font-semibold">
              {title}
            </h2>
            <span className="font-mono text-xs uppercase tracking-wider text-muted-foreground">{STATE_LABEL[state]}</span>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">{status ?? description}</p>
        </div>
      </header>
      {children && <div className="px-4 py-4 sm:px-5">{children}</div>}
    </section>
  )
}
