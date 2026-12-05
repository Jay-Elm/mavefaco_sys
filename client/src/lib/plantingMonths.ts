/**
 * The months a crop is best planted, 1 (January) to 12, set by staff on
 * Crop Types. Shown to farmers as "Oct–Dec" when they record a planting,
 * and on the Market page as the crops good to plant this month.
 */

const NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

export const MONTH_NAMES = NAMES

/** Distinct whole months 1–12, in order. */
export function cleanMonths(months: readonly number[]): number[] {
  return [...new Set(months)].filter((m) => Number.isInteger(m) && m >= 1 && m <= 12).sort((a, b) => a - b)
}

/**
 * "Oct–Dec", "Nov–Feb" (runs across the new year), "Jun–Aug, Nov–Jan",
 * "All year", or null when none are set.
 */
export function monthsLabel(months: readonly number[] | null | undefined): string | null {
  const set = cleanMonths(months ?? [])
  if (set.length === 0) return null
  if (set.length === 12) return 'All year'
  const has = new Set(set)
  // Start each run at a month whose previous month isn't in the set, going
  // through the year from January; a run may carry on past December.
  const runs: string[] = []
  for (const m of set) {
    const prev = m === 1 ? 12 : m - 1
    if (has.has(prev)) continue
    let end = m
    let len = 1
    while (len < 12 && has.has(end === 12 ? 1 : end + 1)) { end = end === 12 ? 1 : end + 1; len++ }
    runs.push(len === 1 ? NAMES[m - 1] : `${NAMES[m - 1]}–${NAMES[end - 1]}`)
  }
  return runs.join(', ')
}

/** The month (1–12) of a "YYYY-MM-DD" date. */
export const monthOf = (date: string) => Number(date.slice(5, 7))

/** Whether a date falls in the crop's best planting months (true when none are set). */
export function inPlantingSeason(months: readonly number[] | null | undefined, date: string): boolean {
  const set = cleanMonths(months ?? [])
  return set.length === 0 || set.includes(monthOf(date))
}
