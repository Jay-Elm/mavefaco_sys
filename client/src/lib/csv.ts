/**
 * One CSV cell, quoted. Text starting with =, +, -, @, a tab or a carriage
 * return gets a leading apostrophe, so a spreadsheet shows it as text
 * instead of running it as a formula (a product named "=HYPERLINK(...)"
 * would otherwise become a live link in Excel). Numbers stay numbers,
 * negative ones included.
 */
export function csvCell(v: string | number): string {
  const s = typeof v === 'number' ? String(v) : /^[=+\-@\t\r]/.test(v) ? `'${v}` : v
  return `"${s.replace(/"/g, '""')}"`
}

/** One CSV line. */
export const csvRow = (cells: (string | number)[]) => cells.map(csvCell).join(',')

export function downloadCSV(filename: string, headers: string[], rows: (string | number)[][]) {
  const lines = [csvRow(headers), ...rows.map(csvRow)]
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
