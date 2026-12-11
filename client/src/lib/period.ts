/**
 * Report periods: a whole year ("2026"), one month ("2026-11") or one day
 * ("2026-11-05"), counted in Philippine time (UTC+8, no daylight saving), so an order placed at 7 a.m.
 * on the 1st belongs to the new month.
 */

const PH_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface Period {
  /** "2026", "2026-11" or "2026-11-05" */
  key: string;
  /** First instant of the period (inclusive). */
  from: Date;
  /** First instant after it (exclusive). */
  to: Date;
}

/** The period a "2026", "2026-11" or "2026-11-05" key names; null for "all", "" or anything else. */
export function parsePeriod(key: string | null | undefined): Period | null {
  const m = /^(\d{4})(?:-(0[1-9]|1[0-2])(?:-(0[1-9]|[12]\d|3[01]))?)?$/.exec(key ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  if (year < 2000 || year > 2100) return null;
  if (m[3]) {
    const month = Number(m[2]) - 1;
    const day = Number(m[3]);
    // Reject days the month doesn't have (2026-02-30).
    if (new Date(Date.UTC(year, month, day)).getUTCMonth() !== month) return null;
    return { key: `${m[1]}-${m[2]}-${m[3]}`, from: phStart(year, month, day), to: phStart(year, month, day + 1) };
  }
  if (m[2]) {
    const month = Number(m[2]) - 1;
    return { key: `${m[1]}-${m[2]}`, from: phStart(year, month), to: phStart(year, month + 1) };
  }
  return { key: m[1], from: phStart(year, 0), to: phStart(year + 1, 0) };
}

/** True for a one-day period key ("2026-11-05"). */
export const isDayPeriod = (key: string | null | undefined): boolean => (key ?? "").length === 10;

/** Midnight on a day (the 1st by default) in the Philippines, as a UTC instant. */
function phStart(year: number, month: number, day = 1): Date {
  return new Date(Date.UTC(year, month, day) - PH_OFFSET_MS);
}

/** The Philippine month a moment falls in: "2026-11". */
export function phMonthKey(d: Date): string {
  return new Date(d.getTime() + PH_OFFSET_MS).toISOString().slice(0, 7);
}

/** The Philippine day a moment falls in: "2026-11-05". */
export function phDayKey(d: Date): string {
  return new Date(d.getTime() + PH_OFFSET_MS).toISOString().slice(0, 10);
}

/** "November 5, 2026", "November 2026" or "2026". */
export function periodLabel(key: string): string {
  if (key.length === 4) return key;
  if (key.length === 10) {
    const [y, m, d] = key.split("-").map(Number);
    return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-PH", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  }
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-PH", { month: "long", year: "numeric", timeZone: "UTC" });
}

/**
 * The choices for a period dropdown, from the months that have records
 * (newest first): each year, then its months.
 */
export function periodOptions(monthKeys: string[]): { key: string; label: string }[] {
  const months = [...new Set(monthKeys)].sort().reverse();
  const out: { key: string; label: string }[] = [];
  let year = "";
  for (const m of months) {
    if (m.slice(0, 4) !== year) {
      year = m.slice(0, 4);
      out.push({ key: year, label: `All of ${year}` });
    }
    out.push({ key: m, label: periodLabel(m) });
  }
  return out;
}

/**
 * The period dropdown's choices: "Today" first, then the day picked with the
 * date box (when it isn't today), then each year and its months.
 */
export function reportPeriodChoices(monthKeys: string[], today: string, current: string | null): { key: string; label: string }[] {
  const short = new Date(`${today}T00:00:00Z`).toLocaleDateString("en-PH", { month: "short", day: "numeric", timeZone: "UTC" });
  const out = [{ key: today, label: `Today (${short})` }];
  if (current && isDayPeriod(current) && current !== today) out.push({ key: current, label: periodLabel(current) });
  return [...out, ...periodOptions(monthKeys)];
}
