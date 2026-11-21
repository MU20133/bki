'use client'

import { AlertTriangle, Check, FileUp, ImageIcon, Loader2, X } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { fileKindLabel, formatFileSize } from '@/lib/normalize-upload'
import { cn } from '@/lib/utils'

type Props = {
  label: string
  tag: string
  hint: string
  file: File | null
  status?: { state: 'idle' | 'loading' | 'ready' | 'error'; text?: string }
  onFile: (file: File | null) => void
  accept?: string
  showImagePreview?: boolean
  validateFile?: (file: File) => string | null
}

export function FileField({
  label,
  tag,
  hint,
  file,
  status,
  onFile,
  accept = '*/*',
  showImagePreview = false,
  validateFile,
}: Props) {
  const id = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const depth = useRef(0)
  const [dragOver, setDragOver] = useState(false)
  const [localError, setLocalError] = useState<string | null>(null)

  const state = localError ? 'error' : (status?.state ?? 'idle')
  const displayText = localError ?? status?.text ?? hint
  const isImage = !!file && file.type.startsWith('image/')
  const showPreview = showImagePreview && isImage && state !== 'error'

  function validate(candidate: File): boolean {
    if (validateFile) {
      const message = validateFile(candidate)
      if (message) {
        setLocalError(message)
        return false
      }
    }
    setLocalError(null)
    return true
  }

  function take(list: FileList | null) {
    const candidate = list?.[0] ?? null
    if (!candidate) {
      setLocalError(null)
      onFile(null)
      return
    }
    if (!validate(candidate)) {
      onFile(null)
      return
    }
    onFile(candidate)
  }

  function clearFile() {
    setLocalError(null)
    onFile(null)
  }

  function openPicker() {
    inputRef.current?.click()
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {label}
        </label>
        <span className="font-mono text-xs text-muted-foreground">{tag}</span>
      </div>
      <div
        role="button"
        tabIndex={0}
        aria-label={`Choose ${label} file`}
        onClick={openPicker}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            openPicker()
          }
        }}
        onDragEnter={(event) => {
          event.preventDefault()
          depth.current += 1
          setDragOver(true)
        }}
        onDragOver={(event) => {
          event.preventDefault()
          event.dataTransfer.dropEffect = 'copy'
        }}
        onDragLeave={(event) => {
          event.preventDefault()
          depth.current -= 1
          if (depth.current <= 0) {
            depth.current = 0
            setDragOver(false)
          }
        }}
        onDrop={(event) => {
          event.preventDefault()
          depth.current = 0
          setDragOver(false)
          take(event.dataTransfer.files)
        }}
        className={cn(
          'group flex cursor-pointer items-center gap-3 rounded-md border border-dashed bg-card px-3 py-3 transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          file && 'border-solid',
          dragOver && 'border-primary bg-primary/5',
          state === 'error' && 'border-destructive',
        )}
      >
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-sm bg-secondary text-muted-foreground',
            state === 'ready' && 'bg-primary text-primary-foreground',
            state === 'error' && 'bg-destructive text-destructive-foreground',
          )}
          aria-hidden="true"
        >
          {state === 'loading' ? (
            <Loader2 className="size-4 animate-spin" />
          ) : state === 'ready' ? (
            <Check className="size-4" />
          ) : state === 'error' ? (
            <AlertTriangle className="size-4" />
          ) : isImage ? (
            <ImageIcon className="size-4" />
          ) : (
            <FileUp className="size-4" />
          )}
        </span>
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-sm">{file ? file.name : 'Choose or drop a file'}</span>
          {file ? (
            <span className="truncate font-mono text-xs text-foreground/80">
              {formatFileSize(file.size)} · {fileKindLabel(file)}
              {file.type ? ` · ${file.type}` : ''}
            </span>
          ) : null}
          <span className={cn('truncate text-xs', state === 'error' ? 'text-destructive' : 'text-muted-foreground')}>
            {displayText}
          </span>
        </span>
        {file ? (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              clearFile()
            }}
            aria-label="Remove file"
            className="ml-auto flex size-7 shrink-0 items-center justify-center rounded-sm text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X className="size-4" />
          </button>
        ) : null}
      </div>

      {showPreview ? <ImagePreview file={file as File} /> : null}

      <input
        ref={inputRef}
        id={id}
        type="file"
        accept={accept}
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => {
          take(event.target.files)
          event.target.value = ''
        }}
      />
    </div>
  )
}

function ImagePreview({ file }: { file: File }) {
  const [url, setUrl] = useState<string | null>(null)

  if (typeof window !== 'undefined' && !url) {
    const objectUrl = URL.createObjectURL(file)
    setUrl(objectUrl)
  }

  return (
    <div className="overflow-hidden rounded-md border bg-card">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={url}
          alt={file.name}
          className="max-h-64 w-full object-contain"
        />
      ) : (
        <div className="flex h-32 items-center justify-center text-xs text-muted-foreground">
          <Loader2 className="mr-2 size-4 animate-spin" /> جارٍ تحضير المعاينة…
        </div>
      )}
    </div>
  )
}
