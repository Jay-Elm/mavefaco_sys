import { describe, expect, it } from 'vitest'
import { csvCell, csvRow } from './csv'

describe('csvCell', () => {
  it('quotes text and doubles quotes inside it', () => {
    expect(csvCell('Pechay')).toBe('"Pechay"')
    expect(csvCell('Sitaw "long"')).toBe('"Sitaw ""long"""')
  })

  it('turns text that a spreadsheet would run as a formula into plain text', () => {
    for (const v of ['=HYPERLINK("http://x","click")', '+639171234567', '-2+3', '@SUM(A1)', '\t=1', '\r=1'])
      expect(csvCell(v).startsWith(`"'`)).toBe(true)
    expect(csvCell('=1+1')).toBe(`"'=1+1"`)
  })

  it('leaves numbers alone, negative ones too', () => {
    expect(csvCell(12.5)).toBe('"12.5"')
    expect(csvCell(-3)).toBe('"-3"')
  })

  it('joins a row', () => {
    expect(csvRow(['Okra', 2, '=x'])).toBe(`"Okra","2","'=x"`)
  })
})
