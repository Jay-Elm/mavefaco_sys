'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ShoppingBag, ChevronDown, ChevronUp, Loader2, Package, X, CheckCheck, CalendarClock, Printer } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useDialog } from '@/contexts/DialogContext'
import { useLiveVersion } from '@/contexts/LiveUpdatesContext'
import GcashPayPanel from '@/components/GcashPayPanel'
import { refreshNavBadges } from '@/components/NavBadge'
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, type PaymentStatus } from '@/lib/payment'
import { fmtExpected } from '@/lib/orderUpdates'
import { orderStatusLabel } from '@/lib/orderStatus'

interface OrderItem {
  id: number
  quantity: number
  price: number
  product: { id: number; name: string; imageUrl: string | null; unit: string }
}

interface Order {
  id: number
  totalAmount: number
  status: string
  paymentMethod: string
  paymentStatus: string
  gcashReference: string | null
  refundReference: string | null
  deliveryMethod: string
  deliveryAddress: string | null
  deliveryTown: string | null
  /** The day the farmer expects it ready or delivered, "YYYY-MM-DD". */
  expectedOn: string | null
  createdAt: string
  /** Changed by the farmer or staff since My Orders was last opened. */
  updated: boolean
  farmer: { id: number; name: string } | null
  payTo: { name: string | null; number: string; qrUrl: string | null } | null
  items: OrderItem[]
}

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  confirmed: 'bg-blue-100 text-blue-800',
  shipped: 'bg-purple-100 text-purple-800',
  delivered: 'bg-shoot text-paddy-deep',
  cancelled: 'bg-red-100 text-red-700',
}

const DELIVERY_LABELS: Record<string, string> = {
  pickup: 'Pickup',
  delivery: 'Delivery',
}

export default function CustomerOrdersPage() {
  const { isAuthenticated, loading, token } = useAuth()
  const live = useLiveVersion()
  const dialog = useDialog()
  const router = useRouter()
  const [orders, setOrders] = useState<Order[]>([])
  const [fetching, setFetching] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Set<number>>(new Set())
  // Orders that came in marked "updated": they keep the mark while this page
  // is open, though opening the page clears the badge.
  const [updatedIds, setUpdatedIds] = useState<Set<number>>(new Set())
  const [actingId, setActingId] = useState<number | null>(null)
  const [actionError, setActionError] = useState<{ id: number; msg: string } | null>(null)
  // The customer's saved GCash details, to prefill the payment form.
  const [payer, setPayer] = useState({ name: '', number: '' })

  useEffect(() => {
    if (!token) return
    fetch('/api/users/me', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(d => setPayer({ name: d.gcashName ?? '', number: d.gcashNumber ?? '' }))
      .catch(() => {})
  }, [token])

  useEffect(() => {
    if (loading) return
    if (!isAuthenticated) { router.replace('/login'); return }
    fetch('/api/customer/orders', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data)) {
          setOrders(data)
          const fresh = (data as Order[]).filter(o => o.updated).map(o => o.id)
          if (fresh.length > 0) {
            setUpdatedIds(prev => new Set([...prev, ...fresh]))
            fetch('/api/customer/orders/seen', { method: 'POST', headers: { Authorization: `Bearer ${token}` } })
              .then(() => refreshNavBadges())
              .catch(() => {})
          }
        }
        else setError(data.error ?? 'Failed to load orders')
      })
      .catch(() => setError('Network error'))
      .finally(() => setFetching(false))
  }, [loading, isAuthenticated, token, router, live])

  function toggleExpand(id: number) {
    setExpanded(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function handleAction(orderId: number, status: string) {
    if (!token) return
    const paid = orders.find(o => o.id === orderId)?.paymentStatus === 'submitted'
    if (status === 'delivered' && !(await dialog.confirm({
      title: 'Did you receive this order?',
      message: 'Confirm only once you have the items. The order is then complete and you can review the products.',
      confirmLabel: 'Yes, I have it', cancelLabel: 'Not yet', tone: 'default',
    }))) return
    if (status === 'cancelled' && !(await dialog.confirm({
      title: 'Cancel this order?',
      message: paid
        ? 'This cannot be undone. The farmer will owe you a refund of your GCash payment.'
        : 'This cannot be undone.',
      confirmLabel: 'Cancel order', cancelLabel: 'Keep order', tone: 'danger',
    }))) return
    setActingId(orderId)
    setActionError(null)
    try {
      const res = await fetch(`/api/customer/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      })
      const data = await res.json()
      if (!res.ok) { setActionError({ id: orderId, msg: data.error }); return }
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, status: data.status } : o))
    } catch {
      setActionError({ id: orderId, msg: 'Request failed' })
    } finally {
      setActingId(null)
    }
  }

  if (loading || fetching) {
    return (
      <div className="flex items-center justify-center py-20 text-gray-500">
        <Loader2 size={28} className="animate-spin" />
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-10">
      <div className="flex items-center justify-between mb-8">
        <h1 className="font-display text-4xl font-bold text-soil flex items-center gap-2">
          <ShoppingBag size={24} />
          My Orders
        </h1>
        <Link href="/products" className="text-sm text-paddy hover:underline">
          Continue Shopping
        </Link>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-3 mb-6">
          {error}
        </div>
      )}

      {orders.length === 0 && !error && (
        <div className="text-center py-20">
          <Package size={48} className="text-gray-300 mx-auto mb-4" />
          <p className="text-gray-500 mb-4">You haven&apos;t placed any orders yet.</p>
          <Link
            href="/products"
            className="inline-flex items-center gap-2 bg-paddy hover:bg-paddy-deep text-white font-semibold px-6 py-3 rounded-lg transition-colors text-sm"
          >
            Browse Products
          </Link>
        </div>
      )}

      <div className="space-y-4">
        {orders.map(order => {
          const isOpen = expanded.has(order.id)
          const date = new Intl.DateTimeFormat('en-PH', {
            year: 'numeric', month: 'short', day: 'numeric',
            hour: '2-digit', minute: '2-digit',
          }).format(new Date(order.createdAt))

          return (
            <div key={order.id} className="bg-white border border-gray-200 rounded-card shadow-sm overflow-hidden">
              <button
                className="w-full flex items-center justify-between px-4 sm:px-6 py-4 hover:bg-gray-50 transition-colors"
                onClick={() => toggleExpand(order.id)}
              >
                <div className="flex items-center gap-4 text-left">
                  <div>
                    <p className="font-semibold text-soil text-sm flex items-center gap-1.5">
                      Order #{order.id}
                      {updatedIds.has(order.id) && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red-600">
                          <span className="w-2 h-2 rounded-full bg-red-500" aria-hidden="true" />Updated
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-gray-500 mt-0.5">{date}</p>
                  </div>
                  <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${STATUS_COLORS[order.status] ?? 'bg-gray-100 text-gray-700'}`}>
                    {orderStatusLabel(order.status, order.deliveryMethod)}
                  </span>
                  {order.paymentMethod === 'gcash' && ['unpaid', 'rejected'].includes(order.paymentStatus) && ['pending', 'confirmed'].includes(order.status) && (
                    <span className="max-sm:hidden text-xs font-semibold px-2.5 py-1 rounded-full bg-blue-100 text-blue-800">Pay by GCash</span>
                  )}
                  {order.paymentStatus === 'refund_due' && (
                    <span className="max-sm:hidden text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-800">Refund due</span>
                  )}
                  {order.expectedOn && ['pending', 'confirmed'].includes(order.status) && (
                    <span className="max-sm:hidden inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1 rounded-full bg-calamansi/30 text-soil">
                      <CalendarClock size={12} aria-hidden="true" />
                      {order.deliveryMethod === 'pickup' ? 'Ready' : 'Arrives'} {fmtExpected(order.expectedOn)}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3 flex-shrink-0 ml-4">
                  <span className="font-bold text-paddy">₱{order.totalAmount.toFixed(2)}</span>
                  {isOpen ? <ChevronUp size={16} className="text-gray-500" /> : <ChevronDown size={16} className="text-gray-500" />}
                </div>
              </button>

              {order.status === 'shipped' && (
                <div className="border-t border-paddy/15 bg-shoot/40 px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-paddy-deep">
                    {order.deliveryMethod === 'pickup'
                      ? 'Ready for pickup. Picked it up? Let the farmer know.'
                      : `On its way${order.expectedOn ? `, expected ${fmtExpected(order.expectedOn)}` : ''}. Got it? Let the farmer know.`}
                  </p>
                  <button
                    onClick={() => handleAction(order.id, 'delivered')}
                    disabled={actingId === order.id}
                    className="btn btn-primary text-sm px-4 py-2 disabled:opacity-40"
                  >
                    {actingId === order.id ? <Loader2 size={14} className="animate-spin" /> : <CheckCheck size={15} />}
                    Order Received
                  </button>
                  {actionError?.id === order.id && !isOpen && (
                    <p className="w-full text-xs text-red-600">{actionError.msg}</p>
                  )}
                </div>
              )}

              {isOpen && (
                <div className="border-t border-gray-100 px-4 sm:px-6 py-4 space-y-4">
                  {/* Items */}
                  <div className="space-y-2">
                    {order.items.map(item => (
                      <div key={item.id} className="flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/products/${item.product.id}`}
                            className="text-gray-800 hover:text-paddy font-medium transition-colors"
                          >
                            {item.product.name}
                          </Link>
                          <span className="text-gray-500">× {parseFloat(item.quantity.toFixed(2))} {item.product.unit}</span>
                        </div>
                        <span className="text-gray-700 font-medium">
                          ₱{(item.price * item.quantity).toFixed(2)}
                        </span>
                      </div>
                    ))}
                    <div className="border-t border-gray-100 pt-2 flex justify-between text-sm font-semibold text-soil">
                      <span>Total</span>
                      <span className="text-paddy">₱{order.totalAmount.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Payment + delivery info */}
                  <div className="grid grid-cols-2 gap-3 text-xs text-gray-500 bg-gray-50 rounded-lg px-4 py-3">
                    <div>
                      <p className="font-medium text-gray-700 mb-0.5">Payment</p>
                      <p>{PAYMENT_METHOD_LABELS[order.paymentMethod] ?? order.paymentMethod}</p>
                      {order.paymentMethod === 'gcash' && (
                        <p className="mt-0.5 text-gray-600">{PAYMENT_STATUS_LABELS[order.paymentStatus as PaymentStatus] ?? order.paymentStatus}</p>
                      )}
                    </div>
                    <div>
                      <p className="font-medium text-gray-700 mb-0.5">Fulfillment</p>
                      <p>{DELIVERY_LABELS[order.deliveryMethod] ?? order.deliveryMethod}{order.deliveryTown ? `, ${order.deliveryTown}` : ''}</p>
                      {order.deliveryAddress && <p className="mt-0.5 text-gray-600 break-words">{order.deliveryAddress}</p>}
                      {order.expectedOn && ['pending', 'confirmed', 'shipped'].includes(order.status) && (
                        <p className="mt-0.5 font-medium text-soil">
                          {order.deliveryMethod === 'pickup' ? 'Ready for pickup on' : 'Expected to arrive on'} {fmtExpected(order.expectedOn)}
                        </p>
                      )}
                    </div>
                  </div>

                  {order.paymentMethod === 'gcash' && (
                    <GcashPayPanel
                      order={order}
                      token={token}
                      payer={payer}
                      onChanged={(paymentStatus, gcashReference, receiptUrl) =>
                        setOrders(prev => prev.map(o => (o.id === order.id ? { ...o, paymentStatus, gcashReference, receiptUrl } : o)))
                      }
                    />
                  )}

                  {/* Customer actions */}
                  {actionError?.id === order.id && (
                    <p className="text-xs text-red-600">{actionError.msg}</p>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    {order.status === 'pending' && (
                      <button
                        onClick={() => handleAction(order.id, 'cancelled')}
                        disabled={actingId === order.id}
                        className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg bg-red-100 text-red-700 hover:bg-red-200 transition-colors disabled:opacity-40"
                      >
                        {actingId === order.id
                          ? <Loader2 size={12} className="animate-spin" />
                          : <X size={12} />}
                        Cancel Order
                      </button>
                    )}
                    <Link
                      href={`/orders/${order.id}/receipt`}
                      target="_blank"
                      className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border border-gray-200 text-gray-700 hover:bg-gray-50 transition-colors"
                    >
                      <Printer size={12} aria-hidden="true" />
                      Receipt
                    </Link>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
