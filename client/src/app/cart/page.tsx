'use client'

import { useState, useEffect, useRef, useMemo, Suspense } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter, useSearchParams } from 'next/navigation'
import { Trash2, Plus, Minus, ShoppingCart, Package, ArrowLeft, Loader2, Wallet, MapPin, AlertTriangle, LogIn, UserPlus, X, Info, CheckCircle2 } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useCart } from '@/contexts/CartContext'
import { fmtQty, maxBuyable, unitStep } from '@/lib/units'
import { deliveryMinimumMessage, deliveryShortfall } from '@/lib/deliveryMinimum'
import { DELIVERY_AREA_TEXT } from '@/lib/deliveryArea'
import LocationPicker, { type SavedLocation } from '@/components/LocationPicker'
import { PAYMENT_METHOD_LABELS } from '@/lib/payment'

const DELIVERY_METHODS = [
  { value: 'pickup', label: 'Pickup' },
  { value: 'delivery', label: 'Delivery' },
]

// useSearchParams (?farmer= opens that farmer's cart) needs a Suspense boundary.
export default function CartPage() {
  return (
    <Suspense fallback={<div className="flex justify-center py-20"><Loader2 size={28} className="animate-spin text-paddy" /></div>}>
      <CartView />
    </Suspense>
  )
}

function CartView() {
  const { isAuthenticated, token } = useAuth()
  const { items: allItems, cartReady, removeItem, updateQuantity, clearFarmer, refreshStock } = useCart()
  const router = useRouter()
  const searchParams = useSearchParams()

  // One cart per farmer, in the order they were first added: each is checked
  // out as its own order, so the page shows one at a time, as tabs.
  const carts = useMemo(() => {
    const byFarmer = new Map<number, { farmerId: number; farmerName: string; items: typeof allItems }>()
    for (const item of allItems) {
      const cart = byFarmer.get(item.farmerId) ?? { farmerId: item.farmerId, farmerName: item.farmerName, items: [] }
      cart.items.push(item)
      byFarmer.set(item.farmerId, cart)
    }
    return [...byFarmer.values()]
  }, [allItems])
  const [chosenFarmer, setChosenFarmer] = useState<number | null>(() => Number(searchParams.get('farmer')) || null)
  const active = carts.find(c => c.farmerId === chosenFarmer) ?? carts[0]
  const items = useMemo(() => active?.items ?? [], [active])
  const totalAmount = items.reduce((sum, i) => sum + i.price * i.quantity, 0)
  // Set after an order is placed while other carts remain.
  const [placedNotice, setPlacedNotice] = useState<string | null>(null)
  const [placing, setPlacing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [paymentMethod, setPaymentMethod] = useState('cod')
  const [deliveryMethod, setDeliveryMethod] = useState('pickup')
  const [stockWarning, setStockWarning] = useState<string | null>(null)
  const [checkingStock, setCheckingStock] = useState(false)
  const stockChecked = useRef(false)
  // GCash only when this farmer has set it up (null while checking), and
  // the least a delivery order from them must come to.
  const [gcash, setGcash] = useState<{ farmerId: number; ok: boolean; deliveryMinimum: number | null } | null>(null)
  const [location, setLocation] = useState<SavedLocation | null>(null)
  const [picking, setPicking] = useState(false)
  const farmerId = active?.farmerId
  const gcashOk = gcash && gcash.farmerId === farmerId ? gcash.ok : null
  const deliveryMinimum = gcash && gcash.farmerId === farmerId ? gcash.deliveryMinimum : null

  useEffect(() => {
    if (!token || !farmerId) return
    fetch(`/api/orders/options?farmerId=${farmerId}`, { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => {
        setGcash({ farmerId, ok: Boolean(d.gcash), deliveryMinimum: typeof d.deliveryMinimum === 'number' ? d.deliveryMinimum : null })
        if (!d.gcash) setPaymentMethod(m => (m === 'gcash' ? 'cod' : m))
      })
      .catch(() => setGcash({ farmerId, ok: false, deliveryMinimum: null }))
  }, [token, farmerId])

  useEffect(() => {
    if (!token) return
    fetch('/api/users/me', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => { if (!d.error) setLocation(d) })
      .catch(() => {})
  }, [token])

  const hasSpot = location?.deliveryLat != null && Boolean(location?.deliveryAddress)
  // Below the farmer's delivery minimum: add more or choose Pickup.
  const deliveryShort = deliveryMethod === 'delivery' ? deliveryShortfall(deliveryMinimum, totalAmount) : 0
  const deliveryBlocked = deliveryMethod === 'delivery' && (!(hasSpot && location?.deliveryTown) || deliveryShort > 0)

  useEffect(() => {
    if (!cartReady || stockChecked.current || allItems.length === 0) return
    stockChecked.current = true
    setCheckingStock(true)
    refreshStock().then(({ removed, adjusted }) => {
      const parts: string[] = []
      if (removed.length > 0) parts.push(`${removed.join(', ')} ${removed.length === 1 ? 'is' : 'are'} no longer available and ${removed.length === 1 ? 'was' : 'were'} removed from your cart.`)
      if (adjusted.length > 0) parts.push(`Quantities for ${adjusted.join(', ')} were reduced to match available stock.`)
      if (parts.length > 0) setStockWarning(parts.join(' '))
    }).finally(() => setCheckingStock(false))
    // refreshStock changes identity every render; stockChecked keeps this to one run.
  }, [cartReady, allItems.length, refreshStock])

  async function handleCheckout() {
    if (!isAuthenticated) {
      router.push('/login')
      return
    }
    if (!active || items.length === 0) return

    setPlacing(true)
    setPlacedNotice(null)
    setError(null)

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          items: items.map(i => ({ productId: i.productId, quantity: i.quantity })),
          paymentMethod,
          deliveryMethod,
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        setError(data.error ?? 'Failed to place order')
        return
      }

      clearFarmer(active.farmerId)
      // Other farmers' carts stay; go on to the next one instead of leaving.
      if (carts.length > 1) {
        setChosenFarmer(carts.find(c => c.farmerId !== active.farmerId)?.farmerId ?? null)
        setPlacedNotice(`Order #${data.id} from ${active.farmerName} was placed.`)
        setError(null)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      } else {
        router.push('/customer/orders')
      }
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setPlacing(false)
    }
  }

  // Guests have no persistent cart (see CartContext) — items is always []
  // for them, so this is the only place to nudge them toward an account
  // rather than let it look identical to "you have a cart, it's just empty."
  if (!isAuthenticated) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <ShoppingCart size={56} className="text-gray-300 mx-auto mb-4" />
        <h1 className="font-display text-4xl font-bold text-soil mb-2">Log in to see your cart</h1>
        <p className="text-gray-500 mb-6">Your cart is tied to your account, so you&apos;ll need to sign in to add items and check out.</p>
        <div className="flex items-center justify-center gap-3 flex-wrap">
          <Link
            href="/login"
            className="inline-flex items-center gap-2 bg-paddy hover:bg-paddy-deep text-white font-semibold px-6 py-3 rounded-lg transition-colors text-sm"
          >
            <LogIn size={16} />
            Log In
          </Link>
          <Link
            href="/register"
            className="inline-flex items-center gap-2 border border-gray-300 hover:border-paddy text-gray-700 hover:text-paddy font-semibold px-6 py-3 rounded-lg transition-colors text-sm"
          >
            <UserPlus size={16} />
            Sign Up
          </Link>
        </div>
        <Link
          href="/products"
          className="inline-flex items-center gap-1.5 text-sm text-gray-500 hover:text-paddy transition-colors mt-6"
        >
          <ArrowLeft size={14} />
          Or keep browsing products
        </Link>
      </div>
    )
  }

  if (!active) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <ShoppingCart size={56} className="text-gray-300 mx-auto mb-4" />
        <h1 className="font-display text-4xl font-bold text-soil mb-2">Your cart is empty</h1>
        <p className="text-gray-500 mb-6">Browse our products and add something you like.</p>
        <Link
          href="/products"
          className="inline-flex items-center gap-2 bg-paddy hover:bg-paddy-deep text-white font-semibold px-6 py-3 rounded-lg transition-colors text-sm"
        >
          <ArrowLeft size={16} />
          Browse Products
        </Link>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto px-4 py-10">
      <div className="flex items-center justify-between mb-8">
        <h1 className="font-display text-4xl font-bold text-soil flex items-center gap-2">
          <ShoppingCart size={24} />
          Your Cart
        </h1>
        <button
          onClick={() => clearFarmer(active.farmerId)}
          className="text-sm text-red-500 hover:text-red-700 transition-colors"
        >
          Clear this cart
        </button>
      </div>

      {placedNotice && (
        <div role="status" className="mb-6 flex items-start gap-3 bg-shoot/40 border border-paddy/30 text-paddy-deep text-sm rounded-lg px-4 py-3">
          <CheckCircle2 size={16} className="flex-shrink-0 mt-0.5" />
          <p>{placedNotice} <Link href="/customer/orders" className="font-semibold underline">See My Orders</Link></p>
        </div>
      )}

      {/* One cart per farmer. Each is its own order, so it is checked out on its own. */}
      <div role="tablist" aria-label="Carts by farmer" className="mb-6 flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
        {carts.map((cart, i) => {
          const selected = cart.farmerId === active.farmerId
          return (
            <button
              key={cart.farmerId}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => { setChosenFarmer(cart.farmerId); setError(null) }}
              className={`shrink-0 text-left rounded-lg border px-4 py-2 transition-colors ${
                selected ? 'bg-paddy text-white border-paddy' : 'bg-white text-gray-700 border-gray-300 hover:border-paddy'
              }`}
            >
              <span className={`block text-[11px] font-semibold uppercase tracking-wide ${selected ? 'text-white/80' : 'text-gray-500'}`}>Cart {i + 1}</span>
              <span className="block text-sm font-semibold">{cart.farmerName} <span className="font-normal">({cart.items.length})</span></span>
            </button>
          )
        })}
      </div>
      {carts.length > 1 && (
        <p className="-mt-3 mb-6 text-xs text-gray-500 flex items-start gap-1">
          <Info size={12} className="shrink-0 mt-0.5" /> Each farmer&apos;s cart is a separate order. Place one, then the next.
        </p>
      )}

      {checkingStock && (
        <div className="mb-4 text-sm text-gray-500 flex items-center gap-2">
          <Loader2 size={14} className="animate-spin" />
          Checking stock availability…
        </div>
      )}

      {stockWarning && (
        <div className="mb-6 flex items-start gap-3 bg-amber-50 border border-amber-200 text-amber-800 text-sm rounded-lg px-4 py-3">
          <AlertTriangle size={16} className="flex-shrink-0 mt-0.5" />
          <p>{stockWarning}</p>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-8">
        {/* Item list */}
        <div className="lg:col-span-2 space-y-4">
          {items.map(item => (
            <div
              key={item.productId}
              className="bg-white border border-gray-200 rounded-card p-4 flex gap-4 shadow-sm"
            >
              <div className="w-20 h-20 rounded-lg bg-gray-100 flex-shrink-0 relative overflow-hidden flex items-center justify-center">
                {item.imageUrl ? (
                  <Image src={item.imageUrl} alt={item.name} fill unoptimized className="object-cover" />
                ) : (
                  <Package size={28} className="text-gray-300" />
                )}
              </div>

              <div className="flex-1 min-w-0">
                <p className="font-semibold text-soil truncate">{item.name}</p>
                <p className="text-sm text-gray-500 mt-0.5">₱{item.price.toFixed(2)} / {item.unit}</p>

                <div className="flex items-center gap-3 mt-3">
                  <div className="flex items-center border border-gray-200 rounded-lg overflow-hidden">
                    <button
                      aria-label={`Less ${item.name}`}
                      onClick={() => updateQuantity(item.productId, parseFloat((item.quantity - unitStep(item.unit)).toFixed(2)))}
                      className="px-2.5 py-1.5 hover:bg-gray-100 transition-colors text-gray-600 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Minus size={14} />
                    </button>
                    <span className="px-3 py-1.5 text-sm font-medium text-gray-800 border-x border-gray-200">
                      {fmtQty(item.quantity)}
                    </span>
                    <button
                      aria-label={`More ${item.name}`}
                      onClick={() => updateQuantity(item.productId, parseFloat((item.quantity + unitStep(item.unit)).toFixed(2)))}
                      disabled={item.quantity + unitStep(item.unit) > maxBuyable(item.stock, item.unit) + 1e-9}
                      className="px-2.5 py-1.5 hover:bg-gray-100 transition-colors text-gray-600 disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <Plus size={14} />
                    </button>
                  </div>
                  <span className="text-xs text-gray-500">
                    of {parseFloat(item.stock.toFixed(2))} {item.unit} available
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-end justify-between flex-shrink-0">
                <p className="font-bold text-paddy">₱{(item.price * item.quantity).toFixed(2)}</p>
                <button
                  onClick={() => removeItem(item.productId)}
                  className="text-gray-500 hover:text-red-500 transition-colors"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Order summary */}
        <div className="lg:col-span-1">
          <div className="bg-white border border-gray-200 rounded-card p-4 sm:p-6 shadow-sm sticky top-6 space-y-5">
            <div>
              <h2 className="font-display text-lg font-bold text-soil">Order Summary</h2>
              <p className="text-xs text-gray-500">From {active.farmerName}</p>
            </div>

            <div className="space-y-2 text-sm text-gray-600">
              {items.map(item => (
                <div key={item.productId} className="flex justify-between">
                  <span className="truncate pr-2">{item.name} × {parseFloat(item.quantity.toFixed(2))} {item.unit}</span>
                  <span className="font-medium text-gray-800 flex-shrink-0">
                    ₱{(item.price * item.quantity).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>

            <div className="border-t border-gray-200 pt-4">
              <div className="flex justify-between items-center">
                <span className="font-semibold text-soil">Total</span>
                <span className="text-xl font-bold text-paddy">₱{totalAmount.toFixed(2)}</span>
              </div>
            </div>

            {/* Payment method */}
            <div>
              <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 mb-1.5">
                <Wallet size={14} /> Payment Method
              </label>
              <select aria-label="Payment Method"
                value={paymentMethod}
                onChange={e => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-paddy"
              >
                <option value="cod">{PAYMENT_METHOD_LABELS.cod}</option>
                <option value="gcash" disabled={!gcashOk}>
                  {gcashOk === false ? 'GCash (unavailable)' : 'GCash'}
                </option>
              </select>
              {gcashOk === false && (
                <p className="mt-1.5 text-xs text-gray-500">GCash is unavailable: this farmer hasn&apos;t set up GCash.</p>
              )}
              {paymentMethod === 'gcash' && (
                <p className="mt-1.5 text-xs text-gray-600">
                  After you place the order, send the amount to the farmer&apos;s GCash and enter the reference number in My Orders.
                </p>
              )}
            </div>

            {/* Delivery method */}
            <div>
              <label className="flex items-center gap-1.5 text-sm font-medium text-gray-700 mb-1.5">
                <MapPin size={14} /> Delivery Method
              </label>
              <div className="grid grid-cols-2 gap-2">
                {DELIVERY_METHODS.map(m => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => setDeliveryMethod(m.value)}
                    className={`py-2 rounded-lg text-sm font-medium border transition-colors ${
                      deliveryMethod === m.value
                        ? 'bg-paddy text-white border-paddy'
                        : 'bg-white text-gray-600 border-gray-300 hover:border-paddy'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 flex items-start gap-1 text-xs text-gray-500">
                <Info size={12} className="shrink-0 mt-0.5" /> Delivery only within {DELIVERY_AREA_TEXT}.
                {deliveryMinimum ? <> {active.farmerName} delivers orders of ₱{deliveryMinimum.toFixed(2)} or more.</> : null}
              </p>

              {deliveryShort > 0 && deliveryMinimum && (
                <div role="alert" className="mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2.5 text-xs text-amber-900">
                  <AlertTriangle size={14} className="shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <p>{deliveryMinimumMessage(active.farmerName, deliveryMinimum, totalAmount)}</p>
                    <button type="button" onClick={() => setDeliveryMethod('pickup')} className="mt-1.5 font-medium text-paddy hover:underline">
                      Choose Pickup
                    </button>
                  </div>
                </div>
              )}

              {deliveryMethod === 'delivery' && (
                <div className={`mt-3 rounded-lg border px-3 py-2.5 text-xs ${hasSpot && !location?.deliveryTown ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-gray-200 bg-gray-50 text-gray-600'}`}>
                  {hasSpot ? (
                    <>
                      <p className="font-medium text-soil">{location?.deliveryTown ?? 'Outside the delivery area'}</p>
                      <p className="mt-0.5 break-words">{location?.deliveryAddress}</p>
                      {!location?.deliveryTown && <p className="mt-1">This spot is outside the area, so this order can only be picked up. Choose Pickup, or set a spot inside the area.</p>}
                    </>
                  ) : (
                    <p>Set where to deliver before placing the order.</p>
                  )}
                  <button type="button" onClick={() => setPicking(true)} className="mt-1.5 font-medium text-paddy hover:underline">
                    {hasSpot ? 'Change location' : 'Set delivery location'}
                  </button>
                </div>
              )}
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3">
                {error}
              </div>
            )}

            {!isAuthenticated && (
              <p className="text-xs text-gray-500 text-center">
                You must be logged in to place an order.
              </p>
            )}

            <button
              onClick={handleCheckout}
              disabled={placing || deliveryBlocked}
              className="w-full bg-paddy hover:bg-paddy-deep disabled:opacity-60 disabled:cursor-not-allowed text-white font-semibold py-3 rounded-lg transition-colors text-sm flex items-center justify-center gap-2"
            >
              {placing && <Loader2 size={16} className="animate-spin" />}
              {placing ? 'Placing Order…' : isAuthenticated ? 'Place Order' : 'Login to Checkout'}
            </button>

            <Link
              href="/products"
              className="block text-center text-sm text-gray-500 hover:text-paddy transition-colors"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      </div>

      {picking && (
        <div className="fixed inset-0 z-[60] flex items-end sm:items-center justify-center bg-black/40 p-0 sm:p-4" onClick={() => setPicking(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pick-title"
            className="w-full sm:max-w-xl max-h-[92vh] overflow-y-auto bg-white rounded-t-card sm:rounded-card shadow-xl p-4 sm:p-6"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-3">
              <h2 id="pick-title" className="font-display text-xl font-bold text-soil flex items-center gap-2"><MapPin size={18} /> Delivery location</h2>
              <button type="button" onClick={() => setPicking(false)} aria-label="Close" className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100"><X size={18} /></button>
            </div>
            <LocationPicker
              initial={location}
              token={token}
              saveLabel="Save and use this location"
              onSaved={loc => { setLocation(l => ({ ...l, ...loc })); setPicking(false) }}
            />
            <p className="mt-3 text-xs text-gray-500">Saved to your profile. Only the farmer of this order sees it.</p>
          </div>
        </div>
      )}
    </div>
  )
}
