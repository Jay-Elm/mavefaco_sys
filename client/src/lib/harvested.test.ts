import { describe, expect, it } from 'vitest'
import { harvestedLabel } from './harvested'

describe('harvestedLabel', () => {
  it('names the day, with the year only when it is not this year', () => {
    expect(harvestedLabel('2026-12-03', '2026-12-05')).toBe('Harvested Dec 3')
    expect(harvestedLabel('2025-12-30', '2026-01-02')).toBe('Harvested Dec 30, 2025')
  })
})
