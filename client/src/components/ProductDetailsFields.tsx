'use client'

import { MAX } from '@/validators/limits'
import { numericText, unitStep } from '@/lib/units'

export interface ProductDetails {
  seasonal: boolean
  storageNote: string
  minOrder: string
}

export const EMPTY_DETAILS: ProductDetails = { seasonal: false, storageNote: '', minOrder: '' }

/** The form's values as the product API takes them (blank clears). */
export function detailsBody(d: ProductDetails) {
  return {
    seasonal: d.seasonal,
    storageNote: d.storageNote.trim() || null,
    minOrder: d.minOrder.trim() ? parseFloat(d.minOrder) : null,
  }
}

/** A saved product's details, for the edit form. */
export function detailsFrom(p: { seasonal?: boolean; storageNote?: string | null; minOrder?: number | null }): ProductDetails {
  return {
    seasonal: Boolean(p.seasonal),
    storageNote: p.storageNote ?? '',
    minOrder: p.minOrder ? String(p.minOrder) : '',
  }
}

/**
 * Optional details a farmer can add to a listing: a "Seasonal" tag, how
 * long it keeps, and a minimum order. Only "How long it keeps" is text
 * customers read, so only it sends an approved listing back for review.
 */
export default function ProductDetailsFields({
  value,
  unit,
  onChange,
}: {
  value: ProductDetails
  unit: string
  onChange: (next: ProductDetails) => void
}) {
  const step = unitStep(unit)
  const set = (patch: Partial<ProductDetails>) => onChange({ ...value, ...patch })

  return (
    <fieldset className="rounded-lg border border-gray-200 bg-white/60 px-4 py-3 space-y-4">
      <legend className="px-1 text-sm font-medium text-gray-700">
        More details <span className="text-gray-500 font-normal">(all optional)</span>
      </legend>

      <label className="flex items-start gap-2.5 text-sm text-gray-700 cursor-pointer">
        <input
          type="checkbox"
          checked={value.seasonal}
          onChange={(e) => set({ seasonal: e.target.checked })}
          className="mt-0.5 h-4 w-4 accent-paddy"
        />
        <span>
          <span className="font-medium">Seasonal</span>
          <span className="block text-xs text-gray-500">Shows a &quot;Seasonal&quot; tag: only around in its season.</span>
        </span>
      </label>

      <div>
        <label htmlFor="minOrder" className="block text-sm font-medium text-gray-700 mb-1">
          Minimum order (in {unit || 'units'})
        </label>
        <input
          id="minOrder"
          type="text"
          inputMode={step < 1 ? 'decimal' : 'numeric'}
          autoComplete="off"
          value={value.minOrder}
          onChange={(e) => set({ minOrder: numericText(e.target.value, step < 1) })}
          placeholder={step < 1 ? `e.g. 1 (leave blank for ${step})` : 'e.g. 5 (leave blank for 1)'}
          className="w-full max-w-[14rem] px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy"
        />
        <p className="text-xs text-gray-500 mt-1">The least a customer can order. Leave blank to allow any amount.</p>
      </div>

      <div>
        <label htmlFor="storageNote" className="block text-sm font-medium text-gray-700 mb-1">How long it keeps</label>
        <textarea
          id="storageNote"
          value={value.storageNote}
          onChange={(e) => set({ storageNote: e.target.value })}
          maxLength={MAX.storageNote}
          rows={2}
          placeholder="e.g. 3 to 5 days in the fridge. Keep out of the sun."
          className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy resize-none"
        />
        <p className="text-xs text-gray-500 mt-1">
          Shown on the product page so customers know when to use it. {value.storageNote.length} of {MAX.storageNote} characters.
        </p>
      </div>
    </fieldset>
  )
}
