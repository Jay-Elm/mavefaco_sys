/**
 * Population of the areas the demand forecast covers, from the Philippine
 * Statistics Authority's censuses, used to turn PSA's consumption per person
 * (MarketConsumption) into an area's yearly demand.
 *
 * 2020: 2020 Census of Population and Housing (as of May 1, 2020).
 * 2024: 2024 Census of Population (as of July 1, 2024; Proclamation No. 973,
 * July 11, 2025). The Philippines figure is the proclaimed total; Albay's is
 * as PSA Bicol reported it, and Bicol's is the 2020 count less the 17,739
 * decrease PSA reported. TO VERIFY against PSA's own 2024 provincial table
 * before the manuscript cites them.
 */
import type { SyncArea } from "@/lib/psa";

export const POPULATION_SOURCE = "Philippine Statistics Authority, 2020 Census of Population and Housing and 2024 Census of Population";

export const CENSUS: Record<SyncArea, { 2020: number; 2024: number }> = {
  albay: { 2020: 1_374_768, 2024: 1_379_398 },
  bicol: { 2020: 6_082_165, 2024: 6_064_426 },
  philippines: { 2020: 109_035_343, 2024: 112_729_484 },
};

/**
 * An area's population in a given year, at the 2020 to 2024 yearly growth
 * rate (compounded) before, between and after the two censuses.
 */
export function populationIn(area: SyncArea, year: number): number {
  const c = CENSUS[area];
  const rate = Math.pow(c[2024] / c[2020], 1 / 4);
  return Math.round(c[2020] * Math.pow(rate, year - 2020));
}
