'use client'

import type { DesignSpec } from './types'

export type RenderAudit = { used: string[]; off: string[]; head: string; body: string; overflow: boolean }

const toHex = (r: number, g: number, b: number) =>
  '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('').toUpperCase()

/** Renders the finished publication in a hidden frame and reads back the colors, fonts and width it really uses. */
export function auditRender(html: string, design: DesignSpec, extraColors: string[] = []): Promise<RenderAudit | null> {
  return new Promise((resolve) => {
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-same-origin')
    frame.style.cssText = 'position:fixed;left:-9999px;top:0;width:880px;height:600px;border:0'
    const done = (v: RenderAudit | null) => {
      resolve(v)
      frame.remove()
    }
    frame.onload = () => {
      try {
        const doc = frame.contentDocument
        const win = frame.contentWindow
        if (!doc || !win) return done(null)
        const allowed = new Set([...Object.values(design.palette), ...extraColors].map((c) => c.toUpperCase()))
        const used = new Set<string>()
        doc.querySelectorAll('body, body *').forEach((el) => {
          const cs = win.getComputedStyle(el)
          for (const c of [cs.color, cs.backgroundColor]) {
            const m = c.match(/[\d.]+/g)
            if (!m || (m[3] !== undefined && Number(m[3]) === 0)) continue
            used.add(toHex(Number(m[0]), Number(m[1]), Number(m[2])))
          }
        })
        const family = (sel: string) => {
          const el = doc.querySelector(sel)
          return el ? win.getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g, '').trim() : ''
        }
        const sheet = (doc.querySelector('.sheet') ?? doc.body.firstElementChild) as HTMLElement | null
        done({
          used: [...used],
          off: [...used].filter((c) => !allowed.has(c)),
          head: family('h1'),
          body: family('p'),
          overflow: sheet ? sheet.scrollWidth > sheet.clientWidth + 1 : true,
        })
      } catch {
        done(null)
      }
    }
    frame.srcdoc = html // set before attaching, otherwise onload fires for the empty page
    document.body.appendChild(frame)
    setTimeout(() => done(null), 8000)
  })
}
