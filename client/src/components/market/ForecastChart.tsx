'use client'

import { useEffect, useRef, useState } from 'react'

/**
 * A crop's monthly series: five years of figures (solid) and the forecast
 * after them (dashed), with its 80% range shaded and a "Now" line. Used for
 * the estimated monthly demand in tonnes (with the area's production as a
 * second, green line) and for the PSA farmgate price per kg. Moving over the
 * chart (or touching it) shows the month under the pointer; a hidden table
 * carries every number for screen readers.
 */
export interface ActualPoint { month: string; value: number }
export interface ForecastPointView { month: string; value: number; lower: number; upper: number }

// From the Market charts' validated palette (dataviz validate_palette, light surface).
const ACTUAL = '#2a6fdb'
const FORECAST = '#c25e0a'
const SUPPLY = '#2f8a43'

export interface SupplySeries { label: string; actual: ActualPoint[]; forecast: ActualPoint[] }
type Unit = 'peso' | 'tonnes'
const fmt = (unit: Unit, n: number) => (unit === 'peso' ? `₱${n.toFixed(2)}` : `${Math.round(n).toLocaleString('en-PH')} t`)
const axis = (unit: Unit, n: number) => (unit === 'peso' ? `₱${n}` : n >= 10000 ? `${n / 1000}k t` : `${n.toLocaleString('en-PH')} t`)

const W = 720
const H = 250
const PAD = { top: 14, right: 16, bottom: 28, left: 48 }

const index = (m: string) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5, 7)) - 1
const monthKey = (i: number) => `${Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`
const monthLong = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export default function ForecastChart({ actual, forecast, now, title, unit = 'peso', actualLabel = 'PSA farmgate price', supply }: {
  actual: ActualPoint[]; forecast: ForecastPointView[]; now: string; title: string
  unit?: Unit; actualLabel?: string; supply?: SupplySeries
}) {
  const peso = (n: number) => fmt(unit, n)
  const per = unit === 'peso' ? '/kg' : ''
  const svgRef = useRef<SVGSVGElement>(null)
  const [hover, setHover] = useState<number | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  // On a phone the chart scrolls sideways: open it on the newest months and the forecast.
  const lastKey = forecast.at(-1)?.month ?? actual.at(-1)?.month
  useEffect(() => {
    const el = scroller.current
    if (el) el.scrollLeft = el.scrollWidth
  }, [lastKey])
  if (actual.length === 0 && forecast.length === 0) return null

  const first = index(actual[0]?.month ?? forecast[0].month)
  const last = index(forecast.at(-1)?.month ?? actual.at(-1)!.month)
  const span = Math.max(1, last - first)
  // Supply only within the demand's months, so both lines share one time axis.
  const supplyPts = supply ? [...supply.actual.map((p) => ({ ...p, f: false })), ...supply.forecast.map((p) => ({ ...p, f: true }))]
    .filter((p, k, all) => index(p.month) >= first && index(p.month) <= last && all.findIndex((q) => q.month === p.month) === k) : []
  const max = Math.max(...actual.map((p) => p.value), ...forecast.map((p) => p.upper), ...supplyPts.map((p) => p.value)) * 1.1
  const x = (i: number) => PAD.left + ((i - first) / span) * (W - PAD.left - PAD.right)
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom)
  const grid = niceTicks(max)

  const byMonth = new Map<number, { actual?: number; forecast?: ForecastPointView; supply?: number }>()
  for (const p of actual) byMonth.set(index(p.month), { ...byMonth.get(index(p.month)), actual: p.value })
  for (const p of forecast) byMonth.set(index(p.month), { ...byMonth.get(index(p.month)), forecast: p })
  for (const p of supplyPts) byMonth.set(index(p.month), { ...byMonth.get(index(p.month)), supply: p.value })
  const supplyActual = supplyPts.filter((p) => !p.f)
  const supplyForecast = supplyPts.filter((p) => p.f)
  // The supply forecast starts from the last supply figure too.
  const sJoin = supplyActual.at(-1)
  const supplyF = [...(sJoin && supplyForecast[0] && index(supplyForecast[0].month) === index(sJoin.month) + 1 ? [sJoin] : []), ...supplyForecast]

  // Lines break where a month is missing.
  const segments: ActualPoint[][] = []
  for (const p of actual) {
    const seg = segments.at(-1)
    if (seg && index(p.month) === index(seg.at(-1)!.month) + 1) seg.push(p)
    else segments.push([p])
  }
  const line = (pts: { i: number; v: number }[]) => pts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
  // The forecast starts from the last actual figure, so the two lines meet.
  const lastActual = actual.at(-1)
  const joined = lastActual && forecast.length && index(forecast[0].month) === index(lastActual.month) + 1
  const fPts = [...(joined ? [{ i: index(lastActual.month), v: lastActual.value, lo: lastActual.value, hi: lastActual.value }] : []),
    ...forecast.map((p) => ({ i: index(p.month), v: p.value, lo: p.lower, hi: p.upper }))]
  const band = fPts.length > 1
    ? `${fPts.map((p, k) => `${k ? 'L' : 'M'}${x(p.i).toFixed(1)},${y(p.hi).toFixed(1)}`).join(' ')} ${[...fPts].reverse().map((p) => `L${x(p.i).toFixed(1)},${y(p.lo).toFixed(1)}`).join(' ')} Z`
    : ''

  const years: number[] = []
  for (let i = first; i <= last; i++) if (i % 12 === 0) years.push(i)
  const nowI = index(now)

  function onMove(e: React.PointerEvent<SVGSVGElement>) {
    const r = svgRef.current?.getBoundingClientRect()
    if (!r) return
    const vx = ((e.clientX - r.left) / r.width) * W
    const i = Math.round(first + ((vx - PAD.left) / (W - PAD.left - PAD.right)) * span)
    setHover(i >= first && i <= last && byMonth.has(i) ? i : null)
  }
  const h = hover !== null ? byMonth.get(hover) : undefined

  const lastF = forecast.at(-1)
  return (
    <figure className="w-full min-w-0 max-w-[880px]">
      <figcaption className="text-sm font-semibold text-soil mb-1">{title}</figcaption>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 mb-1 text-xs text-gray-700" aria-hidden>
        <li className="inline-flex items-center gap-1.5">
          <svg width="18" height="8"><line x1="1" x2="17" y1="4" y2="4" stroke={ACTUAL} strokeWidth="2" /></svg>{actualLabel}
        </li>
        <li className="inline-flex items-center gap-1.5">
          <svg width="18" height="8"><line x1="1" x2="17" y1="4" y2="4" stroke={FORECAST} strokeWidth="2" strokeDasharray="5 3" /></svg>Forecast
        </li>
        <li className="inline-flex items-center gap-1.5">
          <svg width="18" height="10"><rect x="1" y="1" width="16" height="8" rx="2" fill={FORECAST} opacity="0.18" /></svg>Likely range (8 in 10)
        </li>
        {supply && supplyPts.length > 0 && (
          <li className="inline-flex items-center gap-1.5">
            <svg width="18" height="8"><line x1="1" x2="17" y1="4" y2="4" stroke={SUPPLY} strokeWidth="2" /></svg>{supply.label} (dashed: forecast)
          </li>
        )}
      </ul>
      <div ref={scroller} className="relative overflow-x-auto">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full min-w-[560px] h-auto touch-pan-x"
          role="img"
          aria-label={`${title}.${lastActual ? ` Latest figure ${peso(lastActual.value)} in ${monthLong(lastActual.month)}.` : ''}${lastF ? ` Forecast ${peso(lastF.value)} in ${monthLong(lastF.month)}, likely between ${peso(lastF.lower)} and ${peso(lastF.upper)}.` : ''}`}
          onPointerMove={onMove}
          onPointerDown={onMove}
          onPointerLeave={() => setHover(null)}
        >
          {grid.map((g) => (
            <g key={g}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(g)} y2={y(g)} stroke="#e5e7eb" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(g) + 4} textAnchor="end" fontSize={11} fill="#6b7280">{axis(unit, g)}</text>
            </g>
          ))}
          {years.map((i) => (
            <g key={i}>
              <line x1={x(i)} x2={x(i)} y1={H - PAD.bottom} y2={H - PAD.bottom + 4} stroke="#9ca3af" />
              <text x={x(i) + 3} y={H - 8} fontSize={11} fill="#6b7280">{Math.floor(i / 12)}</text>
            </g>
          ))}
          {nowI >= first && nowI <= last && (
            <g>
              <line x1={x(nowI)} x2={x(nowI)} y1={PAD.top} y2={H - PAD.bottom} stroke="#9ca3af" strokeDasharray="2 3" />
              <text x={x(nowI) - 4} y={PAD.top + 10} textAnchor="end" fontSize={11} fill="#4b5563">Now</text>
            </g>
          )}
          {band && <path d={band} fill={FORECAST} opacity={0.18} />}
          {segments.map((seg) => (
            <path key={seg[0].month} d={line(seg.map((p) => ({ i: index(p.month), v: p.value })))} fill="none" stroke={ACTUAL} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          ))}
          {supplyActual.length > 1 && <path d={line(supplyActual.map((p) => ({ i: index(p.month), v: p.value })))} fill="none" stroke={SUPPLY} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {supplyF.length > 1 && <path d={line(supplyF.map((p) => ({ i: index(p.month), v: p.value })))} fill="none" stroke={SUPPLY} strokeWidth={2} strokeDasharray="5 3" strokeLinejoin="round" />}
          {fPts.length > 1 && <path d={line(fPts)} fill="none" stroke={FORECAST} strokeWidth={2} strokeDasharray="5 3" strokeLinejoin="round" />}
          {hover !== null && h && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={H - PAD.bottom} stroke="#6b7280" strokeWidth={1} />
              {h.actual !== undefined && <circle cx={x(hover)} cy={y(h.actual)} r={4.5} fill={ACTUAL} stroke="#fff" strokeWidth={2} />}
              {h.forecast && <circle cx={x(hover)} cy={y(h.forecast.value)} r={4.5} fill={FORECAST} stroke="#fff" strokeWidth={2} />}
              {h.supply !== undefined && <circle cx={x(hover)} cy={y(h.supply)} r={4.5} fill={SUPPLY} stroke="#fff" strokeWidth={2} />}
            </g>
          )}
        </svg>
        {hover !== null && h && (
          <div
            className="pointer-events-none absolute top-2 rounded-md border border-gray-200 bg-white/95 px-2.5 py-1.5 text-xs text-gray-700 shadow-sm"
            style={x(hover) > W / 2 ? { right: `${((W - x(hover)) / W) * 100 + 1}%` } : { left: `${(x(hover) / W) * 100 + 1}%` }}
          >
            <p className="font-semibold text-soil">{monthLong(monthKey(hover))}</p>
            {h.actual !== undefined && <p>{actualLabel}: {peso(h.actual)}{per}</p>}
            {h.forecast && <p>Forecast: {peso(h.forecast.value)}{per}<span className="block text-gray-500">likely {peso(h.forecast.lower)}–{peso(h.forecast.upper)}</span></p>}
            {supply && h.supply !== undefined && <p>{supply.label}: {peso(h.supply)}</p>}
          </div>
        )}
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th>Month</th><th>{actualLabel}</th><th>Forecast</th><th>Likely range</th>{supply && <th>{supply.label}</th>}</tr></thead>
        <tbody>
          {[...byMonth.entries()].sort((a, b) => a[0] - b[0]).map(([i, v]) => (
            <tr key={i}><td>{monthLong(monthKey(i))}</td><td>{v.actual !== undefined ? peso(v.actual) : ''}</td><td>{v.forecast ? peso(v.forecast.value) : ''}</td><td>{v.forecast ? `${peso(v.forecast.lower)} to ${peso(v.forecast.upper)}` : ''}</td>{supply && <td>{v.supply !== undefined ? peso(v.supply) : ''}</td>}</tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}

/** Round gridline values (0 and 3–5 steps) up to `max`. */
export function niceTicks(max: number): number[] {
  if (!(max > 0)) return [0]
  const raw = max / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw)!
  const ticks: number[] = []
  for (let v = 0; v <= max; v += step) ticks.push(Math.round(v * 100) / 100)
  return ticks
}
