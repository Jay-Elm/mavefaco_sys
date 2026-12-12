'use client'

import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { barScale, type DemandRanking } from '@/lib/demandRanking'
import DemandBar from './DemandBar'

/** Crops shown before "Show all". */
const SHOWN = 15
/** The top crops get the darker bar. */
const LEADERS = 3

const tonnes = (n: number) => `${Math.round(n).toLocaleString('en-PH')} t`
const monthShort = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'short', timeZone: 'UTC' })
const monthLong = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/**
 * Demand Prediction: every crop ranked by its forecast demand in Albay, for
 * the next 12 months together or for one month. In a month's view, the
 * arrow is the crop's move from its 12-month rank.
 */
export default function DemandPrediction({ ranking, onShowForecast }: { ranking: DemandRanking; onShowForecast?: (cropId: number) => void }) {
  const [month, setMonth] = useState<number | null>(null)
  const [showAll, setShowAll] = useState(false)
  const { months, crops } = ranking

  if (crops.length === 0)
    return <p className="text-sm text-gray-500">No demand forecasts yet. They are computed after each PSA update.</p>

  const overallRank = new Map(crops.map((c, i) => [c.cropTypeId, i + 1]))
  const list = (month === null
    ? crops.map((c) => ({ c, value: c.total }))
    : crops.flatMap((c) => (c.values[month] !== null ? [{ c, value: c.values[month]! }] : [])).sort((a, b) => b.value - a.value || a.c.name.localeCompare(b.c.name))
  ).filter((x) => x.value > 0)
  const shown = showAll ? list : list.slice(0, SHOWN)
  const scale = barScale(list.map((x) => x.value))
  const cut = list.filter((x) => x.value > scale).map((x) => x.c.name)
  const period = month === null ? `${monthLong(months[0])} to ${monthLong(months[months.length - 1])}` : monthLong(months[month])

  const chip = (active: boolean) =>
    `rounded-full border px-2.5 py-1 text-xs transition-colors ${active ? 'border-paddy bg-paddy text-white' : 'border-gray-300 bg-white text-gray-600 hover:border-paddy hover:text-paddy'}`

  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-4 sm:p-5">
      <div className="flex flex-wrap gap-1.5 mb-1" role="group" aria-label="Period">
        <button type="button" className={chip(month === null)} aria-pressed={month === null} onClick={() => setMonth(null)}>
          Next {months.length} months
        </button>
        {months.map((m, i) => (
          <button key={m} type="button" className={chip(month === i)} aria-pressed={month === i} onClick={() => setMonth(i)} title={monthLong(m)}>
            {monthShort(m)}{i === 0 || m.endsWith('-01') ? ` ${m.slice(0, 4)}` : ''}
          </button>
        ))}
      </div>
      <p className="text-xs text-gray-500 mb-3">
        {month === null ? 'Total predicted demand' : 'Predicted demand'}, {period}
        {month !== null && '. Arrows: places moved from the 12-month rank'}
        {cut.length > 0 && `. ${cut.join(' and ')}'s bar is cut (//) so the others stay readable`}
      </p>

      <ol className="space-y-1" aria-label={`Crops ranked by predicted demand, ${period}`}>
        {shown.map(({ c, value }, i) => {
          const rank = i + 1
          const peak = c.values.reduce<number>((best, v, k) => ((v ?? -1) > (c.values[best] ?? -1) ? k : best), 0)
          const move = (overallRank.get(c.cropTypeId) ?? rank) - rank
          const Row = onShowForecast ? 'button' : 'div'
          return (
            <li key={c.cropTypeId}>
              <Row
                {...(onShowForecast ? { type: 'button' as const, onClick: () => onShowForecast(c.cropTypeId), title: `See ${c.name}'s demand forecast` } : {})}
                className={`w-full flex items-center gap-2 sm:gap-3 rounded px-1 py-1 text-left text-sm ${onShowForecast ? 'hover:bg-shoot/40' : ''}`}
              >
                <span className="w-6 shrink-0 text-right text-xs tabular-nums text-gray-400">{rank}</span>
                <span className="w-24 sm:w-28 shrink-0 truncate text-soil">{c.name}</span>
                <span className="flex-1 min-w-0" aria-hidden>
                  <DemandBar value={value} scale={scale} dark={rank <= LEADERS} />
                </span>
                <span className="w-20 shrink-0 text-right tabular-nums text-gray-800">{tonnes(value)}</span>
                {month === null ? (
                  <span className="hidden sm:block w-28 shrink-0 text-right text-xs text-gray-500">busiest in {monthShort(months[peak])}</span>
                ) : (
                  <span className={`w-12 shrink-0 text-right text-xs tabular-nums ${move > 0 ? 'text-paddy' : move < 0 ? 'text-red-700' : 'text-gray-400'}`}>
                    {move > 0 ? <><ChevronUp size={12} className="inline -mt-0.5" aria-label="up" />{move}</> : move < 0 ? <><ChevronDown size={12} className="inline -mt-0.5" aria-label="down" />{-move}</> : '–'}
                  </span>
                )}
              </Row>
            </li>
          )
        })}
      </ol>

      {list.length > SHOWN && (
        <button type="button" onClick={() => setShowAll(!showAll)} className="mt-3 inline-flex items-center gap-1 text-sm font-medium text-paddy hover:underline">
          {showAll ? <>Show the top {SHOWN} <ChevronUp size={14} /></> : <>Show all {list.length} crops <ChevronDown size={14} /></>}
        </button>
      )}
    </div>
  )
}
