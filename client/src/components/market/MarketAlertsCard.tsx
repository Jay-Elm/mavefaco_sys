'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, BarChart3, Sprout, TrendingUp } from 'lucide-react'
import { useLiveVersion } from '@/contexts/LiveUpdatesContext'
import type { MarketAlertRow, MarketData } from './marketTypes'
import DemandBar from './DemandBar'
import { barScale } from '@/lib/demandRanking'

/** Crops shown from Demand Prediction. */
const TOP_DEMAND = 5

const SHOWN = 3
const fmtMonthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/**
 * The farmer overview's market card: the top crops to plant now (from PSA
 * price patterns and forecasts), the crops with the highest predicted
 * demand over the next 12 months (Demand Prediction, in full on the Market
 * page) and the alerts (shortages, fast-rising demand). Hidden when there
 * is none of them.
 */
export default function MarketAlertsCard({ token }: { token: string | null }) {
  const live = useLiveVersion()
  const [alerts, setAlerts] = useState<MarketAlertRow[]>([])
  const [plant, setPlant] = useState<MarketData['plantNow']>([])
  const [ranking, setRanking] = useState<MarketData['demandRanking'] | null>(null)

  useEffect(() => {
    if (!token) return
    fetch('/api/market', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.alerts)) setAlerts(d.alerts)
        if (Array.isArray(d.plantNow)) setPlant(d.plantNow.filter((p: MarketData['plantNow'][number]) => p.score >= 0.1).slice(0, SHOWN))
        if (Array.isArray(d.demandRanking?.crops)) setRanking(d.demandRanking)
      })
      .catch(() => {})
  }, [token, live])

  const top = ranking?.crops.slice(0, TOP_DEMAND) ?? []
  if (alerts.length === 0 && plant.length === 0 && top.length === 0) return null
  return (
    <section aria-labelledby="market-alerts-h" className="mb-8 rounded-lg border border-blue-200 bg-blue-50/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <h2 id="market-alerts-h" className="flex items-center gap-2 font-semibold text-soil"><TrendingUp size={16} className="text-blue-700" aria-hidden /> Market</h2>
        <Link href="/farmer/market" className="text-sm font-medium text-paddy hover:underline">Open Market</Link>
      </div>
      {plant.length > 0 && (
        <div className="mb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-paddy-deep mb-1">Good to plant now</h3>
          <ul className="space-y-1.5 text-sm text-gray-700">
            {plant.map((p) => (
              <li key={p.cropTypeId} className="flex items-start gap-2">
                <Sprout size={14} className="shrink-0 mt-0.5 text-paddy" aria-hidden />
                <span>
                  <strong className="font-semibold">{p.crop}</strong>: harvest about {fmtMonthName(p.harvest.month)}, forecast ₱{p.price.value.toFixed(2)}/kg.{' '}
                  <span className="text-gray-600">{p.reasons[1]}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {top.length > 0 && ranking && (
        <div className="mb-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-paddy-deep mb-1">
            Highest demand, {fmtMonthName(ranking.months[0])} to {fmtMonthName(ranking.months[ranking.months.length - 1])}
          </h3>
          <ol className="max-w-xl space-y-1 text-sm text-gray-700">
            {top.map((c, i) => (
              <li key={c.cropTypeId} className="flex items-center gap-2">
                <span className="w-4 shrink-0 text-right text-xs tabular-nums text-gray-500">{i + 1}</span>
                <span className="w-24 shrink-0 truncate font-semibold">{c.name}</span>
                <span className="flex-1 min-w-0" aria-hidden>
                  <DemandBar value={c.total} scale={barScale(top.map((t) => t.total))} dark={i < 3} thin />
                </span>
                <span className="w-20 shrink-0 text-right tabular-nums">{Math.round(c.total).toLocaleString('en-PH')} t</span>
              </li>
            ))}
          </ol>
          <Link href="/farmer/market#demand-prediction" className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-paddy hover:underline">
            <BarChart3 size={12} aria-hidden /> See all {ranking.crops.length} crops and each month in Demand Prediction
          </Link>
        </div>
      )}
      {alerts.length > 0 && <h3 className="text-xs font-semibold uppercase tracking-wide text-paddy-deep mb-1">Alerts</h3>}
      <ul className="space-y-1.5 text-sm text-gray-700">
        {alerts.slice(0, SHOWN).map((a) => (
          <li key={`${a.kind}-${a.cropTypeId}`} className="flex items-start gap-2">
            {a.kind === 'low-supply' ? <AlertTriangle size={14} className="shrink-0 mt-0.5 text-amber-700" aria-hidden /> : <TrendingUp size={14} className="shrink-0 mt-0.5 text-blue-700" aria-hidden />}
            <span><strong className="font-semibold">{a.kind === 'low-supply' ? 'Low supply' : 'Rising demand'}: {a.crop}.</strong> {a.message}</span>
          </li>
        ))}
      </ul>
      {alerts.length > SHOWN && <p className="mt-1.5 text-xs text-gray-500">{alerts.length - SHOWN} more on the Market page.</p>}
    </section>
  )
}
