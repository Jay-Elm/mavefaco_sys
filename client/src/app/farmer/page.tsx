'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useAuth } from '@/contexts/AuthContext'
import { Loader2, Package, ShoppingCart, TrendingUp, Plus, AlertTriangle, Bug, Coins } from 'lucide-react'
import WeatherWidget from '@/components/WeatherWidget'
import WeatherForecast from '@/components/weather/WeatherForecast'
import AdvisoryList from '@/components/AdvisoryList'
import AnnouncementBoard, { type AnnouncementItem } from '@/components/AnnouncementList'
import type { AdvisoryGroup } from '@/lib/advisory'
import { useLiveVersion } from '@/contexts/LiveUpdatesContext'
import MarketAlertsCard from '@/components/market/MarketAlertsCard'
import { expectedIncomeTotal } from '@/lib/income'
import { fmtPesos } from '@/components/cropDisplay'

const LOW_STOCK_THRESHOLD = 5
/** Newest announcements shown as cards; the rest are under "View all". */
const ANNOUNCEMENTS_SHOWN = 2

interface Stats {
  productCount: number
  transactionCount: number
  totalRevenue: number
  outOfStock: number
  lowStock: number
  expectedIncome: ReturnType<typeof expectedIncomeTotal>
}

export default function FarmerOverviewPage() {
  const { token, user } = useAuth()
  const live = useLiveVersion()
  const [stats, setStats] = useState<Stats | null>(null)
  const [loading, setLoading] = useState(true)
  const [advisory, setAdvisory] = useState<AdvisoryGroup[]>([])
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([])

  useEffect(() => {
    if (!token || !user) return

    // Announcements for everyone or for farmers. The API picks them by the
    // caller's role, so this request has to be signed in.
    fetch('/api/announcements', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => { if (Array.isArray(d)) setAnnouncements(d) })

    fetch('/api/farmer/advisory', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((d) => { if (Array.isArray(d)) setAdvisory(d) })

    Promise.all([
      fetch(`/api/products?farmerId=${user.id}`, { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json()),
      fetch('/api/farmer/orders', { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json()),
      fetch('/api/farmer/plantings', { headers: { Authorization: `Bearer ${token}` } }).then((r) => r.json()).catch(() => []),
    ])
      .then(([products, orders, plantings]) => {
        const productList = Array.isArray(products) ? products : []
        const productCount = productList.length
        const orderList = Array.isArray(orders) ? orders : []
        // Transactions = completed sales (delivered orders), like revenue.
        const delivered = orderList.filter((o: { status: string }) => o.status === 'delivered')
        const transactionCount = delivered.length
        // Revenue = sum of own items in delivered orders only
        const totalRevenue = delivered
          .reduce((sum: number, o: { items: { price: number; quantity: number }[] }) =>
            sum + (o.items ?? []).reduce((s, item) => s + item.price * item.quantity, 0), 0)
        const outOfStock = productList.filter((p: { stock: number }) => p.stock === 0).length
        const lowStock = productList.filter((p: { stock: number }) => p.stock > 0 && p.stock <= LOW_STOCK_THRESHOLD).length
        const expectedIncome = expectedIncomeTotal(Array.isArray(plantings) ? plantings : [])
        setStats({ productCount, transactionCount, totalRevenue, outOfStock, lowStock, expectedIncome })
      })
      .finally(() => setLoading(false))
  }, [token, user, live])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        <Loader2 size={28} className="animate-spin" />
      </div>
    )
  }

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-soil">Welcome, {user?.name}</h1>
          <p className="text-sm text-gray-500 mt-1">Your farm at a glance</p>
        </div>
        <WeatherWidget />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-gray-500">My Products</span>
            <Package size={18} className="text-paddy shrink-0" />
          </div>
          <p className="text-3xl font-bold text-soil">{stats?.productCount ?? 0}</p>
        </div>

        <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-gray-500">Transactions</span>
            <ShoppingCart size={18} className="text-paddy shrink-0" />
          </div>
          <p className="text-3xl font-bold text-soil">{stats?.transactionCount ?? 0}</p>
          <p className="text-xs text-gray-500 mt-1">Delivered orders</p>
        </div>

        <div className="bg-white rounded-lg border border-gray-200 shadow-sm p-5">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-gray-500 min-w-0 truncate">Total Revenue</span>
            <TrendingUp size={18} className="text-paddy shrink-0 ml-2" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-soil break-all">
            ₱{(stats?.totalRevenue ?? 0).toFixed(2)}
          </p>
        </div>

        <Link href="/farmer/crops" className="bg-white rounded-lg border border-gray-200 shadow-sm p-5 hover:border-paddy/40 transition-colors">
          <div className="flex items-center justify-between mb-3">
            <span className="text-sm text-gray-500 min-w-0 truncate">Expected Income</span>
            <Coins size={18} className="text-paddy shrink-0 ml-2" />
          </div>
          <p className="text-2xl sm:text-3xl font-bold text-soil break-all">
            {stats?.expectedIncome.counted ? fmtPesos(stats.expectedIncome.total) : '—'}
          </p>
          <p className="text-xs text-gray-500 mt-1">
            {stats?.expectedIncome.counted
              ? 'Estimate from growing crops'
              : (stats?.expectedIncome.missing ?? 0) > 0
                ? 'Add expected yields to your plantings'
                : 'Record a planting to see an estimate'}
          </p>
        </Link>
      </div>

      <WeatherForecast className="mb-8" />

      <MarketAlertsCard token={token} />

      {/* Announcements from the cooperative, under the farm's numbers */}
      {announcements.length > 0 && (
        <div className="mb-8">
          <AnnouncementBoard announcements={announcements} shown={ANNOUNCEMENTS_SHOWN} heading="From the cooperative" />
        </div>
      )}

      {/* Stock alerts */}
      {((stats?.outOfStock ?? 0) > 0 || (stats?.lowStock ?? 0) > 0) && (
        <div className="mb-6 bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
          <AlertTriangle size={18} className="text-amber-500 flex-shrink-0 mt-0.5" />
          <div className="text-sm text-amber-800 space-y-1">
            {(stats?.outOfStock ?? 0) > 0 && (
              <p>
                <span className="font-semibold">{stats!.outOfStock} product{stats!.outOfStock > 1 ? 's' : ''} out of stock</span>
                {' '}— customers cannot order these.
              </p>
            )}
            {(stats?.lowStock ?? 0) > 0 && (
              <p>
                <span className="font-semibold">{stats!.lowStock} product{stats!.lowStock > 1 ? 's' : ''} running low</span>
                {' '}(≤ {LOW_STOCK_THRESHOLD} units remaining).
              </p>
            )}
            <p className="text-amber-600">
              <a href="/farmer/products" className="underline hover:no-underline">Go to My Products</a> to restock.
            </p>
          </div>
        </div>
      )}

      {/* Community advisory */}
      {advisory.length > 0 && (
        <div className="mb-6 bg-white rounded-lg border border-gray-200 shadow-sm p-5">
          <div className="flex items-center gap-2 mb-1">
            <h2 className="text-sm font-semibold text-gray-700 flex items-center gap-2">
              <Bug size={15} className="text-red-500" /> Community Advisory (last 30 days)
            </h2>
            {advisory.length > 5 && (
              <Link href="/farmer/advisory" className="ml-auto text-xs font-medium text-paddy hover:underline">
                See all {advisory.length}
              </Link>
            )}
          </div>
          <AdvisoryList groups={advisory.slice(0, 5)} />
        </div>
      )}

      <div className="flex gap-3">
        <Link
          href="/farmer/products/new"
          className="inline-flex items-center gap-2 px-4 py-2 bg-paddy text-white text-sm font-medium rounded-lg hover:bg-paddy-deep transition-colors"
        >
          <Plus size={16} />
          Add Product
        </Link>
        <Link
          href="/farmer/orders"
          className="inline-flex items-center gap-2 px-4 py-2 bg-white border border-gray-200 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors"
        >
          <ShoppingCart size={16} />
          View Orders
        </Link>
      </div>
    </div>
  )
}
