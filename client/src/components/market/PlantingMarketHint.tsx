'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { TrendingUp } from 'lucide-react'
import SignalBadge from './SignalBadge'
import { Verdict } from './PlantNowList'
import { fmtMonth, otherUnits, type MarketData } from './marketTypes'

/**
 * Shown on the New Planting form once a crop is chosen: what that crop has
 * sold lately against what members already plan to harvest, so the
 * decision to plant gets the market signal at the moment it's made.
 */
export default function PlantingMarketHint({ token, cropTypeId }: { token: string | null; cropTypeId: string }) {
  const [data, setData] = useState<MarketData | null>(null)

  useEffect(() => {
    if (!token) return
    fetch('/api/market', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => !d.error && setData(d))
      .catch(() => {})
  }, [token])

  const row = data?.rows.find((r) => String(r.crop.id) === cropTypeId)
  if (!data || !row) return null
  const w = data.demandWeeks
  const pick = data.plantNow.find((p) => p.cropTypeId === row.crop.id)

  const advice: Record<string, string> = {
    'demand-above-supply': `Customers have been buying more ${row.crop.name} than members plan to harvest. A good crop to plant.`,
    balanced: `Planned harvests roughly match what customers have been buying.`,
    oversupply: `Members already plan more ${row.crop.name} than customers have been buying. Prices may fall if everyone harvests together.`,
    'no-recent-demand': `Little ${row.crop.name} has sold lately, but members still plan harvests.`,
    'other-units': `${row.crop.name} sells by the bundle or piece here, so its sales can't be set against planned kilos. Check how it has been selling below.`,
    'not-enough-data': `Not enough ${row.crop.name} sales yet to judge demand.`,
  }

  return (
    <div className="rounded-lg border border-blue-200 bg-blue-50/60 px-4 py-3 text-sm text-gray-700" aria-live="polite">
      <p className="flex flex-wrap items-center gap-2 font-semibold text-soil">
        <TrendingUp size={15} className="text-blue-700" aria-hidden /> Market for {row.crop.name}
        <SignalBadge signal={row.signal} />
      </p>
      <p className="mt-1">{advice[row.signal]}</p>
      <ul className="mt-1.5 text-xs text-gray-600 space-y-0.5">
        <li>
          Sold in the last {w} weeks: {row.demand.kg > 0 ? `${row.demand.kg} kg` : 'none by the kilo'}
          {Object.keys(row.demand.other).length > 0 && `, ${otherUnits(row.demand.other)}`}
        </li>
        <li>Members plan to harvest in the next {w} weeks: {row.supply.kg > 0 ? `${row.supply.kg} kg` : 'none recorded'}</li>
        {row.pricePerKg !== null && <li>Average selling price here lately: ₱{row.pricePerKg.toFixed(2)} per kg</li>}
        {row.psa.latest.albay ? (
          <li>Albay farmgate price (PSA, {fmtMonth(row.psa.latest.albay.month)}): ₱{row.psa.latest.albay.pricePerKg.toFixed(2)} per kg</li>
        ) : row.psa.latest.bicol && (
          <li>Bicol farmgate price (PSA, {fmtMonth(row.psa.latest.bicol.month)}): ₱{row.psa.latest.bicol.pricePerKg.toFixed(2)} per kg</li>
        )}
        {row.psa.production.albay.at(-1) && (
          <li>Albay harvested {row.psa.production.albay.at(-1)!.tonnes.toLocaleString('en-PH')} t in Q{row.psa.production.albay.at(-1)!.quarter} {row.psa.production.albay.at(-1)!.year} (PSA)</li>
        )}
      </ul>
      {pick ? (
        <div className="mt-2 border-t border-blue-200 pt-2">
          <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-soil">
            If planted today <Verdict score={pick.score} />
          </p>
          <ul className="mt-1 text-xs text-gray-600 space-y-0.5">
            <li>Forecast farmgate price at harvest: ₱{pick.price.value.toFixed(2)} per kg (PSA)</li>
            {pick.reasons.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
      ) : row.forecast?.price && (
        <p className="mt-2 border-t border-blue-200 pt-2 text-xs text-gray-600">
          A PSA price forecast exists for {row.crop.name}, but without a growing time on record its harvest month can&apos;t be judged.
        </p>
      )}
      <Link href="/farmer/market" className="mt-1.5 inline-block text-xs font-medium text-paddy hover:underline">See all crops on the Market page</Link>
    </div>
  )
}
