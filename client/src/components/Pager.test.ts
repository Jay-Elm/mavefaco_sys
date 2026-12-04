import { describe, expect, it } from 'vitest'
import { pageNumbers } from './Pager'

describe('pageNumbers', () => {
  it('shows every page when there are few', () => {
    expect(pageNumbers(1, 5)).toEqual([1, 2, 3, 4, 5])
  })
  it('keeps the first, the last and two either side of the current page', () => {
    expect(pageNumbers(6, 12)).toEqual([1, '…', 4, 5, 6, 7, 8, '…', 12])
    expect(pageNumbers(1, 12)).toEqual([1, 2, 3, '…', 12])
    expect(pageNumbers(12, 12)).toEqual([1, '…', 10, 11, 12])
  })
})
