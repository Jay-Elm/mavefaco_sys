'use client'

import { useEffect, useState } from 'react'
import { CheckCircle, Loader2, Tractor } from 'lucide-react'

const INPUT = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy'

/**
 * The farmer's public profile: where the farm is and a short note about
 * it, shown to customers on the Farmers page and the farmer's own page.
 */
export default function FarmProfileSection({ token }: { token: string | null }) {
  const [location, setLocation] = useState('')
  const [about, setAbout] = useState('')
  const [deliveryMinimum, setDeliveryMinimum] = useState('')
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    if (!token) return
    fetch('/api/users/me', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) {
          setLocation(d.farmLocation ?? '')
          setAbout(d.farmAbout ?? '')
          setDeliveryMinimum(d.deliveryMinimum ? String(d.deliveryMinimum) : '')
        }
        setLoaded(true)
      })
      .catch(() => setLoaded(true))
  }, [token])

  async function save(e: React.FormEvent) {
    e.preventDefault()
    if (!token) return
    setError('')
    setSaved(false)
    setSaving(true)
    try {
      const res = await fetch('/api/users/me/farm', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ location, about, deliveryMinimum: deliveryMinimum.trim() }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error ?? 'Could not save'); return }
      setLocation(data.farmLocation ?? '')
      setAbout(data.farmAbout ?? '')
      setDeliveryMinimum(data.deliveryMinimum ? String(data.deliveryMinimum) : '')
      setSaved(true)
    } catch {
      setError('Could not save. Please try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="border-t border-gray-200 pt-8">
      <div className="flex items-center gap-2 mb-1">
        <Tractor size={18} className="text-gray-600" />
        <h2 className="text-lg font-semibold text-soil">Your farm</h2>
      </div>
      <p className="text-sm text-gray-500 mb-4">Shown to customers on the Farmers page, your farmer page and your products. All are optional.</p>
      <form onSubmit={save} className="space-y-4">
        <label className="block text-sm font-medium text-gray-700">
          Farm location
          <input
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            maxLength={100}
            disabled={!loaded}
            placeholder="e.g. Buang, Tabaco City"
            className={`mt-1 font-normal ${INPUT}`}
          />
        </label>
        <label className="block text-sm font-medium text-gray-700">
          About your farm
          <textarea
            value={about}
            onChange={(e) => setAbout(e.target.value)}
            maxLength={500}
            rows={3}
            disabled={!loaded}
            placeholder="What you grow, how long you have farmed, how you grow it"
            className={`mt-1 font-normal ${INPUT}`}
          />
          <span className="mt-0.5 block text-xs font-normal text-gray-500 tabular">{about.length} of 500 characters</span>
        </label>
        <label className="block text-sm font-medium text-gray-700">
          Minimum order for delivery (₱)
          <input
            value={deliveryMinimum}
            onChange={(e) => setDeliveryMinimum(e.target.value.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1'))}
            inputMode="decimal"
            autoComplete="off"
            disabled={!loaded}
            placeholder="e.g. 300 (leave blank for no minimum)"
            className={`mt-1 font-normal max-w-[16rem] ${INPUT}`}
          />
          <span className="mt-0.5 block text-xs font-normal text-gray-500">
            A delivery order must come to at least this much. Pickup orders have no minimum.
          </span>
        </label>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        {saved && (
          <p className="flex items-center gap-2 text-sm text-paddy"><CheckCircle size={16} /> Farm details saved</p>
        )}
        <button
          type="submit"
          disabled={saving || !loaded}
          className="inline-flex items-center gap-2 px-5 py-2 bg-paddy text-white text-sm font-medium rounded-lg hover:bg-paddy-deep transition-colors disabled:opacity-60"
        >
          {saving && <Loader2 size={14} className="animate-spin" />}
          {saving ? 'Saving…' : 'Save Farm Details'}
        </button>
      </form>
    </div>
  )
}
