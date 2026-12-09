'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { AlertTriangle, Sprout, TrendingUp } from 'lucide-react'
import { useLiveVersion } from '@/contexts/LiveUpdatesContext'
import type { MarketAlertRow, MarketData } from './marketTypes'

const SHOWN = 3
const fmtMonthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/**
 * The farmer overview's market card: the top crops to plant now (from PSA
 * price patterns and forecasts) and the alerts (shortages, fast-rising
 * demand). Hidden when there is neither.
 */
export default function MarketAlertsCard({ token }: { token: string | null }) {
  const live = useLiveVersion()
  const [alerts, setAlerts] = useState<MarketAlertRow[]>([])
  const [plant, setPlant] = useState<MarketData['plantNow']>([])

  useEffect(() => {
    if (!token) return
    fetch('/api/market', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.alerts)) setAlerts(d.alerts)
        if (Array.isArray(d.plantNow)) setPlant(d.plantNow.filter((p: MarketData['plantNow'][number]) => p.score >= 0.1).slice(0, SHOWN))
      })
      .catch(() => {})
  }, [token, live])

  if (alerts.length === 0 && plant.length === 0) return null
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
