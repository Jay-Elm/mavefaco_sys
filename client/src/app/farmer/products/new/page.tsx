'use client'

import { useEffect, useState, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { Loader2 } from 'lucide-react'
import ImageUploader from '@/components/ImageUploader'
import CropTypeSelect from '@/components/CropTypeSelect'
import ProductDetailsFields, { EMPTY_DETAILS, detailsBody, type ProductDetails } from '@/components/ProductDetailsFields'
import PriceReference from '@/components/market/PriceReference'
import SuggestionBanner from '@/components/SuggestionBanner'
import { suggestCategory, suggestUnit } from '@/lib/productSuggestions'
import { UNITS, numericText, unitStep } from '@/lib/units'

interface Category { id: number; name: string }

export default function NewProductPage() {
  const { token } = useAuth()
  const router = useRouter()
  const [categories, setCategories] = useState<Category[]>([])
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [suggestion, setSuggestion] = useState<Category | null>(null)
  const [suggestionDismissed, setSuggestionDismissed] = useState(false)
  const [unitSuggestion, setUnitSuggestion] = useState<string | null>(null)
  const [unitSuggestionDismissed, setUnitSuggestionDismissed] = useState(false)

  const [form, setForm] = useState({
    name: '', description: '', price: '', stock: '', unit: 'piece', categoryId: '', imageUrl: '', cropTypeId: '',
  })

  const [details, setDetails] = useState<ProductDetails>(EMPTY_DETAILS)

  useEffect(() => {
    fetch('/api/categories')
      .then((r) => r.json())
      .then((data) => Array.isArray(data) && setCategories(data))
  }, [])

  const runSuggestion = useCallback((name: string, cats: Category[]) => {
    setSuggestion(suggestCategory(name, cats))
    setSuggestionDismissed(false)
    setUnitSuggestion(suggestUnit(name))
    setUnitSuggestionDismissed(false)
  }, [])

  function handleChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    const { name } = e.target
    let { value } = e.target
    if (name === 'price') value = numericText(value, true)
    if (name === 'stock') value = numericText(value, unitStep(form.unit) < 1)
    setForm((prev) => ({ ...prev, [name]: value }))
    if (name === 'name') runSuggestion(value, categories)
    if (name === 'categoryId') { setSuggestion(null); setSuggestionDismissed(true) }
    if (name === 'unit') { setUnitSuggestion(null); setUnitSuggestionDismissed(true) }
  }

  function applySuggestion() {
    if (!suggestion) return
    setForm((prev) => ({ ...prev, categoryId: String(suggestion.id) }))
    setSuggestion(null); setSuggestionDismissed(true)
  }

  function applyUnitSuggestion() {
    if (!unitSuggestion) return
    setForm((prev) => ({ ...prev, unit: unitSuggestion }))
    setUnitSuggestion(null); setUnitSuggestionDismissed(true)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!token) return
    setError('')
    setSubmitting(true)
    try {
      const res = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          name: form.name.trim(),
          description: form.description.trim(),
          price: parseFloat(form.price),
          stock: parseFloat(form.stock),
          unit: form.unit.trim() || 'piece',
          categoryId: parseInt(form.categoryId, 10),
          imageUrl: form.imageUrl.trim() || null,
          cropTypeId: form.cropTypeId && form.cropTypeId !== 'none' ? Number(form.cropTypeId) : null,
          notACrop: form.cropTypeId === 'none',
          ...detailsBody(details),
        }),
      })
      const data = await res.json()
      if (!res.ok) { setError(data.error ?? 'Failed to create product'); return }
      router.push('/farmer/products')
    } catch {
      setError('Request failed')
    } finally {
      setSubmitting(false)
    }
  }

  const showSuggestion = suggestion !== null && !suggestionDismissed
  const showUnitSuggestion = unitSuggestion !== null && !unitSuggestionDismissed && unitSuggestion !== form.unit

  return (
    <div className="p-4 sm:p-8 max-w-xl">
      <h1 className="text-2xl font-bold text-soil mb-6">Add Product</h1>

      {error && <div className="mb-4 text-red-600 text-sm">{error}</div>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Name</label>
          <input aria-label="Name"
            name="name" value={form.name} onChange={handleChange} required
            placeholder="e.g. Pechay, Sweet Potato, Bangus"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Description <span className="text-gray-500">(optional)</span></label>
          <textarea aria-label="Description"
            name="description" value={form.description} onChange={handleChange} rows={3}
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy resize-none"
          />
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Unit</label>
            {showUnitSuggestion && (
              <SuggestionBanner label={unitSuggestion!} onApply={applyUnitSuggestion} onDismiss={() => { setUnitSuggestion(null); setUnitSuggestionDismissed(true) }} />
            )}
            <select aria-label="Unit"
              name="unit" value={form.unit} onChange={handleChange} required
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy bg-white"
            >
              {UNITS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Price per {form.unit || 'unit'} (₱)</label>
            <input aria-label="Price per unit (₱)"
              name="price" type="text" inputMode="decimal" autoComplete="off" placeholder="0.00" value={form.price} onChange={handleChange} required
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy"
            />
          </div>
        </div>

        {/* PSA farmgate prices for the crop, next to the price box. */}
        {form.cropTypeId !== 'none' && <PriceReference token={token} cropTypeId={form.cropTypeId} unit={form.unit} />}

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Stock (in {form.unit || 'units'})</label>
          <input aria-label="Stock"
            name="stock" type="text" inputMode={unitStep(form.unit) < 1 ? 'decimal' : 'numeric'} autoComplete="off" value={form.stock} onChange={handleChange} required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy"
          />
          <p className="text-xs text-gray-500 mt-1">
            {unitStep(form.unit) < 1
              ? `Customers can buy in steps of ${unitStep(form.unit)} ${form.unit}.`
              : `Sold in whole ${form.unit === 'piece' ? 'pieces' : 'numbers'}: customers can't buy part of a ${form.unit}.`}
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Category</label>
          {showSuggestion && (
            <SuggestionBanner label={suggestion!.name} onApply={applySuggestion} onDismiss={() => { setSuggestion(null); setSuggestionDismissed(true) }} />
          )}
          <select aria-label="Category"
            name="categoryId" value={form.categoryId} onChange={handleChange} required
            className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy"
          >
            <option value="">Select a category</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>

        <CropTypeSelect
          token={token}
          listingName={form.name}
          value={form.cropTypeId}
          onChange={(v) => setForm((prev) => ({ ...prev, cropTypeId: v }))}
        />

        <ProductDetailsFields value={details} unit={form.unit} onChange={setDetails} />

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Product Photo <span className="text-gray-500">(optional)</span></label>
          <ImageUploader value={form.imageUrl} onChange={(url) => setForm(prev => ({ ...prev, imageUrl: url }))} token={token} />
        </div>

        <div className="flex gap-3 pt-2">
          <button type="submit" disabled={submitting}
            className="inline-flex items-center gap-2 px-5 py-2 bg-paddy text-white text-sm font-medium rounded-lg hover:bg-paddy-deep transition-colors disabled:opacity-60"
          >
            {submitting && <Loader2 size={14} className="animate-spin" />}
            {submitting ? 'Saving…' : 'Create Product'}
          </button>
          <button type="button" onClick={() => router.back()}
            className="px-5 py-2 bg-white border border-gray-200 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors"
          >
            Cancel
          </button>
        </div>
      </form>
    </div>
  )
}
