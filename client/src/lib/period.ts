/**
 * Report periods: a whole year ("2026") or one month ("2026-11"), counted in
 * Philippine time (UTC+8, no daylight saving), so an order placed at 7 a.m.
 * on the 1st belongs to the new month.
 */

const PH_OFFSET_MS = 8 * 60 * 60 * 1000;

export interface Period {
  /** "2026" or "2026-11" */
  key: string;
  /** First instant of the period (inclusive). */
  from: Date;
  /** First instant after it (exclusive). */
  to: Date;
}

/** The period a "2026" or "2026-11" key names; null for "all", "" or anything else. */
export function parsePeriod(key: string | null | undefined): Period | null {
  const m = /^(\d{4})(?:-(0[1-9]|1[0-2]))?$/.exec(key ?? "");
  if (!m) return null;
  const year = Number(m[1]);
  if (year < 2000 || year > 2100) return null;
  if (m[2]) {
    const month = Number(m[2]) - 1;
    return { key: `${m[1]}-${m[2]}`, from: phStart(year, month), to: phStart(year, month + 1) };
  }
  return { key: m[1], from: phStart(year, 0), to: phStart(year + 1, 0) };
}

/** Midnight on the 1st of a month in the Philippines, as a UTC instant. */
function phStart(year: number, month: number): Date {
  return new Date(Date.UTC(year, month, 1) - PH_OFFSET_MS);
}

/** The Philippine month a moment falls in: "2026-11". */
export function phMonthKey(d: Date): string {
  return new Date(d.getTime() + PH_OFFSET_MS).toISOString().slice(0, 7);
}

/** "November 2026" or "2026". */
export function periodLabel(key: string): string {
  if (key.length === 4) return key;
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
