'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/contexts/AuthContext'
import { Loader2, TrendingUp, Leaf, Users, BarChart2, Download, Printer, CalendarDays, FileSpreadsheet } from 'lucide-react'
import { csvCell, csvRow, downloadCSV } from '@/lib/csv'
import { isDayPeriod, periodLabel, periodOptions, phDayKey } from '@/lib/period'
import { PAYMENT_METHOD_LABELS } from '@/lib/payment'

// ─── Types ────────────────────────────────────────────────────────────────────

interface ReportData {
  /** The year, month or day shown ("2026", "2026-11", "2026-11-05"), or null for all time. */
  period: string | null
  /** Every month with orders, newest first, for the period dropdown. */
  orderMonths: string[]
  summary: {
    totalRevenue: number
    /** Delivered orders: completed sales. */
    totalTransactions: number
    /** Every order placed, cancelled ones included. */
    totalOrders: number
    /** What farmers recorded spending on plantings in the period. */
    totalExpenses: number
    /** Revenue minus those expenses. */
    profit: number
    totalUsers: number
    totalProducts: number
    approvedProducts: number
  }
  salesByMonth: { month: string; orders: number; transactions: number; revenue: number }[]
  /** Filled when one month or one day is shown. */
  salesByDay: { day: string; orders: number; transactions: number; revenue: number }[]
  ordersByStatus: { status: string; count: number }[]
  usersByRole: { role: string; count: number }[]
  topProducts: { name: string; category: string; farmer: string; unitsSold: number; revenue: number }[]
  salesByCategory: { category: string; unitsSold: number; revenue: number }[]
  farmerPerformance: { id: number; name: string; email: string; productCount: number; unitsSold: number; revenue: number; expenses: number; profit: number }[]
}

type Tab = 'sales' | 'products' | 'users' | 'farmers'

interface PurchaseRow {
  orderId: number
  placedAt: string
  customer: string
  farmer: string
  product: string
  category: string
  quantity: number
  unit: string
  unitPrice: number
  lineTotal: number
  status: string
  paymentMethod: string
  paymentStatus: string
  deliveryMethod: string
  deliveryTown: string | null
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const peso = (n: number) => (n < 0 ? `−₱${Math.abs(n).toFixed(2)}` : `₱${n.toFixed(2)}`)

function formatMonth(ym: string) {
  const [y, m] = ym.split('-')
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString('en-PH', {
    month: 'short',
    year: 'numeric',
  })
}

function formatDay(ymd: string) {
  const [y, m, d] = ymd.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-PH', {
    weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC',
  })
}

/** Summary figures shared by the cards and the full-report CSV. */
function salesFigures(data: ReportData) {
  const { totalRevenue, totalTransactions, totalOrders } = data.summary
  return {
    avgTransaction: totalTransactions > 0 ? totalRevenue / totalTransactions : 0,
    completionRate: totalOrders > 0 ? (totalTransactions / totalOrders) * 100 : 0,
  }
}

/** The breakdown under the cards: by day for a month or a day, else by month. */
function breakdown(data: ReportData) {
  const daily = data.period !== null && data.period.length >= 7
  return daily
    ? { title: 'Daily Breakdown', column: 'Day', file: `sales-daily-${data.period}.csv`,
        rows: data.salesByDay.map((r) => ({ key: r.day, label: formatDay(r.day), ...r })) }
    : { title: 'Monthly Breakdown', column: 'Month', file: 'sales-monthly.csv',
        rows: data.salesByMonth.map((r) => ({ key: r.month, label: formatMonth(r.month), ...r })) }
}

function triggerDownload(filename: string, csv: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function downloadFullReport(data: ReportData) {
  const e = csvCell
  const row = (...cells: (string | number)[]) => csvRow(cells)
  const lines: string[] = []

  const { avgTransaction, completionRate } = salesFigures(data)
  const bd = breakdown(data)

  lines.push(row('Mayon Vegetable Farmers Agriculture Cooperative (MaVeFaCo) — Full Report', `Generated: ${new Date().toLocaleDateString('en-PH')}`))
  lines.push(row('Orders from', data.period ? periodLabel(data.period) : 'All time'))
  lines.push('')

  lines.push(e('SALES SUMMARY'))
  lines.push(row('Metric', 'Value'))
  lines.push(row('Total Revenue (PHP)', data.summary.totalRevenue.toFixed(2)))
  lines.push(row('Transactions (delivered orders)', data.summary.totalTransactions))
  lines.push(row('Orders Placed (all statuses)', data.summary.totalOrders))
  lines.push(row('Average Transaction Value (PHP)', avgTransaction.toFixed(2)))
  lines.push(row('Completion Rate (%)', completionRate.toFixed(1)))
  lines.push(row("Farmers' Recorded Expenses (PHP)", data.summary.totalExpenses.toFixed(2)))
  lines.push(row('Profit (PHP)', data.summary.profit.toFixed(2)))
  lines.push('')

  lines.push(e(bd.title.toUpperCase()))
  lines.push(row(bd.column, 'Orders Placed', 'Transactions', 'Revenue (PHP)'))
  for (const r of bd.rows)
    lines.push(row(r.label, r.orders, r.transactions, r.revenue.toFixed(2)))
  lines.push('')

  lines.push(e('ORDERS BY STATUS'))
  lines.push(row('Status', 'Count'))
  for (const r of data.ordersByStatus)
    lines.push(row(r.status, r.count))
  lines.push('')

  lines.push(e('TOP PRODUCTS BY UNITS SOLD'))
  lines.push(row('Rank', 'Product', 'Category', 'Farmer', 'Units Sold', 'Revenue (PHP)'))
  data.topProducts.forEach((p, i) =>
    lines.push(row(i + 1, p.name, p.category, p.farmer, p.unitsSold, p.revenue.toFixed(2)))
  )
  lines.push('')

  lines.push(e('REVENUE BY CATEGORY'))
  lines.push(row('Category', 'Units Sold', 'Revenue (PHP)'))
  for (const r of data.salesByCategory)
    lines.push(row(r.category, r.unitsSold, r.revenue.toFixed(2)))
  lines.push('')

  lines.push(e('USERS BY ROLE'))
  lines.push(row('Role', 'Count'))
  for (const r of data.usersByRole)
    lines.push(row(r.role, r.count))
  lines.push('')

  lines.push(e('FARMER PERFORMANCE'))
  lines.push(row('Farmer', 'Email', 'Products Listed', 'Units Sold', 'Revenue (PHP)', 'Recorded Expenses (PHP)', 'Profit (PHP)'))
  for (const f of data.farmerPerformance)
    lines.push(row(f.name, f.email, f.productCount, f.unitsSold, f.revenue.toFixed(2), f.expenses.toFixed(2), f.profit.toFixed(2)))

  triggerDownload(`mavefaco-report-${data.period ?? 'all-time'}.csv`, lines.join('\n'))
}

// ─── Bar row component ────────────────────────────────────────────────────────

function BarRow({
  label, value, max, format, color = 'bg-paddy',
}: {
  label: string
  value: number
  max: number
  format?: (v: number) => string
  color?: string
}) {
  const pct = max > 0 ? (value / max) * 100 : 0
  return (
    <div className="flex items-center gap-4 py-2">
      <span className="w-36 text-sm text-gray-600 text-right shrink-0 capitalize truncate">{label}</span>
      <div className="flex-1 bg-gray-100 rounded-full h-5">
        {pct > 0 && (
          <div
            className={`${color} h-5 rounded-full`}
            style={{ width: `${Math.max(pct, 2)}%` }}
          />
        )}
      </div>
      <span className="w-32 text-sm font-semibold text-gray-800 shrink-0 text-right">
        {format ? format(value) : value.toLocaleString()}
      </span>
    </div>
  )
}

const STATUS_COLORS: Record<string, string> = {
  pending:   'bg-yellow-400',
  confirmed: 'bg-blue-400',
  shipped:   'bg-purple-400',
  delivered: 'bg-paddy',
  cancelled: 'bg-red-400',
}

const ROLE_COLORS: Record<string, string> = {
  customer: 'bg-blue-400',
  farmer:   'bg-paddy',
  manager:  'bg-purple-400',
  admin:    'bg-red-400',
}

// ─── Section wrapper ──────────────────────────────────────────────────────────

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="bg-white rounded-lg border border-gray-200 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-100">
        <h2 className="font-semibold text-soil">{title}</h2>
      </div>
      <div className="px-6 py-5">{children}</div>
    </div>
  )
}

// ─── Main page ────────────────────────────────────────────────────────────────

const TABS: { id: Tab; label: string; icon: React.ElementType }[] = [
  { id: 'sales',    label: 'Sales',        icon: TrendingUp },
  { id: 'products', label: 'Crop Demand',  icon: Leaf },
  { id: 'users',    label: 'Users',        icon: Users },
  { id: 'farmers',  label: 'Farmers',      icon: BarChart2 },
]

export default function ReportsPage() {
  const { token } = useAuth()
  const [data, setData]     = useState<ReportData | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError]   = useState('')
  const [tab, setTab]       = useState<Tab>('sales')
  // "" = all time; else a year ("2026") or a month ("2026-11").
  const [period, setPeriod] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [archiving, setArchiving] = useState(false)
  const [archiveError, setArchiveError] = useState('')
  // Today in the Philippines: the latest day the date box allows.
  const [today] = useState(() => phDayKey(new Date()))

  useEffect(() => {
    if (!token) return
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRefreshing(true)
    fetch(`/api/admin/reports${period ? `?period=${period}` : ''}`, { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => (d.error ? setError(d.error) : setData(d)))
      .catch(() => setError('Failed to load reports'))
      .finally(() => { setLoading(false); setRefreshing(false) })
  }, [token, period])

  /** Every item bought in the chosen year or month, as a spreadsheet. */
  async function downloadPurchases() {
    if (!period || !token) return
    setArchiving(true)
    setArchiveError('')
    try {
      const res = await fetch(`/api/admin/reports/purchases?period=${period}`, { headers: { Authorization: `Bearer ${token}` } })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error)
      const rows = (d.rows as PurchaseRow[]).map((r) => [
        r.orderId,
        new Date(r.placedAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila' }),
        r.customer, r.farmer, r.product, r.category,
        r.quantity, r.unit, r.unitPrice.toFixed(2), r.lineTotal.toFixed(2),
        r.status, PAYMENT_METHOD_LABELS[r.paymentMethod] ?? r.paymentMethod,
        r.paymentMethod === 'gcash' ? r.paymentStatus : '',
        r.deliveryMethod, r.deliveryTown ?? '',
      ])
      downloadCSV(
        `mavefaco-purchases-${period}.csv`,
        ['Order #', 'Placed (PH time)', 'Customer', 'Farmer', 'Product', 'Category', 'Quantity', 'Unit', 'Unit price (PHP)', 'Line total (PHP)', 'Order status', 'Payment', 'GCash status', 'Pickup / delivery', 'Delivery town'],
        rows,
      )
    } catch (e) {
      setArchiveError(e instanceof Error && e.message ? e.message : 'Could not download the purchases')
    } finally {
      setArchiving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        <Loader2 size={28} className="animate-spin" />
      </div>
    )
  }

  if (error) return <div className="p-8 text-red-600 text-sm">{error}</div>
  if (!data) return null

  const { summary, ordersByStatus, usersByRole, topProducts, salesByCategory, farmerPerformance } = data

  const bd = breakdown(data)
  const maxRowRevenue = Math.max(0, ...bd.rows.map((r) => r.revenue))
  const maxStatusCount  = Math.max(0, ...ordersByStatus.map((r) => r.count))
  const maxRoleCount    = Math.max(0, ...usersByRole.map((r) => r.count))
  const maxCatRevenue   = Math.max(0, ...salesByCategory.map((r) => r.revenue))

  const { avgTransaction, completionRate } = salesFigures(data)
  // The dropdown lists years and months; a day picked with the date box is
  // added to it so the choice shows.
  const options = periodOptions(data.orderMonths)
  if (data.period && isDayPeriod(data.period)) options.unshift({ key: data.period, label: periodLabel(data.period) })

  return (
    <div className="p-4 sm:p-8">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 mb-6">
        <h1 className="text-2xl font-bold text-soil mr-auto">Reports</h1>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-2 text-sm text-gray-600">
            <CalendarDays size={14} aria-hidden="true" />
            <span className="sr-only sm:not-sr-only">Period</span>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              aria-label="Period"
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-soil focus:outline-none focus:ring-2 focus:ring-paddy"
            >
              <option value="">All time</option>
              {options.map((o) => (
                <option key={o.key} value={o.key}>{o.label}</option>
              ))}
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
              className="px-3 py-2 border border-gray-300 rounded-lg text-sm text-soil focus:outline-none focus:ring-2 focus:ring-paddy"
            />
          </label>
          {refreshing && <Loader2 size={16} className="animate-spin text-gray-400" aria-label="Loading" />}
          <button
            onClick={downloadPurchases}
            disabled={!period || archiving}
            title={period ? undefined : 'Choose a year, a month or a day first'}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {archiving ? <Loader2 size={14} className="animate-spin" /> : <FileSpreadsheet size={14} />}
            {period ? `Purchases, ${periodLabel(period)}` : 'Purchases (choose a period)'}
          </button>
          <button
            onClick={() => downloadFullReport(data)}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold bg-paddy hover:bg-paddy-deep text-white rounded-lg transition-colors"
          >
            <Download size={14} />
            Export Full Report
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium border border-gray-300 rounded-lg text-gray-600 hover:bg-gray-50 transition-colors"
          >
            <Printer size={14} />
            Print
          </button>
        </div>
      </div>

      <p className="-mt-3 mb-5 text-sm text-gray-500">
        {data.period ? <>Orders and sales from <strong className="text-soil">{periodLabel(data.period)}</strong>.</> : 'Orders and sales from all time.'}{' '}
        A transaction is a delivered order. Users and product counts are as they are today. Every purchase stays on record; choose a year, month or day to download its purchases.
      </p>
      {archiveError && <p role="alert" className="-mt-3 mb-5 text-sm text-red-600">{archiveError}</p>}

      {/* Tabs */}
      <div className="overflow-x-auto mb-6">
      <div className="flex gap-1 bg-gray-100 rounded-lg p-1 w-fit">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            onClick={() => setTab(id)}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
              tab === id ? 'bg-white text-soil shadow-sm' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </div>
      </div>

      {/* ── Sales tab ──────────────────────────────────────────────────────── */}
      {tab === 'sales' && (
        <div className="space-y-6">
          {/* Summary cards */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[
              { label: 'Total Revenue', value: peso(summary.totalRevenue), sub: 'from delivered orders' },
              { label: 'Transactions',  value: summary.totalTransactions.toLocaleString(), sub: 'delivered orders only' },
              { label: 'Orders Placed', value: summary.totalOrders.toLocaleString(), sub: 'cancelled included' },
              { label: 'Avg Transaction', value: peso(avgTransaction), sub: 'revenue per transaction' },
              { label: 'Completion Rate', value: `${completionRate.toFixed(1)}%`, sub: `${summary.totalTransactions} of ${summary.totalOrders} orders delivered` },
            ].map(({ label, value, sub }) => (
              <div key={label} className="bg-white rounded-lg border border-gray-200 shadow-sm p-5">
                <p className="text-2xl font-bold text-soil">{value}</p>
                <p className="text-sm font-medium text-gray-700 mt-0.5">{label}</p>
                <p className="text-xs text-gray-500 mt-0.5">{sub}</p>
              </div>
            ))}
          </div>

          {/* Profit */}
          <Section title="Profit">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                { label: 'Revenue', value: peso(summary.totalRevenue), cls: 'text-soil' },
                { label: "Farmers' recorded expenses", value: `− ${peso(summary.totalExpenses)}`, cls: 'text-soil' },
                { label: 'Profit', value: peso(summary.profit), cls: summary.profit < 0 ? 'text-red-700' : 'text-paddy' },
              ].map(({ label, value, cls }) => (
                <div key={label}>
                  <p className={`text-xl font-bold tabular ${cls}`}>{value}</p>
                  <p className="text-sm text-gray-600">{label}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-gray-500">
              Expenses are what farmers record on their plantings in Crop Monitor (seeds, fertilizer, labor...), by the date spent. Farmers
              who record none count as zero, so profit is only as complete as their records. Each farmer&apos;s figures are under Farmers.
            </p>
          </Section>

          {/* Daily or monthly breakdown */}
          <Section title={bd.title}>
            <div className="flex justify-end mb-4">
              <button
                onClick={() => downloadCSV(
                  bd.file,
                  [bd.column, 'Orders Placed', 'Transactions', 'Revenue (₱)'],
                  bd.rows.map((r) => [r.label, r.orders, r.transactions, r.revenue.toFixed(2)])
                )}
                className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg px-3 py-1.5 transition-colors"
              >
                <Download size={12} /> Download CSV
              </button>
            </div>

            {bd.rows.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No orders in this period</p>
            ) : (
              <div className="overflow-x-auto">
              <div className="min-w-[540px]">
                <div className="grid grid-cols-[8rem_5rem_6rem_8rem_1fr] gap-4 pb-2 border-b border-gray-100 text-xs font-semibold text-gray-600">
                  <span>{bd.column}</span>
                  <span className="text-center">Orders</span>
                  <span className="text-center">Transactions</span>
                  <span className="text-right">Revenue</span>
                  <span className="pl-1">Scale</span>
                </div>
                {bd.rows.map((row) => {
                  const pct = maxRowRevenue > 0 ? (row.revenue / maxRowRevenue) * 100 : 0
                  return (
                    <div
                      key={row.key}
                      className="grid grid-cols-[8rem_5rem_6rem_8rem_1fr] gap-4 items-center py-2.5 border-b border-gray-50"
                    >
                      <span className="text-sm text-gray-700">{row.label}</span>
                      <span className="text-sm text-center text-gray-600">{row.orders}</span>
                      <span className="text-sm text-center text-gray-600">{row.transactions}</span>
                      <span className="text-sm text-right font-semibold text-paddy">{peso(row.revenue)}</span>
                      <div className="bg-gray-100 rounded-full h-4">
                        {pct > 0 && (
                          <div
                            className="bg-paddy h-4 rounded-full"
                            style={{ width: `${Math.max(pct, 2)}%` }}
                          />
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
              </div>
            )}
          </Section>

          {/* Orders by status */}
          <Section title="Orders by Status">
            <div className="flex justify-end mb-4">
              <button
                onClick={() => downloadCSV(
                  'orders-by-status.csv',
                  ['Status', 'Count'],
                  ordersByStatus.map((r) => [r.status, r.count])
                )}
                className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg px-3 py-1.5 transition-colors"
              >
                <Download size={12} /> Download CSV
              </button>
            </div>
            {ordersByStatus.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No orders yet</p>
            ) : (
              <div className="space-y-1">
                {ordersByStatus.map((row) => (
                  <BarRow
                    key={row.status}
                    label={row.status}
                    value={row.count}
                    max={maxStatusCount}
                    color={STATUS_COLORS[row.status] ?? 'bg-gray-400'}
                  />
                ))}
              </div>
            )}
          </Section>
        </div>
      )}

      {/* ── Crop Demand tab ────────────────────────────────────────────────── */}
      {tab === 'products' && (
        <div className="space-y-6">
          <p className="rounded-lg border border-paddy/20 bg-shoot/40 px-4 py-3 text-sm text-gray-700">
            These are sales on MaVeFaCo. For each crop&apos;s estimated consumer demand per month and its 12-month forecast
            (Holt-Winters), see the{' '}
            <Link href="/dashboard/market#forecast-h" className="font-medium text-paddy hover:underline">demand forecast on Market</Link>.
          </p>
          {/* Top 10 products */}
          <Section title="Top 10 Products by Units Sold">
            <div className="flex justify-end mb-4">
              <button
                onClick={() => downloadCSV(
                  'crop-demand.csv',
                  ['Rank', 'Product', 'Category', 'Farmer', 'Units Sold', 'Revenue (₱)'],
                  topProducts.map((p, i) => [i + 1, p.name, p.category, p.farmer, p.unitsSold, p.revenue.toFixed(2)])
                )}
                className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg px-3 py-1.5 transition-colors"
              >
                <Download size={12} /> Download CSV
              </button>
            </div>

            {topProducts.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No order data yet</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs font-semibold text-gray-600">
                      <th className="pb-3 text-left w-8">#</th>
                      <th className="pb-3 text-left">Product</th>
                      <th className="pb-3 text-left">Category</th>
                      <th className="pb-3 text-left">Farmer</th>
                      <th className="pb-3 text-right">Units Sold</th>
                      <th className="pb-3 text-right">Revenue</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {topProducts.map((p, i) => (
                      <tr key={p.name} className="hover:bg-gray-50 transition-colors">
                        <td className="py-3 text-gray-500 font-mono text-xs">{i + 1}</td>
                        <td className="py-3 font-medium text-soil">{p.name}</td>
                        <td className="py-3">
                          <span className="bg-shoot text-paddy-deep text-xs font-medium px-2 py-0.5 rounded-full">
                            {p.category}
                          </span>
                        </td>
                        <td className="py-3 text-gray-600">{p.farmer}</td>
                        <td className="py-3 text-right font-semibold text-gray-800">{p.unitsSold}</td>
                        <td className="py-3 text-right font-semibold text-paddy">{peso(p.revenue)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Section>

          {/* Sales by category */}
          <Section title="Revenue by Category">
            <div className="flex justify-end mb-4">
              <button
                onClick={() => downloadCSV(
                  'revenue-by-category.csv',
                  ['Category', 'Units Sold', 'Revenue (PHP)'],
                  salesByCategory.map((r) => [r.category, r.unitsSold, r.revenue.toFixed(2)])
                )}
                className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg px-3 py-1.5 transition-colors"
              >
                <Download size={12} /> Download CSV
              </button>
            </div>
            {salesByCategory.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No order data yet</p>
            ) : (
              <div className="space-y-1">
                {salesByCategory.map((row) => (
                  <BarRow
                    key={row.category}
                    label={row.category}
                    value={row.revenue}
                    max={maxCatRevenue}
                    format={peso}
                  />
                ))}
              </div>
            )}
          </Section>
        </div>
      )}

      {/* ── Users tab ──────────────────────────────────────────────────────── */}
      {tab === 'users' && (
        <div className="space-y-6">
          {/* Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            {[
              { label: 'Total Users',    value: summary.totalUsers },
              { label: 'Total Products', value: summary.totalProducts },
              { label: 'Approved',       value: summary.approvedProducts },
            ].map(({ label, value }) => (
              <div key={label} className="bg-white rounded-lg border border-gray-200 shadow-sm p-5">
                <p className="text-2xl font-bold text-soil">{value.toLocaleString()}</p>
                <p className="text-sm font-medium text-gray-700 mt-0.5">{label}</p>
              </div>
            ))}
          </div>

          <Section title="Users by Role">
            <div className="flex justify-end mb-4">
              <button
                onClick={() => downloadCSV(
                  'users-by-role.csv',
                  ['Role', 'Count'],
                  usersByRole.map((r) => [r.role, r.count])
                )}
                className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg px-3 py-1.5 transition-colors"
              >
                <Download size={12} /> Download CSV
              </button>
            </div>

            {usersByRole.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No users yet</p>
            ) : (
              <div className="space-y-1">
                {usersByRole.map((row) => (
                  <BarRow
                    key={row.role}
                    label={row.role}
                    value={row.count}
                    max={maxRoleCount}
                    color={ROLE_COLORS[row.role] ?? 'bg-gray-400'}
                  />
                ))}
              </div>
            )}
          </Section>
        </div>
      )}

      {/* ── Farmers tab ────────────────────────────────────────────────────── */}
      {tab === 'farmers' && (
        <div className="space-y-6">
          <Section title="Farmer Performance">
            <div className="flex justify-end mb-4">
              <button
                onClick={() => downloadCSV(
                  'farmer-performance.csv',
                  ['Farmer', 'Email', 'Products Listed', 'Units Sold', 'Revenue (₱)', 'Recorded Expenses (₱)', 'Profit (₱)'],
                  farmerPerformance.map((f) => [f.name, f.email, f.productCount, f.unitsSold, f.revenue.toFixed(2), f.expenses.toFixed(2), f.profit.toFixed(2)])
                )}
                className="inline-flex items-center gap-1.5 text-xs text-gray-500 hover:text-gray-700 border border-gray-300 rounded-lg px-3 py-1.5 transition-colors"
              >
                <Download size={12} /> Download CSV
              </button>
            </div>

            {farmerPerformance.length === 0 ? (
              <p className="text-center text-gray-500 py-6">No farmers registered yet</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-xs font-semibold text-gray-600">
                      <th className="pb-3 text-left">Farmer</th>
                      <th className="pb-3 text-center">Products</th>
                      <th className="pb-3 text-center">Units Sold</th>
                      <th className="pb-3 text-right">Revenue</th>
                      <th className="pb-3 text-right">Expenses</th>
                      <th className="pb-3 text-right">Profit</th>
                      <th className="pb-3 text-left pl-4">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-50">
                    {farmerPerformance.map((f) => {
                      const maxRev = Math.max(1, ...farmerPerformance.map((x) => x.revenue))
                      const pct = (f.revenue / maxRev) * 100
                      return (
                        <tr key={f.id} className="hover:bg-gray-50 transition-colors">
                          <td className="py-3">
                            <p className="font-medium text-soil">{f.name}</p>
                            <p className="text-xs text-gray-500">{f.email}</p>
                          </td>
                          <td className="py-3 text-center text-gray-600">{f.productCount}</td>
                          <td className="py-3 text-center text-gray-600">{f.unitsSold}</td>
                          <td className="py-3 text-right font-semibold text-paddy">{peso(f.revenue)}</td>
                          <td className="py-3 text-right text-gray-600">{peso(f.expenses)}</td>
                          <td className={`py-3 text-right font-semibold ${f.profit < 0 ? 'text-red-700' : 'text-soil'}`}>{peso(f.profit)}</td>
                          <td className="py-3 pl-4">
                            <div className="w-32 bg-gray-100 rounded-full h-3">
                              {pct > 0 && (
                                <div
                                  className="bg-paddy h-3 rounded-full"
                                  style={{ width: `${Math.max(pct, 2)}%` }}
                                />
                              )}
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Section>
        </div>
      )}
    </div>
  )
}
