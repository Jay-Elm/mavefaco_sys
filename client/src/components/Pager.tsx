'use client'

import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

/** Rows per page on the staff and farmer lists. */
export const PAGE_SIZE = 20

/**
 * Splits an already searched, filtered and sorted list into pages. The page
 * goes back to the first when `resetKey` changes (a new search, filter or
 * sort) and stays inside the list when it shrinks (a live update). Exports
 * and counts keep using the whole list.
 */
export function usePaged<T>(items: T[], resetKey: string, size = PAGE_SIZE) {
  const [page, setPage] = useState(1)
  const [key, setKey] = useState(resetKey)
  // Adjusted during render, so the old page never paints with the new filters.
  if (key !== resetKey) {
    setKey(resetKey)
    setPage(1)
  }
  const pages = Math.max(1, Math.ceil(items.length / size))
  const current = Math.min(page, pages)
  const start = (current - 1) * size
  return {
    pageItems: items.slice(start, start + size),
    pager: { page: current, pages, total: items.length, start, size, onPage: setPage },
  }
}

/** Page numbers to show: the first, the last, and two either side of the current one. */
export function pageNumbers(page: number, pages: number): (number | '…')[] {
  const near = (n: number) => n === 1 || n === pages || Math.abs(n - page) <= 2
  const out: (number | '…')[] = []
  for (let n = 1; n <= pages; n++) {
    // A "…" that would hide a single page shows that page instead.
    if (near(n) || (near(n - 1) && near(n + 1))) out.push(n)
    else if (out.at(-1) !== '…') out.push('…')
  }
  return out
}

/** "Showing 21–40 of 57" with Previous, page numbers and Next; nothing for a single page. */
export default function Pager({
  page,
  pages,
  total,
  start,
  size,
  onPage,
  noun = 'items',
}: {
  page: number
  pages: number
  total: number
  start: number
  size: number
  onPage: (page: number) => void
  noun?: string
}) {
  if (pages <= 1) return null
  const go = (n: number) => {
    onPage(n)
    // Back to the top of the list rather than its foot.
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }
  const btn = 'min-w-9 h-9 px-2.5 inline-flex items-center justify-center rounded-lg text-sm border transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
  return (
    <nav aria-label={`Pages of ${noun}`} className="mt-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
      <p className="text-sm text-gray-600 tabular">
        Showing {start + 1}–{Math.min(start + size, total)} of {total} {noun}
      </p>
      <div className="flex flex-wrap items-center gap-1">
        <button type="button" onClick={() => go(page - 1)} disabled={page === 1} className={`${btn} border-gray-300 bg-white text-gray-700 hover:border-paddy`} aria-label="Previous page">
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        {pageNumbers(page, pages).map((n, i) =>
          n === '…' ? (
            <span key={`gap-${i}`} className="px-1 text-gray-500" aria-hidden="true">…</span>
          ) : (
            <button
              key={n}
              type="button"
              onClick={() => go(n)}
              aria-current={n === page ? 'page' : undefined}
              aria-label={`Page ${n}`}
              className={`${btn} tabular ${n === page ? 'bg-paddy text-white border-paddy' : 'border-gray-300 bg-white text-gray-700 hover:border-paddy'}`}
            >
              {n}
            </button>
          ),
        )}
        <button type="button" onClick={() => go(page + 1)} disabled={page === pages} className={`${btn} border-gray-300 bg-white text-gray-700 hover:border-paddy`} aria-label="Next page">
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
    </nav>
  )
}
