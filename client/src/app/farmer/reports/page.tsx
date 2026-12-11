'use client'

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/contexts/AuthContext'
import { useLiveVersion } from '@/contexts/LiveUpdatesContext'
import { AlertTriangle, CalendarDays, CalendarRange, Coins, Download, Leaf, Loader2, Printer, ReceiptText, TrendingUp } from 'lucide-react'
import { downloadCSV } from '@/lib/csv'
import { isDayPeriod, periodLabel, periodOptions, phDayKey } from '@/lib/period'
import { PAYMENT_METHOD_LABELS } from '@/lib/payment'
import { orderStatusLabel } from '@/lib/orderStatus'
import Pager, { usePaged } from '@/components/Pager'
import PlantNowList from '@/components/market/PlantNowList'
import ForecastPanel from '@/components/market/ForecastPanel'
import type { MarketData } from '@/components/market/marketTypes'
import { EXPENSE_LABELS, fmtKg } from '@/components/cropDisplay'

/**
 * The farmer's own Reports (panel request): their sales by month or day,
 * what each product sold with every line on record, profit (sales minus
 * the expenses they record on plantings), crop demand (the monthly demand
 * forecast and what to plant now), and what the cooperative buys and is
 * about to harvest, without names. Other farmers' sales are never shown.
 */

type Bucket = { orders: number; transactions: number; revenue: number }
interface FarmerReport {
  period: string | null
  orderMonths: string[]
  summary: { revenue: number; transactions: number; ordersPlaced: number; expenses: number; profit: number }
  profitByCrop: { crop: string; sales: number; expenses: number; profit: number }[]
  expensesByCategory: { category: string; amount: number }[]
  ordersByStatus: { status: string; count: number }[]
  salesByMonth: ({ month: string } & Bucket)[]
  salesByDay: ({ day: string } & Bucket)[]
  productSales: { id: number; name: string; unit: string; category: string; unitsSold: number; revenue: number; transactions: number }[]
  lines: {
    orderId: number
    placedAt: string
    customer: string
    product: string
    quantity: number
    unit: string
    unitPrice: number
    lineTotal: number
    status: string
    paymentMethod: string
    deliveryMethod: string
  }[]
}

interface MarketReport {
  demand: { crop: string; category: string; unit: string; quantity: number; orders: number }[]
  supply: {
    today: string
    weeks: string[]
    crops: { cropType: { id: number; name: string }; weekly: { kg: number; farms: number; clash: boolean }[]; totalKg: number }[]
    withoutYield: number
  }
}

type Tab = 'sales' | 'products' | 'profit' | 'demand' | 'market'
const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: 'sales', label: 'My Sales', icon: TrendingUp },
  { id: 'products', label: 'Product Sales', icon: ReceiptText },
  { id: 'profit', label: 'Profit', icon: Coins },
  { id: 'demand', label: 'Crop Demand', icon: Leaf },
  { id: 'market', label: 'Market & Supply', icon: CalendarRange },
]

const peso = (n: number) => (n < 0 ? `−₱${Math.abs(n).toFixed(2)}` : `₱${n.toFixed(2)}`)
// One-hue ramp (light = little, dark = a lot), as on the staff Supply page.
const RAMP = ['#e3f1e8', '#bfe0ca', '#8fc6a0', '#5ea477', '#2e6649']
const INK_ON = ['text-soil', 'text-soil', 'text-soil', 'text-white', 'text-white']
const weekLabel = (start: string) =>
  new Date(`${start}T00:00:00Z`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const qty = (n: number) => parseFloat(n.toFixed(2)).toLocaleString('en-PH')
const monthLabel = (ym: string) =>
  new Date(`${ym}-01T00:00:00Z`).toLocaleDateString('en-PH', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const dayLabel = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })
const placedLabel = (iso: string) =>
  new Date(iso).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-yellow-400',
  confirmed: 'bg-blue-400',
  shipped: 'bg-purple-400',
  delivered: 'bg-paddy',
  cancelled: 'bg-red-400',
}

function Card({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-5">
      <p className="text-2xl font-bold text-soil break-all">{value}</p>
      <p className="text-sm font-medium text-gray-700 mt-0.5">{label}</p>
      <p className="text-xs text-gray-500 mt-0.5">{sub}</p>
    </div>
  )
}

function Section({ title, action, children }: { title: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-5 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-soil">{title}</h2>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  )
}

function CsvButton({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="inline-flex items-center gap-1.5 text-xs text-gray-600 hover:text-gray-800 border border-gray-300 rounded-lg px-3 py-1.5 transition-colors print:hidden">
      <Download size={12} /> Download CSV
    </button>
  )
}

export default function FarmerReportsPage() {
  const { token } = useAuth()
  const live = useLiveVersion()
  const [tab, setTab] = useState<Tab>('sales')
  // "" = all time; else a year, a month or a day.
  const [period, setPeriod] = useState('')
  const [data, setData] = useState<FarmerReport | null>(null)
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(true)
  const [today] = useState(() => phDayKey(new Date()))
  // The sales record shows completed sales unless asked for every order.
  const [allLines, setAllLines] = useState(false)
  const [market, setMarket] = useState<MarketData | null>(null)
  const [marketError, setMarketError] = useState('')
  const [forecastCrop, setForecastCrop] = useState<number | null>(null)
  const [marketReport, setMarketReport] = useState<MarketReport | null>(null)
  const [marketReportError, setMarketReportError] = useState('')

  useEffect(() => {
    if (!token) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRefreshing(true)
    fetch(`/api/farmer/reports${period ? `?period=${period}` : ''}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => (d.error ? setError(d.error) : (setError(''), setData(d))))
      .catch(() => setError('Could not load your report'))
      .finally(() => setRefreshing(false))
  }, [token, period, live])

  // Crop demand comes from the Market data, loaded when its tab is opened.
  useEffect(() => {
    if (!token || tab !== 'demand' || market) return
    fetch('/api/market', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => (d.error ? setMarketError(d.error) : setMarket(d)))
      .catch(() => setMarketError('Could not load crop demand'))
  }, [token, tab, market])

  // What the cooperative buys in the period, and the harvest calendar.
  useEffect(() => {
    if (!token || tab !== 'market') return
    fetch(`/api/farmer/reports/market${period ? `?period=${period}` : ''}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => (d.error ? setMarketReportError(d.error) : (setMarketReportError(''), setMarketReport(d))))
      .catch(() => setMarketReportError('Could not load the market report'))
  }, [token, tab, period, live])

  const lines = useMemo(() => (data?.lines ?? []).filter((l) => allLines || l.status === 'delivered'), [data, allLines])
  const { pageItems, pager } = usePaged(lines, JSON.stringify([period, allLines]))

  if (!data) {
    return error
      ? <div className="p-8 text-sm text-red-600">{error}</div>
      : <div className="flex items-center justify-center h-64 text-gray-500"><Loader2 size={28} className="animate-spin" /></div>
  }

  const { summary } = data
  const avg = summary.transactions > 0 ? summary.revenue / summary.transactions : 0
  const completion = summary.ordersPlaced > 0 ? (summary.transactions / summary.ordersPlaced) * 100 : 0
  const scope = data.period ? periodLabel(data.period) : 'all time'
  const fileScope = data.period ?? 'all-time'

  const daily = data.period !== null && data.period.length >= 7
  const breakdown = daily
    ? data.salesByDay.map((r) => ({ key: r.day, label: dayLabel(r.day), ...r }))
    : data.salesByMonth.map((r) => ({ key: r.month, label: monthLabel(r.month), ...r }))
  const maxRevenue = Math.max(0, ...breakdown.map((r) => r.revenue))
  const maxStatus = Math.max(0, ...data.ordersByStatus.map((s) => s.count))
  const maxProduct = Math.max(0, ...data.productSales.map((p) => p.revenue))

  const options = periodOptions(data.orderMonths)
  if (data.period && isDayPeriod(data.period)) options.unshift({ key: data.period, label: periodLabel(data.period) })

  return (
    <div className="p-4 sm:p-8">
      <div className="flex flex-wrap items-center gap-3 mb-2">
        <h1 className="text-2xl font-bold text-soil mr-auto">Reports</h1>
        {tab !== 'demand' && (
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <label className="inline-flex items-center gap-2 text-sm text-gray-600">
              <CalendarDays size={14} aria-hidden="true" />
              <span className="sr-only sm:not-sr-only">Period</span>
              <select
                value={period}
                onChange={(e) => setPeriod(e.target.value)}
                aria-label="Period"
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-soil bg-white focus:outline-none focus:ring-2 focus:ring-paddy"
              >
                <option value="">All time</option>
                {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
              </select>
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-gray-600">
              <span>or a day</span>
              <input
                type="date"
                value={isDayPeriod(period) ? period : ''}
                max={today}
                onChange={(e) => setPeriod(e.target.value)}
                aria-label="Day"
                className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-soil bg-white focus:outline-none focus:ring-2 focus:ring-paddy"
              />
            </label>
            {refreshing && <Loader2 size={16} className="animate-spin text-gray-400" aria-label="Loading" />}
            <button
              onClick={() => window.print()}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-gray-300 rounded-lg text-gray-600 bg-white hover:bg-gray-50 transition-colors"
            >
              <Printer size={14} /> Print
            </button>
          </div>
        )}
      </div>
      <p className="mb-5 text-sm text-gray-500">
        {tab === 'demand'
          ? 'Estimated demand per month for each crop, and which crops are best to plant now.'
          : <>Your own sales from <strong className="text-soil">{scope}</strong>. A transaction is a delivered order; revenue counts delivered orders only.</>}
      </p>
      {error && <p role="alert" className="-mt-3 mb-4 text-sm text-red-600">{error}</p>}

      <div className="overflow-x-auto mb-6 print:hidden">
        <div className="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              aria-pressed={tab === id}
              className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                tab === id ? 'bg-white text-soil shadow-sm' : 'text-gray-600 hover:text-gray-800'
              }`}
            >
              <Icon size={14} /> {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'sales' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <Card label="Revenue" value={peso(summary.revenue)} sub="from delivered orders" />
            <Card label="Transactions" value={summary.transactions.toLocaleString()} sub="delivered orders only" />
            <Card label="Orders Placed" value={summary.ordersPlaced.toLocaleString()} sub="cancelled included" />
            <Card label="Avg Transaction" value={peso(avg)} sub="revenue per transaction" />
            <Card label="Completion Rate" value={`${completion.toFixed(1)}%`} sub={`${summary.transactions} of ${summary.ordersPlaced} orders delivered`} />
          </div>

          <Section
            title={daily ? 'Daily Breakdown' : 'Monthly Breakdown'}
            action={
              <CsvButton onClick={() => downloadCSV(
                `my-sales-${daily ? 'daily' : 'monthly'}-${fileScope}.csv`,
                [daily ? 'Day' : 'Month', 'Orders Placed', 'Transactions', 'Revenue (PHP)'],
                breakdown.map((r) => [r.label, r.orders, r.transactions, r.revenue.toFixed(2)]),
              )} />
            }
          >
            {breakdown.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No orders in this period</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs text-gray-600">
                      <th className="pb-2 text-left font-semibold">{daily ? 'Day' : 'Month'}</th>
                      <th className="pb-2 text-center font-semibold">Orders</th>
                      <th className="pb-2 text-center font-semibold">Transactions</th>
                      <th className="pb-2 text-right font-semibold">Revenue</th>
                      <th className="pb-2 pl-4 text-left font-semibold w-1/3">Scale</th>
                    </tr>
                  </thead>
                  <tbody>
                    {breakdown.map((r) => (
                      <tr key={r.key} className="border-b border-gray-50">
                        <td className="py-2.5 text-gray-700">{r.label}</td>
                        <td className="py-2.5 text-center text-gray-600">{r.orders}</td>
                        <td className="py-2.5 text-center text-gray-600">{r.transactions}</td>
                        <td className="py-2.5 text-right font-semibold text-paddy tabular">{peso(r.revenue)}</td>
                        <td className="py-2.5 pl-4">
                          <div className="bg-gray-100 rounded-full h-3.5">
                            {r.revenue > 0 && <div className="bg-paddy h-3.5 rounded-full" style={{ width: `${Math.max((r.revenue / maxRevenue) * 100, 2)}%` }} />}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <Section title="My Order Record">
            {data.ordersByStatus.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No orders in this period</p>
            ) : (
              <div className="space-y-1">
                {data.ordersByStatus.map((s) => (
                  <div key={s.status} className="flex items-center gap-4 py-1.5">
                    <span className="w-28 text-sm text-gray-600 text-right shrink-0">{s.status === 'cancelled' ? 'Cancelled or rejected' : orderStatusLabel(s.status, 'delivery')}</span>
                    <div className="flex-1 bg-gray-100 rounded-full h-4">
                      <div className={`${STATUS_COLORS[s.status] ?? 'bg-gray-400'} h-4 rounded-full`} style={{ width: `${Math.max((s.count / maxStatus) * 100, 2)}%` }} />
                    </div>
                    <span className="w-10 text-sm font-semibold text-gray-800 text-right tabular">{s.count}</span>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </div>
      )}

      {tab === 'products' && (
        <div className="space-y-6">
          <Section
            title="Sales per Product"
            action={
              <CsvButton onClick={() => downloadCSV(
                `my-product-sales-${fileScope}.csv`,
                ['Product', 'Category', 'Unit', 'Quantity Sold', 'Transactions', 'Revenue (PHP)'],
                data.productSales.map((p) => [p.name, p.category, p.unit, qty(p.unitsSold), p.transactions, p.revenue.toFixed(2)]),
              )} />
            }
          >
            {data.productSales.length === 0 ? (
              <p className="text-center text-gray-500 py-6">You have no products yet. <Link href="/farmer/products/new" className="text-paddy hover:underline">Add one</Link>.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs text-gray-600">
                      <th className="pb-2 text-left font-semibold">Product</th>
                      <th className="pb-2 text-right font-semibold">Quantity sold</th>
                      <th className="pb-2 text-center font-semibold">Transactions</th>
                      <th className="pb-2 text-right font-semibold">Revenue</th>
                      <th className="pb-2 pl-4 text-left font-semibold w-1/4">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.productSales.map((p) => (
                      <tr key={p.id} className="border-b border-gray-50">
                        <td className="py-2.5"><span className="font-medium text-soil">{p.name}</span> <span className="text-xs text-gray-500">{p.category}</span></td>
                        <td className="py-2.5 text-right text-gray-700 tabular">{qty(p.unitsSold)} {p.unit}</td>
                        <td className="py-2.5 text-center text-gray-600">{p.transactions}</td>
                        <td className="py-2.5 text-right font-semibold text-paddy tabular">{peso(p.revenue)}</td>
                        <td className="py-2.5 pl-4">
                          <div className="bg-gray-100 rounded-full h-3.5">
                            {p.revenue > 0 && <div className="bg-paddy h-3.5 rounded-full" style={{ width: `${Math.max((p.revenue / maxProduct) * 100, 2)}%` }} />}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          <Section
            title="Record of Product Sales"
            action={
              <div className="flex flex-wrap items-center gap-3">
                <label className="inline-flex items-center gap-2 text-xs text-gray-600 print:hidden">
                  <input type="checkbox" checked={allLines} onChange={(e) => setAllLines(e.target.checked)} className="accent-paddy" />
                  Include orders not delivered
                </label>
                <CsvButton onClick={() => downloadCSV(
                  `my-sales-record-${fileScope}.csv`,
                  ['Order #', 'Placed (PH time)', 'Customer', 'Product', 'Quantity', 'Unit', 'Unit price (PHP)', 'Line total (PHP)', 'Order status', 'Payment', 'Pickup / delivery'],
                  lines.map((l) => [
                    l.orderId, placedLabel(l.placedAt), l.customer, l.product, qty(l.quantity), l.unit, l.unitPrice.toFixed(2), l.lineTotal.toFixed(2),
                    orderStatusLabel(l.status, l.deliveryMethod), PAYMENT_METHOD_LABELS[l.paymentMethod] ?? l.paymentMethod, l.deliveryMethod,
                  ]),
                )} />
              </div>
            }
          >
            {lines.length === 0 ? (
              <p className="text-center text-gray-500 py-6">{allLines ? 'No orders in this period' : 'No delivered sales in this period'}</p>
            ) : (
              <>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-sm">
                    <thead>
                      <tr className="border-b border-gray-100 text-xs text-gray-600">
                        <th className="pb-2 text-left font-semibold">Order</th>
                        <th className="pb-2 text-left font-semibold">Placed</th>
                        <th className="pb-2 text-left font-semibold">Customer</th>
                        <th className="pb-2 text-left font-semibold">Product</th>
                        <th className="pb-2 text-right font-semibold">Quantity</th>
                        <th className="pb-2 text-right font-semibold">Total</th>
                        <th className="pb-2 pl-4 text-left font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pageItems.map((l, i) => (
                        <tr key={`${l.orderId}-${l.product}-${i}`} className="border-b border-gray-50">
                          <td className="py-2 text-gray-700">#{l.orderId}</td>
                          <td className="py-2 text-gray-600 whitespace-nowrap">{placedLabel(l.placedAt)}</td>
                          <td className="py-2 text-gray-700">{l.customer}</td>
                          <td className="py-2 font-medium text-soil">{l.product}</td>
                          <td className="py-2 text-right text-gray-700 tabular whitespace-nowrap">{qty(l.quantity)} {l.unit} × {peso(l.unitPrice)}</td>
                          <td className="py-2 text-right font-semibold text-paddy tabular">{peso(l.lineTotal)}</td>
                          <td className="py-2 pl-4 text-gray-600">{orderStatusLabel(l.status, l.deliveryMethod)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pager {...pager} noun="sales" />
              </>
            )}
          </Section>
        </div>
      )}

      {tab === 'profit' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card label="Revenue" value={peso(summary.revenue)} sub="from delivered orders" />
            <Card label="Expenses" value={peso(summary.expenses)} sub="recorded on your plantings" />
            <Card label="Profit" value={peso(summary.profit)} sub="revenue minus expenses" />
          </div>
          <p className="text-sm text-gray-600 -mt-2">
            Record what you spend (seeds, fertilizer, labor...) on each planting in{' '}
            <Link href="/farmer/crops" className="font-medium text-paddy hover:underline">Crop Monitor</Link>. Expenses count by the date spent;
            sales by the date ordered.
          </p>

          <Section
            title="Profit per Crop"
            action={
              <CsvButton onClick={() => downloadCSV(
                `my-profit-${fileScope}.csv`,
                ['Crop', 'Sales (PHP)', 'Expenses (PHP)', 'Profit (PHP)'],
                data.profitByCrop.map((c) => [c.crop, c.sales.toFixed(2), c.expenses.toFixed(2), c.profit.toFixed(2)]),
              )} />
            }
          >
            {data.profitByCrop.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No sales or expenses in this period</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px] text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs text-gray-600">
                      <th className="pb-2 text-left font-semibold">Crop</th>
                      <th className="pb-2 text-right font-semibold">Sales</th>
                      <th className="pb-2 text-right font-semibold">Expenses</th>
                      <th className="pb-2 text-right font-semibold">Profit</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.profitByCrop.map((c) => (
                      <tr key={c.crop} className="border-b border-gray-50">
                        <td className="py-2.5 font-medium text-soil">{c.crop}</td>
                        <td className="py-2.5 text-right text-gray-700 tabular">{peso(c.sales)}</td>
                        <td className="py-2.5 text-right text-gray-700 tabular">{peso(c.expenses)}</td>
                        <td className={`py-2.5 text-right font-semibold tabular ${c.profit < 0 ? 'text-red-700' : 'text-paddy'}`}>{peso(c.profit)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-xs text-gray-500">A listing counts toward a crop when it is tied to that crop. Ask staff to tie a listing that isn&apos;t.</p>
          </Section>

          <Section title="Expenses by Kind">
            {data.expensesByCategory.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No expenses recorded in this period</p>
            ) : (
              <ul className="divide-y divide-gray-50">
                {data.expensesByCategory.map((e) => (
                  <li key={e.category} className="flex justify-between py-2 text-sm">
                    <span className="text-gray-700">{EXPENSE_LABELS[e.category] ?? e.category}</span>
                    <span className="font-semibold text-soil tabular">{peso(e.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </div>
      )}

      {tab === 'market' && (
        <div className="space-y-6">
          {marketReportError ? (
            <p className="text-sm text-red-600">{marketReportError}</p>
          ) : !marketReport ? (
            <div className="flex items-center justify-center h-40 text-gray-500"><Loader2 size={24} className="animate-spin" /></div>
          ) : (
            <>
              <Section title={`What customers buy on MaVeFaCo (${scope})`}>
                <p className="-mt-1 mb-3 text-xs text-gray-500">From delivered orders across the cooperative, by crop. No farmer names or earnings are shown.</p>
                {marketReport.demand.length === 0 ? (
                  <p className="text-center text-gray-500 py-6">No delivered orders in this period</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[420px] text-sm">
                      <thead>
                        <tr className="border-b border-gray-100 text-xs text-gray-600">
                          <th className="pb-2 text-left font-semibold">#</th>
                          <th className="pb-2 text-left font-semibold">Crop</th>
                          <th className="pb-2 text-left font-semibold">Category</th>
                          <th className="pb-2 text-right font-semibold">Quantity bought</th>
                          <th className="pb-2 text-right font-semibold">Orders</th>
                        </tr>
                      </thead>
                      <tbody>
                        {marketReport.demand.map((d, i) => (
                          <tr key={`${d.crop}-${d.unit}`} className="border-b border-gray-50">
                            <td className="py-2 text-gray-500">{i + 1}</td>
                            <td className="py-2 font-medium text-soil">{d.crop}</td>
                            <td className="py-2 text-gray-600">{d.category}</td>
                            <td className="py-2 text-right text-gray-700 tabular">{qty(d.quantity)} {d.unit}</td>
                            <td className="py-2 text-right text-gray-700 tabular">{d.orders}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Section>

              <Section title="Expected harvests across the cooperative">
                <p className="-mt-1 mb-3 text-xs text-gray-500">
                  Kilos expected each week from every farm&apos;s growing plantings, by crop, without naming the farms. Dark cells and
                  <AlertTriangle size={11} className="inline mx-1 text-amber-600 fill-amber-100" aria-hidden="true" />
                  mean many farms harvest the same crop that week: plant something else, or time yours for another week.
                </p>
                {marketReport.supply.crops.length === 0 ? (
                  <p className="text-center text-gray-500 py-6">No harvests expected in the next {marketReport.supply.weeks.length} weeks.</p>
                ) : (() => {
                  const maxKg = Math.max(0, ...marketReport.supply.crops.flatMap((c) => c.weekly.map((w) => w.kg)))
                  const step = (kg: number) => (kg <= 0 || maxKg === 0 ? -1 : Math.min(RAMP.length - 1, Math.ceil((kg / maxKg) * RAMP.length) - 1))
                  return (
                    <div className="overflow-x-auto">
                      <table className="w-full min-w-[760px] text-sm border-separate border-spacing-0">
                        <caption className="sr-only">Expected harvest in kilograms by crop and week</caption>
                        <thead>
                          <tr>
                            <th scope="col" className="pb-2 text-left text-xs font-semibold text-gray-600">Crop</th>
                            {marketReport.supply.weeks.map((w, i) => (
                              <th key={w} scope="col" className="pb-2 px-0.5 text-center text-xs font-semibold text-gray-600 whitespace-nowrap">
                                {i === 0 ? 'This week' : weekLabel(w)}
                              </th>
                            ))}
                            <th scope="col" className="pb-2 text-right text-xs font-semibold text-gray-600">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {marketReport.supply.crops.map((c) => (
                            <tr key={c.cropType.id}>
                              <th scope="row" className="pr-2 py-0.5 text-left font-medium text-soil whitespace-nowrap">{c.cropType.name}</th>
                              {c.weekly.map((w, i) => {
                                const st = step(w.kg)
                                return (
                                  <td key={i} className="p-0.5">
                                    <div
                                      className={`relative h-10 rounded flex flex-col items-center justify-center text-xs tabular-nums ${st >= 0 ? INK_ON[st] : w.farms > 0 ? 'text-gray-500 border border-dashed border-gray-300' : 'text-gray-300 bg-gray-50'}`}
                                      style={st >= 0 ? { backgroundColor: RAMP[st] } : undefined}
                                      title={w.farms ? `${w.farms} ${w.farms === 1 ? 'farm' : 'farms'}` : undefined}
                                    >
                                      {w.farms === 0 ? '—' : (
                                        <>
                                          <span className="font-semibold">{w.kg > 0 ? Math.round(w.kg).toLocaleString('en-PH') : '?'}</span>
                                          <span className="opacity-80 text-[10px]">{w.farms} {w.farms === 1 ? 'farm' : 'farms'}</span>
                                        </>
                                      )}
                                      {w.clash && <AlertTriangle size={11} className="absolute top-0.5 right-0.5 text-amber-600 fill-amber-100" aria-label="Many farms harvesting" />}
                                    </div>
                                  </td>
                                )
                              })}
                              <td className="pl-2 py-0.5 text-right font-semibold text-soil tabular-nums whitespace-nowrap">
                                {c.totalKg > 0 ? fmtKg(c.totalKg) : <span className="font-normal text-gray-500">No estimate</span>}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <p className="mt-2 text-xs text-gray-500">Figures in kilos. ? = the farms gave no yield estimate.</p>
                    </div>
                  )
                })()}
              </Section>
            </>
          )}
        </div>
      )}

      {tab === 'demand' && (
        <div className="space-y-8">
          {marketError ? (
            <p className="text-sm text-red-600">{marketError}</p>
          ) : !market ? (
            <div className="flex items-center justify-center h-40 text-gray-500"><Loader2 size={24} className="animate-spin" /></div>
          ) : (
            <>
              <section aria-labelledby="r-forecast-h">
                <h2 id="r-forecast-h" className="text-lg font-semibold text-soil mb-1">Monthly demand forecast</h2>
                <p className="text-xs text-gray-500 mb-2 max-w-3xl">
                  Estimated demand per month for the last 5 years and the next 12 months, against what the area grows, forecast with
                  Holt-Winters seasonal smoothing. No agency publishes crop demand by month, so it is estimated from PSA&apos;s food
                  consumption per person, the population and when the country harvests the crop.
                </p>
                <ForecastPanel data={market} token={token} cropId={forecastCrop} onCropChange={setForecastCrop} />
              </section>
              <section aria-labelledby="r-plant-h">
                <h2 id="r-plant-h" className="text-lg font-semibold text-soil mb-1">What to plant now</h2>
                <PlantNowList
                  data={market}
                  forStaff={false}
                  onShowForecast={(id) => {
                    setForecastCrop(id)
                    document.getElementById('r-forecast-h')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  }}
                />
              </section>
              <p className="text-sm text-gray-600">
                More on prices, alerts and planting seasons is on the <Link href="/farmer/market" className="font-medium text-paddy hover:underline">Market</Link> page.
              </p>
            </>
          )}
        </div>
      )}

    </div>
  )
}
