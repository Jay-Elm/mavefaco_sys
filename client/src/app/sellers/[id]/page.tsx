import { notFound } from 'next/navigation'
import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import ProductCard from '@/components/ProductCard'
import { ShieldCheck, ShieldAlert, CalendarDays, Package, ArrowLeft, Star, MapPin } from 'lucide-react'
import { redirectRoles } from '@/lib/serverSession'
import MessageFarmerLink from '@/components/MessageFarmerLink'
import { withComingSoon } from '@/lib/comingSoon'
import { memberSince, publicFarmer } from '@/lib/farmers'

export default async function SellerPage({
  params,
}: {
  params: Promise<{ id: string }>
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
      products: {
        where: { approved: true, archivedAt: null },
        include: {
          category: true,
          farmer: { select: { id: true, name: true } },
          reviews: { select: { rating: true } },
        },
        orderBy: { createdAt: 'desc' },
      },
    },
  })

  if (!farmer) notFound()
  const profile = await publicFarmer(farmer.id)

  const allRatings = farmer.products.flatMap((p) => p.reviews.map((r) => r.rating))
  const avgRating = allRatings.length
    ? allRatings.reduce((s, r) => s + r, 0) / allRatings.length
    : null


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
              {farmer.products.length} product{farmer.products.length !== 1 ? 's' : ''} listed
            </span>
            {avgRating !== null && (
              <span className="flex items-center gap-1.5 tabular">
                <Star size={14} aria-hidden="true" className="fill-calamansi text-calamansi" />
                {avgRating.toFixed(1)} average from {allRatings.length} review{allRatings.length !== 1 ? 's' : ''}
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

      {farmer.products.length === 0 ? (
        <p className="text-gray-600">This farmer has no products listed right now.</p>
      ) : (
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-6">
          {(await withComingSoon(farmer.products)).map((product) => (
            <ProductCard key={product.id} product={{ ...product, price: Number(product.price) }} />
          ))}
        </div>
      )}
    </div>
  )
}
