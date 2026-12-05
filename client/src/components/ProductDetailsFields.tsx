'use client'

import { todayPH } from '@/lib/planting'

export interface ProductDetails {
  /** "YYYY-MM-DD", or '' for none. */
  harvestedOn: string
}

export const EMPTY_DETAILS: ProductDetails = { harvestedOn: '' }

/** The form's values as the product API takes them (blank clears). */
export function detailsBody(d: ProductDetails) {
  return { harvestedOn: d.harvestedOn || null }
}

/** A saved product's details, for the edit form. */
export function detailsFrom(p: { harvestedOn?: string | null }): ProductDetails {
  return { harvestedOn: p.harvestedOn ? p.harvestedOn.slice(0, 10) : '' }
}

/**
 * Optional details a farmer can add to a listing: when it was harvested.
 * A date isn't text to check, so it never sends a listing back for review.
 */
export default function ProductDetailsFields({
  value,
  onChange,
}: {
  value: ProductDetails
  onChange: (next: ProductDetails) => void
}) {
  return (
    <fieldset className="rounded-lg border border-gray-200 bg-white/60 px-4 py-3 space-y-4">
      <legend className="px-1 text-sm font-medium text-gray-700">
        More details <span className="text-gray-500 font-normal">(optional)</span>
      </legend>

      <div>
        <label htmlFor="harvestedOn" className="block text-sm font-medium text-gray-700 mb-1">Harvested on</label>
        <input
          id="harvestedOn"
          type="date"
          max={todayPH()}
          value={value.harvestedOn}
          onChange={(e) => onChange({ ...value, harvestedOn: e.target.value })}
          className="px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy"
        />
        <p className="text-xs text-gray-500 mt-1">
          Shown as &quot;Harvested Dec 3&quot; so customers know how fresh it is. Filled in for you when you add a recorded harvest to this listing&apos;s stock.
        </p>
      </div>
    </fieldset>
  )
}
