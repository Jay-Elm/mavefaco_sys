'use client'

import { useState, useEffect } from 'react'
import { Loader2 } from 'lucide-react'
import ProductCard, { type Product, type ProductCardSize } from '@/components/ProductCard'
import type { StoreFilters } from '@/lib/storeProducts'

const GRID_CLASSES: Record<ProductCardSize, string> = {
  large: 'grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-6',
  medium: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4',
  small: 'grid-cols-3 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2 sm:gap-3',
}

const SIZES: ProductCardSize[] = ['small', 'medium', 'large']
const STORAGE_KEY = 'products_card_size'

/**
 * The All Products grid: the first page comes with the page; "Load more"
 * fetches the next one with the same filters (/api/products/browse), so
 * the browser never holds every listing at once.
 */
export default function ProductGrid({
  products: firstPage,
  total,
  filters,
}: {
  products: Product[]
  total: number
  filters: StoreFilters
}) {
  const [size, setSize] = useState<ProductCardSize>('medium')
  const [products, setProducts] = useState(firstPage)
  const [loadingMore, setLoadingMore] = useState(false)
  const [loadError, setLoadError] = useState('')

  async function loadMore() {
    setLoadingMore(true)
    setLoadError('')
    const qs = new URLSearchParams({ skip: String(products.length) })
    for (const [k, v] of Object.entries(filters)) if (v !== null) qs.set(k, String(v))
    try {
      const res = await fetch(`/api/products/browse?${qs}`)
      if (!res.ok) throw new Error()
      const data: { products: Product[] } = await res.json()
      // A listing added meanwhile shifts the pages; skip any already shown.
      setProducts((prev) => {
        const seen = new Set(prev.map((p) => p.id))
        return [...prev, ...data.products.filter((p) => !seen.has(p.id))]
      })
    } catch {
      setLoadError('Could not load more products. Please try again.')
    } finally {
      setLoadingMore(false)
    }
  }

  // Restore the visitor's last choice, if any — falls back to the medium
  // default silently if storage is unavailable or empty.
  useEffect(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      if (stored === 'small' || stored === 'medium' || stored === 'large') {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setSize(stored)
      }
    } catch {}
  }, [])

  function changeSize(next: ProductCardSize) {
    setSize(next)
    try { localStorage.setItem(STORAGE_KEY, next) } catch {}
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
        <p className="text-sm text-gray-500">
          {total} product{total !== 1 ? 's' : ''} found
          {products.length < total && <span className="tabular"> · showing {products.length}</span>}
        </p>
        <div className="flex items-center gap-1 bg-gray-100 rounded-lg p-1" role="group" aria-label="Card size">
          {SIZES.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => changeSize(s)}
              aria-pressed={size === s}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors ${
                size === s ? 'bg-white text-paddy shadow-sm' : 'text-gray-500 hover:text-gray-700'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      <div className={`grid ${GRID_CLASSES[size]}`}>
        {products.map((product) => (
          <ProductCard key={product.id} product={product} size={size} />
        ))}
      </div>

      {products.length < total && (
        <div className="mt-8 flex flex-col items-center gap-2">
          <button type="button" onClick={loadMore} disabled={loadingMore} className="btn btn-outline min-w-48">
            {loadingMore && <Loader2 size={16} className="animate-spin" aria-hidden="true" />}
            {loadingMore ? 'Loading…' : 'Load more'}
          </button>
          <p className="text-xs text-gray-500 tabular">{products.length} of {total}</p>
          {loadError && <p role="alert" className="text-sm text-red-600">{loadError}</p>}
        </div>
      )}
    </>
  )
}
