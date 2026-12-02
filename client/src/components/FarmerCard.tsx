import Link from 'next/link'
import { CalendarDays, MapPin, Package, ShieldCheck } from 'lucide-react'
import { memberSince, type PublicFarmer } from '@/lib/farmers'

const MAX_CROPS = 5

/** One farmer on the Farmers page: who, where, what they grow. */
export default function FarmerCard({ farmer }: { farmer: PublicFarmer }) {
  const shown = farmer.crops.slice(0, MAX_CROPS)
  const more = farmer.crops.length - shown.length
  return (
    <article className="group bg-white rounded-card border border-gray-200 hover:border-gray-300 transition-colors flex flex-col">
      <Link href={`/sellers/${farmer.id}`} className="flex flex-col flex-1 p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-display text-2xl font-bold leading-tight text-soil group-hover:underline underline-offset-2">{farmer.name}</h2>
          {farmer.verified && (
            <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-paddy-deep bg-shoot px-2 py-0.5 rounded-full">
              <ShieldCheck size={12} aria-hidden="true" /> Verified
            </span>
          )}
        </div>
        {farmer.farmLocation && (
          <p className="mt-1 flex items-center gap-1.5 text-sm text-gray-600">
            <MapPin size={14} aria-hidden="true" className="shrink-0" />
            {farmer.farmLocation}
          </p>
        )}
        {farmer.farmAbout && <p className="mt-3 text-sm text-gray-700 line-clamp-2">{farmer.farmAbout}</p>}
        {shown.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Crops">
            {shown.map((c) => (
              <li key={c} className="text-xs bg-field border border-gray-200 rounded-full px-2.5 py-0.5 text-soil">{c}</li>
            ))}
            {more > 0 && <li className="text-xs text-gray-500 px-1 py-0.5">+{more} more</li>}
          </ul>
        )}
      </Link>
      <div className="border-t border-gray-100 px-5 py-2.5 flex items-center justify-between gap-3 text-xs text-gray-500">
        <span className="flex items-center gap-1.5 tabular">
          <Package size={13} aria-hidden="true" />
          {farmer.productCount} product{farmer.productCount !== 1 ? 's' : ''}
        </span>
        <span className="flex items-center gap-1.5">
          <CalendarDays size={13} aria-hidden="true" />
          Since {memberSince(farmer.createdAt)}
        </span>
      </div>
    </article>
  )
}
