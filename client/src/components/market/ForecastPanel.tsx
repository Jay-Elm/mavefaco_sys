'use client'

import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import ForecastChart from './ForecastChart'
import DemandSupplyChart, { type YearPair } from './DemandSupplyChart'
import type { MarketData, MarketRow } from './marketTypes'

/**
 * The Market page's "Demand forecast" (Plan A for SOP 4): for the chosen
 * crop, five years of PSA farmgate prices and the forecast 12 months past
 * the current month, or its estimated yearly demand against production;
 * with the forecast's tested accuracy and where every figure comes from.
 */

type SyncArea = 'albay' | 'bicol' | 'philippines'
interface History {
  price: { area: SyncArea; points: { month: string; value: number }[] }
  production: { area: SyncArea; points: { year: number; quarter: number; tonnes: number }[] }
}

export const AREA_LABEL: Record<SyncArea, string> = { albay: 'Albay', bicol: 'Bicol region', philippines: 'Philippines' }
const METHOD: Record<string, string> = { 'holt-winters': 'Holt-Winters seasonal smoothing', 'seasonal-naive': 'same month last year' }
const ym = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`
const monthLong = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const peso = (n: number) => `₱${n.toFixed(2)}`

/** Crops the panel can show: any with a price forecast or a demand estimate. */
export const hasForecast = (r: MarketRow) => !!(r.forecast?.price || r.forecast?.demand)

export default function ForecastPanel({ data, token, cropId, onCropChange }: { data: MarketData; token: string | null; cropId: number | null; onCropChange: (id: number) => void }) {
  const options = useMemo(() => data.rows.filter(hasForecast).sort((a, b) => a.crop.name.localeCompare(b.crop.name)), [data.rows])
  // Until a crop is picked: the top crop to plant now, else the first.
  const row = options.find((r) => r.crop.id === (cropId ?? data.plantNow[0]?.cropTypeId)) ?? options[0]
  const [view, setView] = useState<'price' | 'demand'>('price')
  const [history, setHistory] = useState<{ id: number; body: History } | null>(null)
  const [failed, setFailed] = useState<number | null>(null)

  const rowId = row?.crop.id
  useEffect(() => {
    if (!token || rowId === undefined) return
    const id = rowId
    let gone = false
    fetch(`/api/market/history?cropTypeId=${id}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((body) => !gone && setHistory({ id, body }))
      .catch(() => !gone && setFailed(id))
    return () => { gone = true }
  }, [token, rowId])

  if (!row)
    return <p className="text-sm text-gray-500">No forecasts yet. They are computed after each PSA update{data.psa.updatedAt ? '' : ' (none has run yet)'}.</p>

  const f = row.forecast!
  const shown = f.price ? (f.demand ? view : 'price') : 'demand'
  const h = history?.id === row.crop.id ? history.body : null
  const thisMonth = data.today.slice(0, 7)

  return (
    <div className="rounded-lg border border-gray-200 bg-white p-4 shadow-sm space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-gray-700">
          <span className="sr-only">Crop</span>
          <select value={row.crop.id} onChange={(e) => onCropChange(Number(e.target.value))} className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium text-soil">
            {options.map((r) => <option key={r.crop.id} value={r.crop.id}>{r.crop.name}</option>)}
          </select>
        </label>
        {f.price && f.demand && (
          <div role="tablist" aria-label="What to show" className="inline-flex rounded-lg border border-gray-300 p-0.5 text-sm">
            {(['price', 'demand'] as const).map((v) => (
              <button key={v} role="tab" aria-selected={shown === v} onClick={() => setView(v)}
                className={`rounded-md px-3 py-1.5 font-medium ${shown === v ? 'bg-paddy text-white' : 'text-gray-700 hover:bg-gray-50'}`}>
                {v === 'price' ? 'Price' : 'Demand vs supply'}
              </button>
            ))}
          </div>
        )}
        <span className="text-xs text-gray-500">{options.length} crops have forecasts</span>
      </div>

      {!h && failed !== row.crop.id && (
        <div className="flex h-56 items-center justify-center text-gray-400"><Loader2 size={24} className="animate-spin" /></div>
      )}
      {failed === row.crop.id && !h && <p className="text-sm text-red-600">Could not load this crop&apos;s PSA history.</p>}

      {h && shown === 'price' && f.price && (
        <>
          <ForecastChart
            title={`${row.crop.name}: farmgate price per kg, ${AREA_LABEL[f.price.area]}, last 5 years and forecast to ${monthLong(ym(f.price.points.at(-1)!.year, f.price.points.at(-1)!.period))}`}
            actual={h.price.points}
            forecast={f.price.points.map((p) => ({ month: ym(p.year, p.period), value: p.value, lower: p.lower, upper: p.upper }))}
            now={thisMonth}
          />
          <p className="text-xs text-gray-600">
            <strong className="font-semibold text-gray-700">How sure:</strong> forecast with {METHOD[f.price.method] ?? f.price.method}. Tested by hiding the last 12 PSA months and forecasting them, it was off by {Math.round(f.price.mape)}% on average
            {f.price.method === 'holt-winters'
              ? ` (same month last year: ${Math.round(f.price.mapeNaive)}%).`
              : ` (Holt-Winters: ${Math.round(f.price.mapeHoltWinters)}%), so the simpler method is used.`}
            {' '}Built from {f.price.observations} months of {AREA_LABEL[f.price.area]} figures up to {monthLong(f.price.lastMonth)}
            {f.price.area !== 'albay' && ' (PSA has too few recent Albay figures for this crop)'}.
          </p>
          <details className="text-sm">
            <summary className="cursor-pointer text-sm font-medium text-paddy">Month by month</summary>
            <div className="mt-2 overflow-x-auto">
              <table className="min-w-[420px] text-sm">
                <thead><tr className="text-left text-xs text-gray-500"><th className="py-1 pr-4 font-medium">Month</th><th className="py-1 pr-4 text-right font-medium">Forecast per kg</th><th className="py-1 pr-4 text-right font-medium">Likely range</th><th className="py-1 text-right font-medium">Usually (5 years)</th></tr></thead>
                <tbody className="divide-y divide-gray-100">
                  {f.price.points.map((p) => {
                    const m = ym(p.year, p.period)
                    const usual = f.seasonal?.[p.period - 1] ?? null
                    return (
                      <tr key={m} className={m <= thisMonth ? 'text-gray-500' : 'text-gray-700'}>
                        <td className="py-1 pr-4">{monthLong(m)}{m <= thisMonth && <span className="block text-xs">PSA figure not out yet</span>}</td>
                        <td className="py-1 pr-4 text-right tabular-nums">{peso(p.value)}</td>
                        <td className="py-1 pr-4 text-right tabular-nums">{peso(p.lower)}–{peso(p.upper)}</td>
                        <td className="py-1 text-right tabular-nums">{usual === null ? '—' : `${usual > 100 ? '+' : usual < 100 ? '−' : ''}${Math.abs(Math.round(usual - 100))}% vs year`}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}

      {h && shown === 'demand' && f.demand && (
        <>
          <DemandSupplyChart title={`${row.crop.name}: estimated demand and production per year, ${AREA_LABEL[f.demand.area]}`} years={yearPairs(row, h)} />
          {f.gap && (
            <p className="text-sm text-gray-700">
              Next 12 months: {AREA_LABEL[f.gap.area]} is expected to grow about {f.gap.supplyTonnes.toLocaleString('en-PH')} t against an estimated demand of {f.gap.demandTonnes.toLocaleString('en-PH')} t
              {f.gap.share > 0.05 ? `, about ${Math.round(f.gap.share * 100)}% short.` : f.gap.share < -0.05 ? '; it grows more than it eats.' : ', about even.'}
            </p>
          )}
          <p className="text-xs text-gray-600">
            <strong className="font-semibold text-gray-700">How it is estimated:</strong> demand is PSA&apos;s yearly food consumption per person (Supply Utilization Accounts, national) times the {AREA_LABEL[f.demand.area]} population ({data.forecastSource.population}). PSA publishes it yearly up to {lastPublished(row) ?? 'its latest year'}; later years follow the last 5 years&apos; trend and are marked est. Production is PSA&apos;s quarterly volume; years with forecast quarters are marked est.
            {f.production && ` Production forecast tested on the last 4 quarters: off by ${Math.round(f.production.mape)}% on average.`}
          </p>
        </>
      )}

      <p className="text-xs text-gray-500">
        Source: {data.forecastSource.prices}. These are estimates to help plan, not promises of price or demand.
      </p>
    </div>
  )
}

/** The last year PSA published consumption for (the first projected one, less one). */
function lastPublished(row: MarketRow): number | null {
  const years = row.forecast?.demand?.years ?? []
  const pub = years.filter((y) => !y.projected)
  return pub.length ? pub.at(-1)!.year : null
}

/** Years of demand next to production: actual quarters, completed with forecast quarters. */
export function yearPairs(row: MarketRow, h: History): YearPair[] {
  const f = row.forecast!
  const quarters = new Map<number, { tonnes: number; forecast: boolean }>()
  for (const q of h.production.points) quarters.set(q.year * 4 + q.quarter - 1, { tonnes: q.tonnes, forecast: false })
  if (f.production && f.production.area === h.production.area)
    for (const q of f.production.points) if (!quarters.has(q.year * 4 + q.quarter - 1)) quarters.set(q.year * 4 + q.quarter - 1, { tonnes: q.value, forecast: true })
  return (f.demand?.years ?? []).map((d) => {
    const qs = [0, 1, 2, 3].map((k) => quarters.get(d.year * 4 + k))
    const full = qs.every(Boolean)
    return {
      year: d.year,
      demand: d.tonnes,
      demandProjected: d.projected,
      production: full ? Math.round(qs.reduce((s, q) => s + q!.tonnes, 0)) : null,
      productionForecast: full && qs.some((q) => q!.forecast),
    }
  })
}
