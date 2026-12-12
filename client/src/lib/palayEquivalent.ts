/**
 * PSA counts the rice people eat as milled rice, but farmers grow and sell
 * palay. In PSA's own figures milled rice is 65.4% of palay by weight (rice
 * production in the Supply Utilization Accounts / palay production, the same
 * in 2020, 2021 and 2022), so rice consumption is saved as its palay
 * equivalent: comparable with palay harvests and prices per kilo of palay.
 */
export const MILLED_RICE_PER_PALAY = 0.654;
/** PSA consumption series saved as palay equivalent. */
export const PALAY_EQUIVALENT_SERIES = new Set(["Rice"]);

/** A PSA consumption figure in the weight of the crop farmers sell. */
export function asCropWeight(commodity: string, value: number | null): number | null {
  if (value === null || !PALAY_EQUIVALENT_SERIES.has(commodity)) return value;
  return Math.round((value / MILLED_RICE_PER_PALAY) * 100) / 100;
}
