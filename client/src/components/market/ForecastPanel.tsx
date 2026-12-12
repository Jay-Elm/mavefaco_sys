'use client'

import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
import ForecastChart from './ForecastChart'
import type { MarketData, MarketRow } from './marketTypes'
import { MILLED_RICE_PER_PALAY, PALAY_EQUIVALENT_SERIES } from '@/lib/palayEquivalent'

/**
 * The Market page's "Demand forecast" (Plan A for SOP 4): for the chosen
 * crop, its estimated monthly demand over the last five years and the
 * forecast 12 months past the current month, against the area's production;
 * or its PSA farmgate price the same way. With each forecast's tested
 * accuracy and where every figure comes from.
 */

type SyncArea = 'albay' | 'bicol' | 'philippines'
interface History {
  price: { area: SyncArea; points: { month: string; value: number }[] }
  production: { area: SyncArea; points: { year: number; quarter: number; tonnes: number }[] }
  demand: { area: SyncArea; points: { month: string; value: number; estimate: boolean }[] }
  supply: { area: SyncArea; points: { month: string; value: number }[] }
}

export const AREA_LABEL: Record<SyncArea, string> = { albay: 'Albay', bicol: 'Bicol region', philippines: 'Philippines' }
const METHOD: Record<string, string> = { 'holt-winters': 'Holt-Winters seasonal smoothing', 'seasonal-naive': 'same month last year' }
const ym = (year: number, month: number) => `${year}-${String(month).padStart(2, '0')}`
const monthLong = (m: string) =>
  new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })
const peso = (n: number) => `₱${n.toFixed(2)}`
const tonnes = (n: number) => `${Math.round(n).toLocaleString('en-PH')} t`
const monthShort = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'short', timeZone: 'UTC' })

/** Crops the panel can show: any with a demand or price forecast. */
export const hasForecast = (r: MarketRow) => !!(r.forecast?.demandMonthly || r.forecast?.price)

export default function ForecastPanel({ data, token, cropId, onCropChange }: { data: MarketData; token: string | null; cropId: number | null; onCropChange: (id: number) => void }) {
  const options = useMemo(() => data.rows.filter(hasForecast).sort((a, b) => a.crop.name.localeCompare(b.crop.name)), [data.rows])
  // Until a crop is picked: the top crop to plant now, else the first.
  const row = options.find((r) => r.crop.id === (cropId ?? data.plantNow[0]?.cropTypeId)) ?? options[0]
  const [view, setView] = useState<'price' | 'demand'>('demand')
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
  const shown = f.demandMonthly ? (f.price ? view : 'demand') : 'price'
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
        {f.price && f.demandMonthly && (
          <div role="tablist" aria-label="What to show" className="inline-flex rounded-lg border border-gray-300 p-0.5 text-sm">
            {(['demand', 'price'] as const).map((v) => (
              <button key={v} role="tab" aria-selected={shown === v} onClick={() => setView(v)}
                className={`rounded-md px-3 py-1.5 font-medium ${shown === v ? 'bg-paddy text-white' : 'text-gray-700 hover:bg-gray-50'}`}>
                {v === 'price' ? 'Price' : 'Monthly demand'}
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

      {h && shown === 'demand' && f.demandMonthly && (
        <DemandView row={row} h={h} today={data.today} population={data.forecastSource.population} />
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

/** Estimated monthly demand against the area's production: graph, the coming months, how sure, how it is made. */
function DemandView({ row, h, today, population }: { row: MarketRow; h: History; today: string; population: string }) {
  const f = row.forecast!
  const d = f.demandMonthly!
  const area = AREA_LABEL[d.area]
  const thisMonth = today.slice(0, 7)
  const lastSupply = h.supply.points.at(-1)?.month ?? ''
  const supplyForecast = (f.supplyMonthly ?? []).filter((p) => p.month > lastSupply)
  const gaps = new Map((f.gaps ?? []).map((g) => [g.month, g]))
  const coming = d.points.map((p) => ({ ...p, month: ym(p.year, p.period) })).filter((p) => p.month > thisMonth).slice(0, 12)
  // Short months, with the year on the first and wherever it changes.
  const short = coming.filter((p) => (gaps.get(p.month)?.share ?? 0) > 0.05)
    .map((p, k, all) => (k === 0 || all[k - 1].year !== p.year ? `${monthShort(p.month)} ${p.year}` : monthShort(p.month)))
  const yearNow = (f.demand?.years ?? []).find((y) => y.year === Number(thisMonth.slice(0, 4)))
  const lastF = d.points.at(-1)!

  return (
    <>
      <ForecastChart
        title={`${row.crop.name}: estimated demand per month, ${area}, last 5 years and forecast to ${monthLong(ym(lastF.year, lastF.period))}`}
        unit="tonnes"
        actualLabel="Estimated demand"
        actual={h.demand.points}
        forecast={d.points.map((p) => ({ month: ym(p.year, p.period), value: p.value, lower: p.lower, upper: p.upper }))}
        supply={h.supply.area === d.area ? { label: `${area} production (PSA)`, actual: h.supply.points, forecast: supplyForecast } : undefined}
        now={thisMonth}
      />
      {f.gaps && f.gaps.length > 0 && (
        <p className="text-sm text-gray-700">
          {short.length > 0
            ? <>Next 12 months: {area} is expected to grow less than it eats in <strong className="font-semibold">{short.join(', ')}</strong>. Crops harvested then are the most needed.</>
            : <>Next 12 months: {area} is expected to grow at least what it eats every month.</>}
        </p>
      )}
      <p className="text-xs text-gray-600">
        <strong className="font-semibold text-gray-700">How sure:</strong> forecast with {METHOD[d.method] ?? d.method}. Tested by hiding the last 12 months of the estimate and forecasting them, it was off by {Math.round(d.mape)}% on average
        {d.method === 'holt-winters'
          ? ` (same month last year: ${Math.round(d.mapeNaive)}%).`
          : ` (Holt-Winters: ${Math.round(d.mapeHoltWinters)}%), so the simpler method is used.`}
        {' '}Built from {d.observations} months up to {monthLong(d.lastMonth)}. This checks the forecast against the estimate; no one records the area&apos;s actual demand to check it against.
      </p>
      <details className="text-sm">
        <summary className="cursor-pointer text-sm font-medium text-paddy">Month by month</summary>
        <div className="mt-2 overflow-x-auto">
          <table className="min-w-[520px] text-sm">
            <thead><tr className="text-left text-xs text-gray-500"><th className="py-1 pr-4 font-medium">Month</th><th className="py-1 pr-4 text-right font-medium">Estimated demand</th><th className="py-1 pr-4 text-right font-medium">Likely range</th><th className="py-1 pr-4 text-right font-medium">Expected production</th><th className="py-1 text-right font-medium">Short or extra</th></tr></thead>
            <tbody className="divide-y divide-gray-100">
              {d.points.map((p) => {
                const m = ym(p.year, p.period)
                const g = gaps.get(m)
                return (
                  <tr key={m} className={m < thisMonth ? 'text-gray-500' : 'text-gray-700'}>
                    <td className="py-1 pr-4">{monthLong(m)}{m < thisMonth && <span className="block text-xs">PSA figures not out yet</span>}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{tonnes(p.value)}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{tonnes(p.lower)}–{tonnes(p.upper)}</td>
                    <td className="py-1 pr-4 text-right tabular-nums">{g ? tonnes(g.supplyTonnes) : '—'}</td>
                    <td className="py-1 text-right tabular-nums">{g ? (g.share > 0.05 ? `${Math.round(g.share * 100)}% short` : g.share < -0.05 ? 'extra' : 'about even') : '—'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </details>
      <p className="text-xs text-gray-600">
        <strong className="font-semibold text-gray-700">How it is estimated:</strong> no agency publishes crop demand by month, so it is estimated. A year&apos;s demand is PSA&apos;s food consumption per person (Supply Utilization Accounts, national, published yearly up to {lastPublished(row) ?? 'its latest year'}; later years follow the last 5 years&apos; trend) times the {area} population ({population})
        {yearNow && `, for ${yearNow.year} about ${yearNow.perCapitaKg} kg × ${yearNow.population.toLocaleString('en-PH')} people = ${yearNow.tonnes.toLocaleString('en-PH')} t`}.
        {row.crop.psaConsumption && PALAY_EQUIVALENT_SERIES.has(row.crop.psaConsumption) &&
          ` PSA counts the rice eaten as milled rice; it is shown here as palay (milled rice ÷ ${MILLED_RICE_PER_PALAY}, the share PSA's own rice and palay figures give), so it compares with palay harvests.`}
        {' '}It is spread over the months the way the country harvests the crop (PSA quarterly production, Philippines), since vegetables are eaten soon after harvest. Production is PSA&apos;s quarterly volume for {area}, spread over its months the same way; after the latest PSA quarter it is forecast too
        {f.production && ` (tested on the last 4 quarters: off by ${Math.round(f.production.mape)}% on average)`}.
      </p>
    </>
  )
}
