'use client'

import { useState } from 'react'
import { AlertTriangle, LineChart, MinusCircle, Sprout } from 'lucide-react'
import type { MarketData } from './marketTypes'
import type { PlantNowPick } from '@/lib/plantNow'

/**
 * "What to plant now": crops ranked by how the market should look when a
 * planting made today is ready, each with its harvest window, forecast price
 * and plain reasons. Used on the Market page (full) and the farmer overview
 * (compact, top 3).
 */

const SHOWN = 6
const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const short = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/** Good (score 0.1 or more), fair, or better to wait (below -0.1); always an icon and words, never colour alone. */
export function verdict(score: number) {
  if (score >= 0.1) return { label: 'Good time to plant', icon: Sprout, cls: 'border-paddy/30 bg-shoot text-paddy-deep' }
  if (score <= -0.1) return { label: 'Better to wait', icon: AlertTriangle, cls: 'border-amber-200 bg-amber-50 text-amber-900' }
  return { label: 'Fair', icon: MinusCircle, cls: 'border-gray-200 bg-gray-50 text-gray-700' }
}

export function Verdict({ score }: { score: number }) {
  const v = verdict(score)
  const Icon = v.icon
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${v.cls}`}>
      <Icon size={12} aria-hidden /> {v.label}
    </span>
  )
}

export default function PlantNowList({ data, forStaff, onShowForecast }: { data: MarketData; forStaff: boolean; onShowForecast: (cropId: number) => void }) {
  const [all, setAll] = useState(false)
  const picks = data.plantNow
  const withTime = data.rows.filter((r) => r.crop.daysToHarvestMin !== null).length
  const shown = all ? picks : picks.slice(0, SHOWN)

  return (
    <div>
      <p className="text-xs text-gray-500 mb-2 max-w-3xl">
        Ranked by what the market should look like at harvest if planted today: the crop&apos;s usual price that month over the last 5 years
        (PSA), whether the area grows less than it eats that month (estimated monthly demand), this marketplace&apos;s own sales, and members&apos; plantings already due then.
        Only crops with a growing time can be ranked ({picks.length} of the {withTime} that have one{forStaff ? '; add more on Crop Types' : ''}).
      </p>
      {picks.length === 0 ? (
        <p className="text-sm text-gray-500">No crop can be ranked yet: rankings need a growing time and a PSA price forecast.</p>
      ) : (
        <>
          <ol className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {shown.map((p, i) => <PickCard key={p.cropTypeId} pick={p} rank={i + 1} onShowForecast={onShowForecast} />)}
          </ol>
          {picks.length > SHOWN && (
            <button onClick={() => setAll(!all)} className="mt-2 text-sm font-medium text-paddy hover:underline">
              {all ? 'Show the top 6' : `Show all ${picks.length} ranked crops`}
            </button>
          )}
        </>
      )}
    </div>
  )
}

function PickCard({ pick: p, rank, onShowForecast }: { pick: PlantNowPick; rank: number; onShowForecast: (cropId: number) => void }) {
  return (
    <li className="flex flex-col rounded-lg border border-paddy/20 bg-white px-4 py-3 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 font-semibold text-soil">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-shoot text-[11px] text-paddy-deep">{rank}</span>
          {p.crop}
        </p>
        <Verdict score={p.score} />
      </div>
      <p className="mt-1 text-sm text-gray-700">
        Harvest about <strong className="font-semibold">{short(p.harvest.from)}–{fmtDay(p.harvest.to)}</strong>
      </p>
      <p className="text-sm text-gray-700">
        Forecast price at harvest <strong className="font-semibold">₱{p.price.value.toFixed(2)}/kg</strong>
      </p>
      <ul className="mt-1.5 list-disc pl-4 text-xs text-gray-600 space-y-0.5">
        {p.reasons.slice(1).map((r) => <li key={r}>{r}</li>)}
      </ul>
      <button onClick={() => onShowForecast(p.cropTypeId)} className="mt-auto pt-2 inline-flex items-center gap-1 self-start text-xs font-medium text-paddy hover:underline">
        <LineChart size={13} aria-hidden /> See its forecast
      </button>
    </li>
  )
}
