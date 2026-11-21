'use client'

import { useRef } from 'react'
import { cn } from '@/lib/utils'

type Option<T extends string | number> = { value: T; label: string }

type Props<T extends string | number> = {
  legend: string
  name: string
  options: readonly Option<T>[]
  value: T
  onChange: (value: T) => void
  mono?: boolean
}

export function Segmented<T extends string | number>({ legend, name, options, value, onChange, mono }: Props<T>) {
  const buttons = useRef<(HTMLButtonElement | null)[]>([])

  function select(index: number) {
    const option = options[index]
    if (!option) return
    onChange(option.value)
    buttons.current[index]?.focus()
  }

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div id={name} role="radiogroup" aria-label={legend} className="flex flex-wrap gap-1 rounded-md border bg-card p-1">
        {options.map((o, index) => {
          const checked = o.value === value
          return (
            <button
              key={String(o.value)}
              ref={(el) => {
                buttons.current[index] = el
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              onClick={() => onChange(o.value)}
              onKeyDown={(event) => {
                if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                  event.preventDefault()
                  select((index + 1) % options.length)
                } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                  event.preventDefault()
                  select((index - 1 + options.length) % options.length)
                }
              }}
              className={cn(
                'flex-1 cursor-pointer rounded-sm px-2.5 py-1.5 text-center text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                mono && 'font-mono',
                checked ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
              )}
            >
              {o.label}
            </button>
          )
        })}
      </div>
    </fieldset>
  )
}
