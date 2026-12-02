'use client'

import { useState } from 'react'
import { CalendarClock, Loader2 } from 'lucide-react'
import { addDays, todayPH } from '@/lib/planting'
import { fmtExpected } from '@/lib/orderUpdates'

/**
 * The farmer sets the day they expect an order to be ready for pickup or
 * delivered (PUT /api/farmer/orders/[id]/expected). Shown while the order
 * is pending or accepted; the customer gets an order update.
 */
export default function ExpectedDateBox({
  order,
  token,
  note,
  onSaved,
}: {
  order: { id: number; deliveryMethod: string; expectedOn: string | null }
  token: string | null
  /** The farmer's note for the customer, sent with this update. */
  note?: string
  onSaved: (expectedOn: string | null) => void
}) {
  const [value, setValue] = useState(order.expectedOn ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const today = todayPH()
  const pickup = order.deliveryMethod === 'pickup'
  const label = pickup ? 'Ready for pickup on' : 'Delivered by'

  async function save(date: string | null) {
    if (!token) return
    setSaving(true)
    setError('')
    try {
      const res = await fetch(`/api/farmer/orders/${order.id}/expected`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ date, note }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error ?? 'Could not save the date'); return }
      setValue(data.expectedOn ?? '')
      onSaved(data.expectedOn)
    } catch {
      setError('Request failed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="md:col-span-2 rounded-lg bg-white/80 border border-paddy/15 px-4 py-3">
      <label htmlFor={`expected-${order.id}`} className="text-xs font-semibold text-paddy-deep flex items-center gap-1.5">
        <CalendarClock size={13} aria-hidden="true" /> {label} <span className="font-normal text-gray-500">(optional)</span>
      </label>
      <div className="mt-1 flex flex-wrap items-center gap-2">
        <input
          id={`expected-${order.id}`}
          type="date"
          min={today}
          max={addDays(today, 60)}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          className="px-3 py-1.5 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-paddy"
        />
        <button
          type="button"
          onClick={() => save(value || null)}
          disabled={saving || !value || value === order.expectedOn}
          className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg bg-paddy text-white hover:bg-paddy-deep disabled:opacity-40"
        >
          {saving && <Loader2 size={12} className="animate-spin" />} Save date
        </button>
        {order.expectedOn && (
          <button
            type="button"
            onClick={() => save(null)}
            disabled={saving}
            className="text-xs font-medium px-3 py-2 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 disabled:opacity-40"
          >
            Remove date
          </button>
        )}
      </div>
      <p className="mt-1 text-xs text-gray-500">
        {order.expectedOn
          ? `The customer was told ${fmtExpected(order.expectedOn)}. Changing it sends them an update.`
          : 'The customer gets a message with the date, and sees it in My Orders and on the receipt.'}
      </p>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
    </div>
  )
}
