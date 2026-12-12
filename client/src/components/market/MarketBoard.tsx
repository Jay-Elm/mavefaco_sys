'use client'

import React, { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AlertTriangle, ChevronRight, Info, LineChart, Loader2, Megaphone, RefreshCw, Search, TrendingUp } from 'lucide-react'
import { CROP_CATEGORIES, byCategory } from '@/lib/cropCategories'
import { searchCrops } from '@/lib/cropKeywords'
import { MONTH_NAMES, monthOf, monthsLabel } from '@/lib/plantingMonths'
import { useAuth } from '@/contexts/AuthContext'
import { useLiveVersion } from '@/contexts/LiveUpdatesContext'
import { ANNOUNCEMENT_DRAFT_KEY } from '@/components/AiReportPanel'
import SignalBadge from './SignalBadge'
import PriceTrend from './PriceTrend'
import PlantNowList from './PlantNowList'
import ForecastPanel, { hasForecast } from './ForecastPanel'
import DemandPrediction from './DemandPrediction'
import { fmtDate, fmtMonth, lastMonths, otherUnits, type MarketData, type MarketRow } from './marketTypes'

/**
 * The Market page, for staff and farmers alike: alerts, what to plant now,
 * the PSA-based demand forecast, and each crop's recent demand against
 * planned harvests, with its selling-price trend. Totals only; no farm or
 * customer is named.
 */
export default function MarketBoard({ forStaff }: { forStaff: boolean }) {
  const { token } = useAuth()
  const live = useLiveVersion()
  const router = useRouter()
  const [data, setData] = useState<MarketData | null>(null)
  const [error, setError] = useState('')
  const [open, setOpen] = useState<number | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [syncNote, setSyncNote] = useState('')
  const [reload, setReload] = useState(0)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [showAll, setShowAll] = useState(false)
  const [forecastCrop, setForecastCrop] = useState<number | null>(null)

  function showForecast(cropId: number) {
    setForecastCrop(cropId)
    document.getElementById('forecast-h')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  useEffect(() => {
    if (!token) return
    fetch('/api/market', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => (d.error ? setError(d.error) : setData(d)))
      .catch(() => setError('Could not load market signals'))
  }, [token, live, reload])

  async function syncPsa() {
    setSyncing(true)
    setSyncNote('')
    try {
      const res = await fetch('/api/admin/market/psa', { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
      const d = await res.json().catch(() => null)
      if (!res.ok || !d) {
        setSyncNote(
          d?.error ??
            (res.status === 504
              ? 'The update ran out of time on the server. Try again in a minute.'
              : `Could not update PSA figures (server answered ${res.status}).`),
        )
        return
      }
      const back = d.restored?.length ? ` Put back ${d.restored.length === 1 ? 'a missing crop' : `${d.restored.length} missing crops`}: ${d.restored.join(', ')}.` : ''
      const fc = d.forecasts ? ` Forecasts recomputed: ${d.forecasts.demand ?? 0} crops' monthly demand, ${d.forecasts.price} crops' prices, ${d.forecasts.production} crops' production.` : ''
      setSyncNote((d.errors?.length ? `Updated ${d.prices + d.production} figures; some PSA tables didn't answer (${d.errors[0]}).` : `Updated ${d.prices} prices, ${d.production} production and ${d.consumption ?? 0} consumption figures.`) + fc + back)
      setReload((n) => n + 1)
    } catch {
      setSyncNote('Could not update PSA figures')
    } finally {
      setSyncing(false)
    }
  }

  if (error) return <p className="text-sm text-red-600">{error}</p>
  if (!data)
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        <Loader2 size={28} className="animate-spin" />
      </div>
    )

  // Crops whose best planting months (set on Crop Types) include this month.
  const thisMonth = monthOf(data.today)
  const monthsSet = data.rows.some((r) => (r.crop.plantingMonths?.length ?? 0) > 0)
  const inSeason = byCategory(data.rows.map((r) => r.crop))
    .filter((c) => (c.plantingMonths ?? []).includes(thisMonth))
  const months = lastMonths(data.today)
  const w = data.demandWeeks
  // By default, crops with sales, planned harvests or listings; "Show all"
  // (or a search) brings in every Bicol crop.
  const inCategory = data.rows.filter((r) => category === 'all' || r.crop.category === category)
  const active = inCategory.filter((r) => activity(r) > 0)
  const withRow = inCategory.map((r) => ({ ...r.crop, row: r }))
  let rows: MarketRow[]
  if (query.trim()) rows = searchCrops(query, withRow).map((x) => x.crop.row)
  else if (showAll) rows = byCategory(withRow).map((c) => c.row)
  else rows = [...active].sort((a, b) => activity(b) - activity(a) || a.crop.name.localeCompare(b.crop.name))

  function draftAdvisory() {
    const lines = data!.alerts.map((a) => `• ${a.message}`)
    const plant = data!.plantNow.filter((p) => p.score >= 0.1).slice(0, 3)
      .map((p) => `${p.crop} (harvest about ${fmtDate(p.harvest.from)}–${fmtDate(p.harvest.to)} if planted now; forecast ₱${p.price.value.toFixed(2)}/kg)`)
    const body = [
      `From the marketplace's sales over the last ${w} weeks and members' planned harvests for the next ${w}:`,
      '',
      ...lines,
      ...(plant.length ? ['', `Worth considering for your next planting, from PSA price patterns and forecasts: ${plant.join('; ')}.`] : []),
      '',
      'Sales figures are from our own marketplace; forecasts are estimates from PSA data, not promises of price.',
    ].join('\n')
    try {
      sessionStorage.setItem(ANNOUNCEMENT_DRAFT_KEY, JSON.stringify({ title: 'Market update for members', body, type: 'advisory', audience: 'farmers' }))
    } catch {
      // Storage blocked: the page opens without the draft.
    }
    router.push('/dashboard/announcements')
  }

  return (
    <div className="space-y-6">
      <p className="flex items-start gap-2 text-sm text-gray-600 max-w-3xl">
        <Info size={16} className="shrink-0 mt-0.5 text-gray-500" />
        <span>
          Demand is what customers bought on this marketplace in the last {w} weeks (cancelled orders left out). Planned supply is what
          member farms expect to harvest in the next {w} weeks, from their recorded plantings. &quot;What to plant now&quot; and the demand
          forecast add PSA&apos;s public figures: five years of farmgate prices, production and consumption.
          {forStaff && data.unlinkedListings > 0 && (
            <> {data.unlinkedListings} live listing{data.unlinkedListings === 1 ? ' isn’t' : 's aren’t'} tied to a crop yet, so {data.unlinkedListings === 1 ? 'its' : 'their'} sales aren&apos;t counted.</>
          )}
        </span>
      </p>

      {/* Where the outside figures come from */}
      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
        <span>
          Albay and Bicol prices are PSA farmgate prices (what farmers are paid), from the {data.psa.source}
          {data.psa.latestMonth ? `, latest ${fmtMonth(data.psa.latestMonth)}` : ''}. The table shows Albay; where PSA has no Albay price, the Bicol price. Blank: PSA does not survey that crop&apos;s price. PSA publishes about two months behind.
          {!data.psa.updatedAt && ' No PSA figures have been fetched yet.'}
        </span>
        {forStaff && (
          <button onClick={syncPsa} disabled={syncing} className="inline-flex items-center gap-1 font-medium text-paddy hover:underline disabled:opacity-50">
            <RefreshCw size={12} className={syncing ? 'animate-spin' : ''} /> {syncing ? 'Updating…' : 'Update PSA figures now'}
          </button>
        )}
        {syncNote && <span role="status" className="text-gray-700">{syncNote}</span>}
      </p>

      {/* Alerts */}
      <section aria-labelledby="alerts-h">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h2 id="alerts-h" className="text-lg font-semibold text-soil">Market alerts</h2>
          {forStaff && (data.alerts.length > 0 || data.plantNow.some((p) => p.score >= 0.1)) && (
            <button onClick={draftAdvisory} className="inline-flex items-center gap-1.5 text-sm font-medium text-paddy hover:underline">
              <Megaphone size={14} /> Draft an advisory for farmers
            </button>
          )}
        </div>
        {data.alerts.length === 0 ? (
          <p className="text-sm text-gray-500">No alerts: no crop is selling well ahead of planned harvests, and no crop&apos;s demand is climbing fast.</p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {data.alerts.map((a) => (
              <li key={`${a.kind}-${a.cropTypeId}`} className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${a.kind === 'low-supply' ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-blue-200 bg-blue-50 text-blue-900'}`}>
                {a.kind === 'low-supply' ? <AlertTriangle size={15} className="shrink-0 mt-0.5" /> : <TrendingUp size={15} className="shrink-0 mt-0.5" />}
                <span><strong className="font-semibold">{a.kind === 'low-supply' ? 'Low supply' : 'Rising demand'}: {a.crop}.</strong> {a.message}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* What to plant now */}
      <section aria-labelledby="plant-h">
        <h2 id="plant-h" className="text-lg font-semibold text-soil mb-1">{forStaff ? 'What to recommend planting now' : 'What to plant now'}</h2>
        <PlantNowList data={data} forStaff={forStaff} onShowForecast={showForecast} />
      </section>

      {/* Every crop ranked by its demand forecast */}
      <section id="demand-prediction" aria-labelledby="ranking-h" className="scroll-mt-4">
        <h2 id="ranking-h" className="text-lg font-semibold text-soil mb-1">Demand Prediction</h2>
        <p className="text-xs text-gray-500 mb-2 max-w-3xl">
          Every crop ranked by its predicted demand in Albay. Tap a month to rank that month alone, or a crop to see its forecast below.
          Crops forecast from Bicol or national figures are put on Albay&apos;s population so all can be compared. Estimated, not measured.
        </p>
        <DemandPrediction ranking={data.demandRanking} onShowForecast={showForecast} />
      </section>

      {/* Demand forecast */}
      <section aria-labelledby="forecast-h" className="scroll-mt-4">
        <h2 id="forecast-h" className="text-lg font-semibold text-soil mb-1">Demand forecast</h2>
        <p className="text-xs text-gray-500 mb-2 max-w-3xl">
          Estimated demand per month, for the last 5 years and the next 12 months, against what the area grows. No agency publishes
          crop demand by month, so it is estimated from PSA&apos;s food consumption per person, the population and when the country
          harvests the crop. The PSA farmgate price is under Price. Forecasts are recomputed after every PSA update.
        </p>
        <ForecastPanel data={data} token={token} cropId={forecastCrop} onCropChange={setForecastCrop} />
      </section>

      {/* Good to plant this month, by the crops' planting calendars */}
      <section aria-labelledby="season-h">
        <h2 id="season-h" className="text-lg font-semibold text-soil mb-1">Good to plant in {new Date(Date.UTC(2000, thisMonth - 1, 1)).toLocaleDateString('en-PH', { month: 'long', timeZone: 'UTC' })}</h2>
        <p className="text-xs text-gray-500 mb-2">Crops whose best planting months include {MONTH_NAMES[thisMonth - 1]}, from the planting months on Crop Types.</p>
        {inSeason.length === 0 ? (
          <p className="text-sm text-gray-500">
            {monthsSet
              ? 'No crop has this month among its best planting months.'
              : forStaff ? 'No best planting months are set yet. Set them for each crop on Crop Types.' : 'No best planting months are set yet.'}
          </p>
        ) : (
          <ul className="flex flex-wrap gap-2">
            {inSeason.map((c) => (
              <li key={c.id} className="rounded-full border border-paddy/20 bg-white px-3 py-1 text-sm shadow-sm">
                <span className="font-medium text-soil">{c.name}</span>{' '}
                <span className="text-xs text-gray-500">({monthsLabel(c.plantingMonths)})</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Every crop */}
      <section aria-labelledby="crops-h">
        <h2 id="crops-h" className="text-lg font-semibold text-soil mb-2">Demand and planned supply by crop</h2>
        <div className="flex flex-wrap items-center gap-3 mb-3">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" aria-hidden />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search any crop, e.g. talong" aria-label="Search crops"
              className="w-full pl-8 pr-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-paddy" />
          </div>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category" className="px-3 py-2 border border-gray-300 rounded-lg text-sm">
            <option value="all">All categories</option>
            {CROP_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <label className="inline-flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} className="accent-paddy" />
            Show all {inCategory.length} Bicol crops
          </label>
          <span className="text-xs text-gray-500">{rows.length} shown{!showAll && !query.trim() ? ' (with sales, planned harvests or listings)' : ''}</span>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="px-4 py-3 text-left font-medium text-gray-500">Crop</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-500">Sold, last {w} wks</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-500">Planned harvest, next {w} wks</th>
                  <th className="px-4 py-3 text-left font-medium text-gray-500">Signal</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-500">Avg price here</th>
                  <th className="px-4 py-3 text-right font-medium text-gray-500">Farmgate price (PSA)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {rows.map((r) => {
                  const isOpen = open === r.crop.id
                  return (
                    <React.Fragment key={r.crop.id}>
                      <tr
                        className={`cursor-pointer ${isOpen ? 'bg-shoot/40' : 'hover:bg-gray-50'}`}
                        onClick={() => setOpen(isOpen ? null : r.crop.id)}
                        aria-expanded={isOpen}
                      >
                        <td className="px-4 py-3 font-medium text-soil">
                          <span className="inline-flex items-center gap-1">
                            <ChevronRight size={14} aria-hidden className={`transition-transform ${isOpen ? 'rotate-90 text-paddy' : 'text-gray-400'}`} />
                            {r.crop.name}
                            {r.risingDemand && <TrendingUp size={13} className="text-blue-700" aria-label="demand rising" />}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                          {r.demand.kg > 0 ? `${r.demand.kg} kg` : r.demand.orders === 0 ? '—' : ''}
                          {Object.keys(r.demand.other).length > 0 && <span className="block text-xs text-gray-500">{otherUnits(r.demand.other)}</span>}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                          {r.supply.kg > 0 ? `${r.supply.kg} kg` : '—'}
                          {r.supply.farms > 0 && <span className="block text-xs text-gray-500">{r.supply.farms} farm{r.supply.farms === 1 ? '' : 's'}</span>}
                        </td>
                        <td className="px-4 py-3"><SignalBadge signal={r.signal} /></td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-700">{r.pricePerKg !== null ? `₱${r.pricePerKg.toFixed(2)}/kg` : '—'}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-700">
                          {(() => {
                            // Albay first; PSA prices some crops only for the whole Bicol region.
                            const area = r.psa.latest.albay ? 'Albay' : r.psa.latest.bicol ? 'Bicol' : null
                            const p = r.psa.latest.albay ?? r.psa.latest.bicol
                            return p ? (
                              <>₱{p.pricePerKg.toFixed(2)}/kg<span className="block text-xs text-gray-500">{area}, {fmtMonth(p.month)}</span></>
                            ) : '—'
                          })()}
                        </td>
                      </tr>
                      {isOpen && <Detail row={r} months={months} w={w} onShowForecast={hasForecast(r) ? () => showForecast(r.crop.id) : undefined} />}
                    </React.Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
        <p className="mt-2 text-xs text-gray-500">
          The signal compares kilos only: crops sold by the bundle or piece show their sales but no supply comparison. &quot;Demand above
          supply&quot; means members plan less than 75% of recent sales; &quot;possible oversupply&quot;, more than 150%.
        </p>
      </section>
    </div>
  )
}

const activity = (r: MarketRow) => (r.demand.orders > 0 ? 4 : 0) + (r.supply.kg > 0 || r.supply.farms > 0 ? 2 : 0) + (r.listings > 0 ? 1 : 0)

function Detail({ row: r, months, w, onShowForecast }: { row: MarketRow; months: string[]; w: number; onShowForecast?: () => void }) {
  return (
    <tr className="bg-shoot/40">
      <td colSpan={6} className="px-3 sm:px-6 pb-4 pt-1">
        {/* On a phone the table scrolls sideways; keep the detail in view. */}
        <div className="sticky left-3 max-w-[calc(100vw-4.5rem)] md:max-w-none grid gap-4 md:grid-cols-[3fr_2fr] rounded-lg bg-white/80 border border-paddy/15 p-4">
          <PriceTrend
            months={months}
            title={`${r.crop.name}: price per kg, last 12 months`}
            series={[
              { key: 'marketplace', label: 'This marketplace', short: 'Here', points: r.prices },
              { key: 'albay', label: 'Albay farmgate (PSA)', short: 'Albay', points: r.psa.prices.albay },
              { key: 'bicol', label: 'Bicol farmgate (PSA)', short: 'Bicol', points: r.psa.prices.bicol },
            ]}
          />
          <dl className="text-sm text-gray-700 space-y-2">
            <div>
              <dt className="text-xs font-semibold text-paddy-deep">Orders in the last {w} weeks</dt>
              <dd>{r.demand.orders}</dd>
            </div>
            <div>
              <dt className="text-xs font-semibold text-paddy-deep">If planted today</dt>
              <dd>{r.plantTodayHarvest ? `Ready about ${fmtDate(r.plantTodayHarvest.from)}–${fmtDate(r.plantTodayHarvest.to)}` : 'No typical growing time on record'}</dd>
            </div>
            {(r.psa.production.albay.length > 0 || r.psa.production.bicol.length > 0) && (
              <div>
                <dt className="text-xs font-semibold text-paddy-deep">Harvested, metric tons (PSA)</dt>
                <dd className="text-xs text-gray-600">
                  {(['albay', 'bicol'] as const).map((a) => {
                    const q = r.psa.production[a].at(-1)
                    return q ? (
                      <span key={a} className="block">
                        {a === 'albay' ? 'Albay' : 'Bicol region'}: {q.tonnes.toLocaleString('en-PH')} t in Q{q.quarter} {q.year}
                        {r.psa.production[a].length > 1 && `; before that ${r.psa.production[a].slice(0, -1).map((p) => `Q${p.quarter} ${p.year}: ${p.tonnes.toLocaleString('en-PH')} t`).join(', ')}`}
                      </span>
                    ) : null
                  })}
                </dd>
              </div>
            )}
            {onShowForecast && (
              <button onClick={onShowForecast} className="inline-flex items-center gap-1 text-xs font-medium text-paddy hover:underline">
                <LineChart size={13} aria-hidden /> See its demand forecast
              </button>
            )}
            {r.crop.source && (
              <div>
                <dt className="text-xs font-semibold text-paddy-deep">Growing time source</dt>
                <dd className="text-xs text-gray-600">{r.crop.source}</dd>
              </div>
            )}
          </dl>
        </div>
      </td>
    </tr>
  )
}
