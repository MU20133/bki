import { Workbench } from '@/components/mabda/workbench'

export default function Page() {
  return (
    <main className="min-h-dvh">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-3 px-4 py-4 sm:px-6">
          <div className="flex items-baseline gap-3">
            <h1 className="text-xl font-semibold tracking-tight">bki</h1>
            <span className="font-mono text-xs uppercase tracking-widest text-muted-foreground">verification bench</span>
          </div>
          <p className="max-w-xl text-sm leading-relaxed text-muted-foreground text-pretty">
            Build scientific abstracts, brochures and manuals that stay true to their references and to your design sample.
          </p>
        </div>
      </header>
      <Workbench />
    </main>
  )
}
