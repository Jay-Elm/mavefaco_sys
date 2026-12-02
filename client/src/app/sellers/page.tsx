import Link from 'next/link'
import { Search } from 'lucide-react'
import { redirectRoles } from '@/lib/serverSession'
import { farmerDirectory } from '@/lib/farmers'
import FarmerCard from '@/components/FarmerCard'

export const metadata = { title: 'Farmers — MaVeFaCo Marketplace' }

/**
 * The cooperative's member farmers, with a search over names, farm
 * locations and the crops they list or grow.
 */
export default async function FarmersPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  // The storefront is for shoppers; staff and farmers work from their dashboards.
  await redirectRoles(['admin', 'manager', 'farmer'])
  const q = (await searchParams).q?.trim() ?? ''
  const farmers = await farmerDirectory(q || null)

  return (
    <div className="max-w-[1400px] mx-auto px-6 py-10">
      <div className="mb-6">
        <h1 className="font-display text-5xl sm:text-6xl font-extrabold leading-[0.95]">Farmers</h1>
        <p className="text-gray-600 mt-2">The member farmers of the cooperative and what they grow.</p>
      </div>

      {/* A plain GET form: the search lives in the address, so it can be shared and goes back with Back. */}
      <form action="/sellers" role="search" className="flex gap-2 mb-6">
        <label className="relative flex-1">
          <span className="sr-only">Search farmers</span>
          <Search size={16} aria-hidden="true" className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
          <input
            type="search"
            name="q"
            defaultValue={q}
            maxLength={100}
            placeholder="Search by name, place or crop (e.g. Buang, eggplant)"
            className="w-full pl-9 pr-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy"
          />
        </label>
        <button type="submit" className="btn btn-primary px-5">Search</button>
      </form>

      <div className="flex items-center gap-3 mb-4 text-sm text-gray-500">
        <p className="tabular">
          {farmers.length} farmer{farmers.length !== 1 ? 's' : ''}
          {q && <> matching &ldquo;{q}&rdquo;</>}
        </p>
        {q && <Link href="/sellers" className="text-paddy font-medium hover:underline">Show all</Link>}
      </div>

      {farmers.length === 0 ? (
        <div className="rounded-card border border-dashed border-gray-300 px-6 py-14 max-w-xl">
          <p className="font-display text-3xl font-bold">{q ? 'No farmers match' : 'No farmers yet'}</p>
          {q && <p className="mt-2 text-gray-600">Try a farmer&apos;s name, a barangay or a crop.</p>}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {farmers.map((f) => <FarmerCard key={f.id} farmer={f} />)}
        </div>
      )}
    </div>
  )
}
