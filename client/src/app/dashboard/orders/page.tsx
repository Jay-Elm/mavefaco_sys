'use client'

import React, { useEffect, useState, useMemo } from 'react'
import { useAuth } from '@/contexts/AuthContext'
import { Loader2, ShoppingCart, AlertTriangle, Search, ChevronUp, ChevronDown, ChevronsUpDown, Download, Printer } from 'lucide-react'
import { downloadCSV } from '@/lib/csv'
import { useDialog } from '@/contexts/DialogContext'
import { useLiveVersion } from '@/contexts/LiveUpdatesContext'
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, REFUND_OVERDUE_DAYS, refundDaysWaiting, type PaymentStatus } from '@/lib/payment'
import { periodOptions, phMonthKey } from '@/lib/period'
import { nextOrderStatuses, orderActionLabel, orderStatusLabel } from '@/lib/orderStatus'
import Pager, { usePaged } from '@/components/Pager'

interface OrderRow {
  id: number
  status: string
  totalAmount: number
  createdAt: string
  paymentMethod: string
  paymentStatus: string
  deliveryMethod: string
  deliveryTown: string | null
  refundDueAt: string | null
  customer: { id: number; name: string; email: string }
  farmer: { id: number; name: string; email: string } | null
  items: { id: number; quantity: number; price: number; product: { id: number; name: string; unit: string } }[]
}

const STATUSES = ['pending', 'confirmed', 'shipped', 'delivered', 'cancelled']
// Not an order status: GCash orders cancelled after payment whose refund the
// farmer hasn't marked sent yet (paymentStatus "refund_due").
const REFUND_DUE = 'refund_due'

const days = (n: number) => (n === 0 ? 'today' : n === 1 ? '1 day' : `${n} days`)

/** "Refund due" pill: amber while fresh, red once overdue. */
function RefundDuePill({ since }: { since: string | null }) {
  const waited = since ? refundDaysWaiting(since) : null
  const overdue = waited !== null && waited >= REFUND_OVERDUE_DAYS
  return (
    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${overdue ? 'bg-red-100 text-red-800' : 'bg-amber-100 text-amber-800'}`}
      title="The farmer has not marked the GCash refund sent yet">
      Refund due{waited !== null && waited > 0 ? ` · ${days(waited)}` : ''}
    </span>
  )
}

const ACTION_STYLES: Record<string, string> = {
  confirmed: 'bg-blue-100 text-blue-700 hover:bg-blue-200',
  shipped: 'bg-purple-100 text-purple-700 hover:bg-purple-200',
  delivered: 'bg-shoot text-paddy hover:bg-shoot',
  cancelled: 'bg-red-100 text-red-700 hover:bg-red-200',
}

// What a manager can do next (an admin instead gets a free status select), worded for delivery or pickup (src/lib/orderStatus.ts).
const actionsFor = (order: { status: string; deliveryMethod: string }) =>
  nextOrderStatuses(order.status, order.deliveryMethod, true).map((next) => ({
    next,
    label: orderActionLabel(next, order.deliveryMethod, true),
    style: ACTION_STYLES[next],
  }))

const STATUS_COLORS: Record<string, string> = {
  pending:   'bg-yellow-100 text-yellow-800',
  confirmed: 'bg-blue-100 text-blue-800',
  shipped:   'bg-purple-100 text-purple-800',
  delivered: 'bg-shoot text-paddy-deep',
  cancelled: 'bg-red-100 text-red-800',
}

type SortKey = 'id' | 'totalAmount' | 'createdAt' | 'items'
type SortDir = 'asc' | 'desc'

function SortIcon({ col, sortKey, sortDir }: { col: SortKey; sortKey: SortKey; sortDir: SortDir }) {
  if (col !== sortKey) return <ChevronsUpDown size={13} className="text-gray-300 inline ml-1" />
  return sortDir === 'asc'
    ? <ChevronUp size={13} className="text-gray-600 inline ml-1" />
    : <ChevronDown size={13} className="text-gray-600 inline ml-1" />
}

export default function OrdersPage() {
  const { token, user } = useAuth()
  const live = useLiveVersion()
  const dialog = useDialog()
  const isManager = user?.role === 'manager'
  const [orders, setOrders]     = useState<OrderRow[]>([])
  const [loading, setLoading]   = useState(true)
  const [error, setError]       = useState('')
  const [updatingId, setUpdatingId] = useState<number | null>(null)
  const [updateError, setUpdateError] = useState<{ id: number; msg: string } | null>(null)
  const [expanded, setExpanded] = useState<number | null>(null)

  const [search, setSearch]           = useState('')
  const [filterStatus, setFilterStatus] = useState('')
  // "" = any time; a year ("2026") or a month ("2026-11"), Philippine time.
  const [filterPeriod, setFilterPeriod] = useState('')
  const [sortKey, setSortKey]         = useState<SortKey>('createdAt')
  const [sortDir, setSortDir]         = useState<SortDir>('desc')

  useEffect(() => {
    if (!token) return
    fetch('/api/admin/orders', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((data) => {
        if (data.error) setError(data.error)
        else setOrders(data)
      })
      .catch(() => setError('Failed to load orders'))
      .finally(() => setLoading(false))
  }, [token, live])

  const displayed = useMemo(() => {
    let list = [...orders]

    if (search.trim()) {
      const q = search.trim().toLowerCase()
      list = list.filter(
        (o) =>
          o.customer.name.toLowerCase().includes(q) ||
          o.customer.email.toLowerCase().includes(q) ||
          (o.farmer?.name.toLowerCase().includes(q) ?? false) ||
          String(o.id).includes(q)
      )
    }
    if (filterStatus === REFUND_DUE) list = list.filter((o) => o.paymentStatus === REFUND_DUE)
    else if (filterStatus) list = list.filter((o) => o.status === filterStatus)
    if (filterPeriod) list = list.filter((o) => phMonthKey(new Date(o.createdAt)).startsWith(filterPeriod))

    list.sort((a, b) => {
      let diff = 0
      if (sortKey === 'id')          diff = a.id - b.id
      if (sortKey === 'totalAmount') diff = a.totalAmount - b.totalAmount
      if (sortKey === 'createdAt')   diff = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
      if (sortKey === 'items')       diff = a.items.length - b.items.length
      return sortDir === 'asc' ? diff : -diff
    })

    return list
  }, [orders, search, filterStatus, filterPeriod, sortKey, sortDir])
  // A page at a time; a new search, filter or sort starts again from page 1.
  const { pageItems, pager } = usePaged(displayed, JSON.stringify([search, filterStatus, filterPeriod, sortKey, sortDir]))

  // Refunds farmers still owe, oldest first, for the heads-up at the top.
  const refundsDue = useMemo(
    () => orders
      .filter((o) => o.paymentStatus === REFUND_DUE)
      .sort((a, b) => new Date(a.refundDueAt ?? a.createdAt).getTime() - new Date(b.refundDueAt ?? b.createdAt).getTime()),
    [orders],
  )
  const overdueCount = refundsDue.filter((o) => o.refundDueAt && refundDaysWaiting(o.refundDueAt) >= REFUND_OVERDUE_DAYS).length

  const periods = useMemo(() => periodOptions(orders.map((o) => phMonthKey(new Date(o.createdAt)))), [orders])

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    else { setSortKey(key); setSortDir('asc') }
  }

  async function handleStatusChange(orderId: number, status: string) {
    if (!token) return
    if (status === 'cancelled' && !(await dialog.confirm({ title: 'Cancel this order?', message: 'This cannot be undone.', confirmLabel: 'Cancel order', cancelLabel: 'Keep order', tone: 'danger' }))) return
    setUpdatingId(orderId)
    setUpdateError(null)
    try {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status }),
      })
      const data = await res.json()
      if (!res.ok) { setUpdateError({ id: orderId, msg: data.error ?? 'Failed to update order' }); return }
      setOrders((prev) => prev.map((o) => (o.id === orderId ? { ...o, status } : o)))
    } catch {
      setUpdateError({ id: orderId, msg: 'Request failed' })
    } finally {
      setUpdatingId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        <Loader2 size={28} className="animate-spin" />
      </div>
    )
  }

  const activeFilters = search || filterStatus || filterPeriod

  return (
    <div className="p-4 sm:p-8">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-bold text-soil">Orders</h1>
        <span className="text-sm text-gray-500">{orders.length} total</span>
      </div>

      {refundsDue.length > 0 && (
        <div role="status" className={`mb-5 rounded-lg border p-4 ${overdueCount > 0 ? 'border-red-200 bg-red-50' : 'border-amber-200 bg-amber-50'}`}>
          <div className="flex flex-wrap items-start gap-3">
            <AlertTriangle size={18} className={`mt-0.5 shrink-0 ${overdueCount > 0 ? 'text-red-600' : 'text-amber-600'}`} aria-hidden="true" />
            <div className="flex-1 min-w-56">
              <p className={`font-semibold ${overdueCount > 0 ? 'text-red-800' : 'text-amber-900'}`}>
                {refundsDue.length === 1 ? '1 GCash refund is due' : `${refundsDue.length} GCash refunds are due`}
                {overdueCount > 0 && `, ${overdueCount} waiting ${REFUND_OVERDUE_DAYS} days or more`}
              </p>
              <p className="text-sm text-gray-700 mt-0.5">
                These orders were cancelled after the customer paid by GCash. The farmer must send the money back and mark the refund sent. Follow up with any farmer who hasn&apos;t.
              </p>
              <ul className="mt-2 space-y-1 text-sm">
                {refundsDue.slice(0, 5).map((o) => {
                  const waited = o.refundDueAt ? refundDaysWaiting(o.refundDueAt) : null
                  const overdue = waited !== null && waited >= REFUND_OVERDUE_DAYS
                  return (
                    <li key={o.id} className="flex flex-wrap items-center gap-x-2 text-gray-700">
                      <span className="font-mono text-gray-500">#{o.id}</span>
                      <span className="font-semibold text-paddy">₱{o.totalAmount.toFixed(2)}</span>
                      <span>to {o.customer.name}</span>
                      <span className="text-gray-400">·</span>
                      <span>farmer {o.farmer ? <>{o.farmer.name} <span className="text-gray-500">({o.farmer.email})</span></> : 'unknown'}</span>
                      {waited !== null && (
                        <span className={overdue ? 'font-semibold text-red-700' : 'text-gray-500'}>
                          · {waited === 0 ? 'due since today' : `waiting ${days(waited)}`}{overdue ? ' (overdue)' : ''}
                        </span>
                      )}
                    </li>
                  )
                })}
              </ul>
              {refundsDue.length > 5 && <p className="mt-1 text-xs text-gray-500">and {refundsDue.length - 5} more</p>}
            </div>
            {filterStatus !== REFUND_DUE && (
              <button onClick={() => setFilterStatus(REFUND_DUE)}
                className="shrink-0 text-sm font-medium px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-soil hover:bg-gray-50">
                Show refunds due
              </button>
            )}
          </div>
        </div>
      )}

      {/* Filters toolbar */}
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <div className="relative basis-full sm:basis-0 flex-1 sm:min-w-48">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-500 pointer-events-none" />
          <input aria-label="Search by customer, farmer or order ID"
            type="text"
            placeholder="Search by customer, farmer or order ID…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-8 pr-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-paddy"
          />
        </div>

        <select
          aria-label="Filter by status"
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-paddy capitalize"
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s} className="capitalize">{s}</option>
          ))}
          <option value={REFUND_DUE}>Refund due (GCash)</option>
        </select>

        <select
          aria-label="Filter by month"
          value={filterPeriod}
          onChange={(e) => setFilterPeriod(e.target.value)}
          className="px-3 py-2 text-sm border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-paddy"
        >
          <option value="">Any time</option>
          {periods.map((p) => (
            <option key={p.key} value={p.key}>{p.label}</option>
          ))}
        </select>

        {activeFilters && (
          <button
            onClick={() => { setSearch(''); setFilterStatus(''); setFilterPeriod('') }}
            className="text-xs text-gray-500 hover:text-gray-700 underline"
          >
            Clear filters
          </button>
        )}

        <span className="ml-auto text-xs text-gray-500">
          {displayed.length} of {orders.length} orders
        </span>
        <button
          onClick={() => downloadCSV(
            'orders.csv',
            ['Order ID', 'Customer', 'Email', 'Total (PHP)', 'Status', 'Items', 'Date'],
            displayed.map((o) => [
              o.id, o.customer.name, o.customer.email,
              o.totalAmount.toFixed(2), o.status, o.items.length,
              new Date(o.createdAt).toLocaleDateString('en-PH'),
            ])
          )}
          className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg px-3 py-1.5 transition-colors shrink-0"
        >
          <Download size={12} /> Export CSV
        </button>
      </div>

      {error && <div className="mb-4 text-red-600 text-sm">{error}</div>}

      <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[560px]">
          <thead className="bg-gray-50 border-b border-gray-200">
            <tr>
              <th
                className="px-5 py-3 text-left font-medium text-gray-500 cursor-pointer select-none hover:text-gray-700"
                onClick={() => toggleSort('id')}
              >
                Order ID <SortIcon col="id" sortKey={sortKey} sortDir={sortDir} />
              </th>
              <th className="px-5 py-3 text-left font-medium text-gray-500">Customer</th>
              <th
                className="px-5 py-3 text-right font-medium text-gray-500 cursor-pointer select-none hover:text-gray-700"
                onClick={() => toggleSort('totalAmount')}
              >
                Total <SortIcon col="totalAmount" sortKey={sortKey} sortDir={sortDir} />
              </th>
              <th className="px-5 py-3 text-center font-medium text-gray-500">Status</th>
              <th
                className="px-5 py-3 text-left font-medium text-gray-500 cursor-pointer select-none hover:text-gray-700"
                onClick={() => toggleSort('createdAt')}
              >
                Date <SortIcon col="createdAt" sortKey={sortKey} sortDir={sortDir} />
              </th>
              <th
                className="px-5 py-3 text-center font-medium text-gray-500 cursor-pointer select-none hover:text-gray-700"
                onClick={() => toggleSort('items')}
              >
                Items <SortIcon col="items" sortKey={sortKey} sortDir={sortDir} />
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {displayed.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-12 text-gray-500">
                  <ShoppingCart size={32} className="mx-auto mb-2" />
                  {orders.length === 0 ? 'No orders yet' : 'No orders match your filters'}
                </td>
              </tr>
            ) : (
              pageItems.map((order) => (
                <React.Fragment key={order.id}>
                  {updateError?.id === order.id && (
                    <tr className="bg-red-50">
                      <td colSpan={6} className="px-5 py-2">
                        <span className="flex items-center gap-2 text-xs text-red-700">
                          <AlertTriangle size={13} />
                          {updateError.msg}
                          <button onClick={() => setUpdateError(null)} className="ml-auto text-red-500 hover:text-red-700 underline">Dismiss</button>
                        </span>
                      </td>
                    </tr>
                  )}
                  <tr
                    className="hover:bg-gray-50 transition-colors cursor-pointer"
                    onClick={() => setExpanded(expanded === order.id ? null : order.id)}
                  >
                    <td className="px-5 py-3 font-mono text-gray-500">#{order.id}</td>
                    <td className="px-5 py-3">
                      <p className="font-medium text-soil">{order.customer.name}</p>
                      <p className="text-xs text-gray-500">{order.customer.email}</p>
                    </td>
                    <td className="px-5 py-3 text-right font-semibold text-paddy">
                      ₱{order.totalAmount.toFixed(2)}
                    </td>
                    <td className="px-5 py-3 text-center" onClick={(e) => e.stopPropagation()}>
                      {isManager ? (
                        <div className="flex items-center justify-center gap-1 flex-wrap">
                          {updatingId === order.id && (
                            <Loader2 size={12} className="animate-spin text-gray-500" />
                          )}
                          <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLORS[order.status] ?? 'bg-gray-100 text-gray-600'}`}>
                            {orderStatusLabel(order.status, order.deliveryMethod)}
                          </span>
                          {order.paymentStatus === REFUND_DUE && <RefundDuePill since={order.refundDueAt} />}
                          {actionsFor(order).map((action) => (
                            <button
                              key={action.next}
                              onClick={() => handleStatusChange(order.id, action.next)}
                              disabled={updatingId === order.id}
                              className={`text-xs font-medium px-2 py-1 rounded-lg transition-colors disabled:opacity-40 ${action.style}`}
                            >
                              {action.label}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-1 flex-wrap">
                          {updatingId === order.id && (
                            <Loader2 size={12} className="animate-spin text-gray-500" />
                          )}
                          <select
                            aria-label={`Status of order #${order.id}`}
                            value={order.status}
                            onChange={(e) => handleStatusChange(order.id, e.target.value)}
                            disabled={updatingId === order.id}
                            className={`text-xs font-medium px-2 py-1 rounded-full border-0 cursor-pointer capitalize ${STATUS_COLORS[order.status] ?? 'bg-gray-100 text-gray-600'}`}
                          >
                            {STATUSES.map((s) => (
                              <option key={s} value={s} className="bg-white text-soil">
                                {orderStatusLabel(s, order.deliveryMethod)}
                              </option>
                            ))}
                          </select>
                          {order.paymentStatus === REFUND_DUE && <RefundDuePill since={order.refundDueAt} />}
                        </div>
                      )}
                    </td>
                    <td className="px-5 py-3 text-gray-500">
                      {new Date(order.createdAt).toLocaleDateString('en-PH')}
                    </td>
                    <td className="px-5 py-3 text-center text-gray-600">
                      {order.items.length}
                    </td>
                  </tr>
                  {expanded === order.id && (
                    <tr className="bg-gray-50">
                      <td colSpan={6} className="px-10 py-3">
                        <p className="text-xs text-gray-600 mb-2">
                          <span className="font-semibold text-gray-500">Payment:</span> {PAYMENT_METHOD_LABELS[order.paymentMethod] ?? order.paymentMethod}
                          {order.paymentMethod === 'gcash' && <> ({PAYMENT_STATUS_LABELS[order.paymentStatus as PaymentStatus] ?? order.paymentStatus})</>}
                          <span className="mx-2 text-gray-300">·</span>
                          <span className="font-semibold text-gray-500">Farmer:</span> {order.farmer ? `${order.farmer.name} (${order.farmer.email})` : '—'}
                          <span className="mx-2 text-gray-300">·</span>
                          <span className="font-semibold text-gray-500">Fulfillment:</span> {order.deliveryMethod === 'delivery' ? `Delivery${order.deliveryTown ? ` to ${order.deliveryTown}` : ''}` : 'Pickup'}
                        </p>
                        <p className="text-xs font-semibold text-gray-500 mb-2">Order items:</p>
                        <div className="space-y-1">
                          {order.items.map((item) => (
                            <div key={item.id} className="flex justify-between text-xs text-gray-600">
                              <span>{item.product.name} × {parseFloat(item.quantity.toFixed(2))} {item.product.unit}</span>
                              <span>₱{(item.price * item.quantity).toFixed(2)}</span>
                            </div>
                          ))}
                        </div>
                        <a href={`/orders/${order.id}/receipt`} target="_blank" rel="noopener" className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-paddy hover:underline">
                          <Printer size={12} aria-hidden="true" /> Receipt
                        </a>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))
            )}
          </tbody>
        </table>
        </div>
      </div>
      <Pager {...pager} noun="orders" />
    </div>
  )
}
