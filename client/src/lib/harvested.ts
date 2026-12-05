import { todayPH } from './planting'

/**
 * "Harvested Dec 3" for a listing's harvest date ("YYYY-MM-DD"), with the
 * year when it isn't this year ("Harvested Dec 3, 2025"), so customers can
 * judge how fresh it is.
 */
export function harvestedLabel(date: string, today: string = todayPH()): string {
  const d = new Date(`${date}T00:00:00Z`)
  const sameYear = date.slice(0, 4) === today.slice(0, 4)
  const day = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }), timeZone: 'UTC' })
  return `Harvested ${day}`
}
