import { notFound } from 'next/navigation'
import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { Suspense } from 'react'
import ProductGrid from '@/components/ProductGrid'
import ProductFilters from '@/components/ProductFilters'
import { ShieldCheck, ShieldAlert, CalendarDays, Package, ArrowLeft, Star, MapPin } from 'lucide-react'
import { redirectRoles } from '@/lib/serverSession'
import MessageFarmerLink from '@/components/MessageFarmerLink'
import { parseStoreFilters, storeProductsPage } from '@/lib/storeProducts'
import { memberSince, publicFarmer } from '@/lib/farmers'

export default async function SellerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ categoryId?: string; search?: string; minPrice?: string; maxPrice?: string }>
}) {
  // The storefront is for shoppers; staff and farmers work from their dashboards.
  await redirectRoles(['admin', 'manager', 'farmer'])
  const { id } = await params
  const farmerId = Number(id)
  if (isNaN(farmerId)) notFound()

  const farmer = await prisma.user.findUnique({
    where: { id: farmerId, role: 'farmer', deletedAt: null },
    select: {
      id: true,
      name: true,
      verified: true,
      createdAt: true,
    },
  })

  if (!farmer) notFound()
  const live = { farmerId: farmer.id, approved: true, archivedAt: null }
  // The same search, category, price and card size as All Products, over
  // this farmer's listings only, a page at a time.
  const sp = await searchParams
  const filters = { ...parseStoreFilters((k) => sp[k as keyof typeof sp]), farmerId: farmer.id }
  const [profile, listed, ratings, categories, page] = await Promise.all([
    publicFarmer(farmer.id),
    prisma.product.count({ where: live }),
    prisma.review.aggregate({ where: { product: live }, _avg: { rating: true }, _count: true }),
    // Only the categories this farmer sells in.
    prisma.category.findMany({ where: { products: { some: live } }, orderBy: { name: 'asc' } }),
    storeProductsPage(filters, 0),
  ])
  const avgRating = ratings._count ? ratings._avg.rating : null


  return (
    <div className="max-w-[1400px] mx-auto px-6 py-8">
      <Link
        href="/sellers"
        className="inline-flex items-center gap-1 text-sm text-gray-600 hover:text-paddy mb-6 transition-colors"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        All farmers
      </Link>

      {/* Seller header */}
      <div className="pb-8 mb-8 border-b border-gray-200 flex flex-col sm:flex-row sm:items-end justify-between gap-5">
        <div className="min-w-0">
          {farmer.verified ? (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-paddy-deep bg-shoot px-2.5 py-1 rounded-full">
              <ShieldCheck size={12} aria-hidden="true" /> Verified farmer
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-900 bg-amber-100 px-2.5 py-1 rounded-full">
              <ShieldAlert size={12} aria-hidden="true" /> Unverified
            </span>
          )}
          <h1 className="mt-3 font-display text-5xl sm:text-6xl font-extrabold leading-[0.95]">{farmer.name}</h1>
          {profile?.farmLocation && (
            <p className="mt-2 flex items-center gap-1.5 text-gray-700">
              <MapPin size={16} aria-hidden="true" className="shrink-0" />
              {profile.farmLocation}
            </p>
          )}
          <div className="flex items-center gap-x-5 gap-y-1 mt-3 text-sm text-gray-600 flex-wrap">
            <span className="flex items-center gap-1.5 tabular">
              <Package size={14} aria-hidden="true" />
              {listed} product{listed !== 1 ? 's' : ''} listed
            </span>
            {avgRating != null && (
              <span className="flex items-center gap-1.5 tabular">
                <Star size={14} aria-hidden="true" className="fill-calamansi text-calamansi" />
                {avgRating.toFixed(1)} average from {ratings._count} review{ratings._count !== 1 ? 's' : ''}
              </span>
            )}
            <span className="flex items-center gap-1.5">
              <CalendarDays size={14} aria-hidden="true" />
              Member since {memberSince(farmer.createdAt)}
            </span>
          </div>
        </div>
        <MessageFarmerLink farmerId={farmer.id} />
      </div>

      {profile && (profile.farmAbout || profile.crops.length > 0) && (
        <div className="mb-10 grid gap-6 md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
          {profile.farmAbout && (
            <section>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-500 mb-2">About the farm</h2>
              <p className="text-[1.05rem] leading-relaxed text-gray-700 whitespace-pre-wrap max-w-[60ch]">{profile.farmAbout}</p>
            </section>
          )}
          {profile.crops.length > 0 && (
            <section>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-gray-500 mb-2">Crops</h2>
              <ul className="flex flex-wrap gap-1.5">
                {profile.crops.map((c) => (
                  <li key={c} className="text-sm bg-white border border-gray-200 rounded-full px-3 py-1 text-soil">{c}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      <h2 className="font-display text-4xl font-bold mb-6">Their products</h2>

      {listed === 0 ? (
        <p className="text-gray-600">This farmer has no products listed right now.</p>
      ) : (
        <>
          <Suspense>
            <ProductFilters categories={categories} basePath={`/sellers/${farmer.id}`} />
          </Suspense>
          {page.products.length === 0 ? (
            <div className="rounded-card border border-dashed border-gray-300 px-6 py-14 max-w-xl">
              <p className="font-display text-3xl font-bold">No products match</p>
              <p className="mt-2 text-gray-600">Try another search, a different category or a wider price range.</p>
            </div>
          ) : (
            // A new search or filter starts the list again from the first page.
            <ProductGrid key={JSON.stringify(filters)} products={page.products} total={page.total} filters={filters} />
          )}
        </>
      )}
    </div>
  )
}
