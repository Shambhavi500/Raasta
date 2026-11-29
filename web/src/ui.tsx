import { ArrowLeft, ChevronDown, ChevronUp, X } from 'lucide-react'
import { useEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'

export function Button({
  variant = 'primary', className = '', type = 'button', ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'outline' | 'text' | 'danger' }) {
  return <button type={type} className={`button button-${variant} ${className}`} {...props} />
}

export function Back({ onClick, floating = false }: { onClick: () => void; floating?: boolean }) {
  return <button type="button" className={`icon-button ${floating ? 'map-button' : ''}`} aria-label="Back" onClick={onClick}><ArrowLeft size={21} aria-hidden /></button>
}

export function Header({ title, back }: { title: string; back?: () => void }) {
  return <header className="stage-header">{back && <Back onClick={back} />}<h1>{title}</h1></header>
}

export function Action({ children }: { children: ReactNode }) {
  return <footer className="stage-action">{children}</footer>
}

export type SheetState = 'collapsed' | 'default' | 'expanded'
const sheetOrder: SheetState[] = ['default', 'expanded', 'collapsed']
const sheetLabels: Record<SheetState, string> = {
  collapsed: 'Sheet collapsed. Expand panel',
  default: 'Expand panel or collapse to view map',
  expanded: 'Collapse panel to view map',
}

export function MapLayout({
  kind, map, overlay, children, action,
}: { kind: string; map: ReactNode; overlay: ReactNode; children: ReactNode; action?: ReactNode }) {
  const [sheet, setSheet] = useState<SheetState>('default')
  const dragStartY = useRef<number | null>(null)

  function cycleSheet() {
    setSheet(current => sheetOrder[(sheetOrder.indexOf(current) + 1) % sheetOrder.length])
  }

  function onHandlePointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    dragStartY.current = event.clientY
  }

  function onHandlePointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    if (dragStartY.current === null) return
    const delta = event.clientY - dragStartY.current
    dragStartY.current = null
    if (Math.abs(delta) < 28) return
    event.preventDefault()
    if (delta < 0) {
      setSheet(current => current === 'collapsed' ? 'default' : 'expanded')
    } else {
      setSheet(current => current === 'expanded' ? 'default' : 'collapsed')
    }
  }

  return <main className={`map-layout map-layout-${kind} sheet-${sheet}${kind === 'planner' ? ' has-bottom-nav' : ''}`} id="main-content">
    <div className="map-area">{map}<div className="map-overlay">{overlay}</div></div>
    <div className="map-sheet">
      <button
        type="button"
        className="sheet-handle-button"
        aria-label={sheetLabels[sheet]}
        aria-expanded={sheet === 'expanded'}
        onClick={cycleSheet}
        onPointerDown={onHandlePointerDown}
        onPointerUp={onHandlePointerUp}
      >
        <span className="sheet-handle" aria-hidden="true" />
        <span className="sheet-handle-hint" aria-hidden="true">
          {sheet === 'collapsed' ? <ChevronUp size={14} /> : sheet === 'expanded' ? <ChevronDown size={14} /> : null}
          {sheet === 'collapsed' ? 'Show panel' : sheet === 'expanded' ? 'Show map' : ''}
        </span>
      </button>
      <div className="sheet-body">{children}</div>
      {action && <Action>{action}</Action>}
    </div>
  </main>
}

export function Dialog({
  title, close, children, className = '',
}: { title: string; close: () => void; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current
    dialog?.showModal()
    return () => dialog?.close()
  }, [])
  return <dialog ref={ref} className={`dialog ${className}`} aria-labelledby="dialog-title"
    onCancel={event => { event.preventDefault(); close() }}
    onClick={event => { if (event.target === event.currentTarget) close() }}>
    <section className="dialog-inner">
      <div className="sheet-handle" aria-hidden="true" />
      <div className="dialog-heading">
        <h2 id="dialog-title">{title}</h2>
        <button type="button" className="icon-button" aria-label="Close" onClick={close}><X size={20} aria-hidden /></button>
      </div>
      {children}
    </section>
  </dialog>
}

export function distanceLabel(meters: number) {
  return meters >= 1000 ? `${(meters / 1000).toFixed(1)} km` : `${Math.round(meters)} m`
}

export function crowDistance(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = Math.PI / 180
  const lat = (b.lat - a.lat) * rad
  const lon = (b.lon - a.lon) * rad
  const squared = Math.sin(lat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(lon / 2) ** 2
  return 12_742_000 * Math.asin(Math.min(1, Math.sqrt(squared)))
}

export function localDate() {
  const date = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' })
  const parts = Object.fromEntries(date.formatToParts().map(part => [part.type, part.value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function readSaved<T>(key: string, fallback: T, tabOnly = false, valid?: (value: unknown) => boolean): T {
  try {
    const raw = (tabOnly ? sessionStorage : localStorage).getItem(`raasta:v1:${key}`)
    if (raw === null) return fallback
    const value: unknown = JSON.parse(raw)
    return valid && !valid(value) ? fallback : value as T
  } catch {
    return fallback
  }
}

export function writeSaved(key: string, value: unknown, tabOnly = false) {
  try {
    const storage = tabOnly ? sessionStorage : localStorage
    if (value === null) storage.removeItem(`raasta:v1:${key}`)
    else storage.setItem(`raasta:v1:${key}`, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export function itemKey() {
  return globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`
}
