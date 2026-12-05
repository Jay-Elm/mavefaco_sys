import { describe, expect, it } from 'vitest'
import { cleanMonths, inPlantingSeason, monthsLabel } from './plantingMonths'

describe('planting months', () => {
  it('names runs of months, including ones across the new year', () => {
    expect(monthsLabel([10, 11, 12])).toBe('Oct–Dec')
    expect(monthsLabel([11, 12, 1, 2])).toBe('Nov–Feb')
    expect(monthsLabel([6, 7, 8, 11, 12, 1])).toBe('Jun–Aug, Nov–Jan')
    expect(monthsLabel([3])).toBe('Mar')
    expect(monthsLabel([1, 3])).toBe('Jan, Mar')
    expect(monthsLabel([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])).toBe('All year')
    expect(monthsLabel([])).toBeNull()
    expect(monthsLabel(null)).toBeNull()
  })

  it('keeps distinct months 1 to 12, in order', () => {
    expect(cleanMonths([12, 3, 3, 0, 13, 1.5, 1])).toEqual([1, 3, 12])
  })

  it('says whether a date is in season (any date when none are set)', () => {
    expect(inPlantingSeason([10, 11, 12], '2026-11-04')).toBe(true)
    expect(inPlantingSeason([10, 11, 12], '2026-05-04')).toBe(false)
    expect(inPlantingSeason([], '2026-05-04')).toBe(true)
  })
})
