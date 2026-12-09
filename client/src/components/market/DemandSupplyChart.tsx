'use client'

import { niceTicks } from './ForecastChart'

/**
 * A crop's estimated yearly demand beside its production, in tonnes, for
 * one area. Estimates and forecasts carry a hatched texture and "est." under
 * the year, so they never read as PSA's own figures; each bar names its
 * value on hover, and a hidden table carries every number.
 */
export interface YearPair {
  year: number
  demand: number | null
  /** Demand projected past PSA's last published consumption year. */
  demandProjected: boolean
  production: number | null
  /** Production that includes forecast quarters. */
  productionForecast: boolean
}

// From the Market charts' validated palette (dataviz validate_palette, light surface).
const DEMAND = '#c25e0a'
const PRODUCTION = '#2f8a43'

const W = 720
const H = 240
const PAD = { top: 14, right: 12, bottom: 40, left: 64 }

const tonnes = (n: number) => `${Math.round(n).toLocaleString('en-PH')} t`

export default function DemandSupplyChart({ years, title }: { years: YearPair[]; title: string }) {
  const values = years.flatMap((y) => [y.demand ?? 0, y.production ?? 0])
  const max = Math.max(...values, 1) * 1.1
  const grid = niceTicks(max)
  const slot = (W - PAD.left - PAD.right) / years.length
  const barW = Math.min(28, (slot - 18) / 2)
  const y = (v: number) => PAD.top + (1 - v / max) * (H - PAD.top - PAD.bottom)
  const base = H - PAD.bottom

  // A bar with a 4px rounded top, anchored square to the baseline.
  const bar = (x: number, v: number) => {
    const top = y(v)
    const r = Math.min(4, (base - top) / 2, barW / 2)
    return `M${x},${base} L${x},${top + r} Q${x},${top} ${x + r},${top} L${x + barW - r},${top} Q${x + barW},${top} ${x + barW},${top + r} L${x + barW},${base} Z`
  }

  return (
    <figure className="w-full min-w-0 max-w-[880px]">
      <figcaption className="text-sm font-semibold text-soil mb-1">{title}</figcaption>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 mb-1 text-xs text-gray-700" aria-hidden>
        <li className="inline-flex items-center gap-1.5"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill={DEMAND} /></svg>Estimated demand</li>
        <li className="inline-flex items-center gap-1.5"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill={PRODUCTION} /></svg>Production (PSA)</li>
        <li className="inline-flex items-center gap-1.5"><svg width="12" height="12"><rect width="12" height="12" rx="2" fill="#9ca3af" /><rect width="12" height="12" rx="2" fill="url(#ds-hatch)" /></svg>Estimate or forecast</li>
      </ul>
      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[520px] h-auto" role="img" aria-label={`${title}. ${years.map((p) => `${p.year}${p.demandProjected || p.productionForecast ? ' (estimate)' : ''}: demand ${p.demand !== null ? tonnes(p.demand) : 'unknown'}, production ${p.production !== null ? tonnes(p.production) : 'unknown'}`).join('; ')}.`}>
          <defs>
            <pattern id="ds-hatch" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect width="6" height="6" fill="transparent" />
              <line x1="0" y1="0" x2="0" y2="6" stroke="#ffffff" strokeWidth="2.5" opacity="0.7" />
            </pattern>
          </defs>
          {grid.map((g) => (
            <g key={g}>
              <line x1={PAD.left} x2={W - PAD.right} y1={y(g)} y2={y(g)} stroke="#e5e7eb" strokeWidth={1} />
              <text x={PAD.left - 6} y={y(g) + 4} textAnchor="end" fontSize={11} fill="#6b7280">{g.toLocaleString('en-PH')} t</text>
            </g>
          ))}
          {years.map((p, i) => {
            const cx = PAD.left + slot * i + slot / 2
            const dx = cx - barW - 1
            const px = cx + 1
            return (
              <g key={p.year}>
                {p.demand !== null && p.demand > 0 && (
                  <g>
                    <path d={bar(dx, p.demand)} fill={DEMAND} />
                    {p.demandProjected && <path d={bar(dx, p.demand)} fill="url(#ds-hatch)" />}
                    <path d={bar(dx, p.demand)} fill="transparent"><title>{`${p.year}: estimated demand ${tonnes(p.demand)}${p.demandProjected ? ' (projected)' : ''}`}</title></path>
                  </g>
                )}
                {p.production !== null && p.production > 0 && (
                  <g>
                    <path d={bar(px, p.production)} fill={PRODUCTION} />
                    {p.productionForecast && <path d={bar(px, p.production)} fill="url(#ds-hatch)" />}
                    <path d={bar(px, p.production)} fill="transparent"><title>{`${p.year}: production ${tonnes(p.production)}${p.productionForecast ? ' (includes forecast quarters)' : ''}`}</title></path>
                  </g>
                )}
                <text x={cx} y={base + 15} textAnchor="middle" fontSize={11} fill="#4b5563">{p.year}</text>
                {(p.demandProjected || p.productionForecast) && <text x={cx} y={base + 29} textAnchor="middle" fontSize={10} fill="#6b7280">est.</text>}
              </g>
            )
          })}
          <line x1={PAD.left} x2={W - PAD.right} y1={base} y2={base} stroke="#9ca3af" />
        </svg>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <thead><tr><th>Year</th><th>Estimated demand</th><th>Production</th></tr></thead>
        <tbody>
          {years.map((p) => (
            <tr key={p.year}>
              <td>{p.year}</td>
              <td>{p.demand !== null ? `${tonnes(p.demand)}${p.demandProjected ? ' (projected)' : ''}` : 'unknown'}</td>
              <td>{p.production !== null ? `${tonnes(p.production)}${p.productionForecast ? ' (includes forecast)' : ''}` : 'unknown'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  )
}
