'use client'

import { useEffect, useState, type ElementType, type ReactNode } from 'react'
import Link from 'next/link'
import { useAuth } from '@/contexts/AuthContext'
import {
  Loader2, Package, ShoppingCart, TrendingUp, Plus, Bug, Coins, Sprout, BarChart2, MessageCircle,
  Wallet, Truck, Undo2, AlertTriangle, PackageX, ShieldAlert, Clock, IdCard, CheckCircle2, ChevronRight, Scissors,
} from 'lucide-react'
import WeatherWidget from '@/components/WeatherWidget'
import WeatherForecast from '@/components/weather/WeatherForecast'
import AdvisoryList from '@/components/AdvisoryList'
import AnnouncementBoard, { type AnnouncementItem } from '@/components/AnnouncementList'
import type { AdvisoryGroup } from '@/lib/advisory'
import { useLiveVersion } from '@/contexts/LiveUpdatesContext'
import MarketAlertsCard from '@/components/market/MarketAlertsCard'
import { LOG_TYPES, fmtDay, fmtMoney, fmtPesos, plantingBadge } from '@/components/cropDisplay'
import { ORDER_STATUS_COLORS, orderStatusLabel } from '@/lib/orderStatus'
import { periodLabel } from '@/lib/period'
import { LOW_STOCK_THRESHOLD } from '@/lib/stock'

/** Newest announcements shown as cards; the rest are under "View all". */
const ANNOUNCEMENTS_SHOWN = 2

type Figures = { revenue: number; transactions: number; ordersPlaced: number }

interface Overview {
  today: string
  month: string
  attention: {
    newOrders: number
    paymentsToCheck: number
    readyToHandOver: number
    refundsOwed: number
    unreadMessages: number
    harvestNow: number
    overdue: number
    outOfStock: number
    lowStock: number
    suspended: number
    pendingReview: number
    id: 'verified' | 'in_review' | 'missing'
  }
  sales: {
    thisMonth: Figures & { expenses: number; profit: number }
    lastMonth: Figures
    today: Figures
  }
  expectedIncome: { total: number; counted: number; missing: number }
  activeOrders: {
    id: number
    status: string
    deliveryMethod: string
    paymentMethod: string
    paymentStatus: string
    expectedOn: string | null
    customer: string
    amount: number
  }[]
  crops: {
    growing: number
    nextHarvests: { id: number; crop: string; harvestStart: string; harvestEnd: string; attention: 'harvest-now' | 'overdue' | null }[]
    problems: { id: number; type: string; observedOn: string; plantingId: number; crop: string }[]
  }
  products: { live: number; total: number; topThisMonth: { name: string; unit: string; quantity: number; revenue: number } | null }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

type Tone = 'red' | 'amber' | 'gray'
interface Task { tone: Tone; icon: ElementType; text: ReactNode; href: string }

/** What needs the farmer, most urgent first. Only what applies. */
function tasks(a: Overview['attention']): Task[] {
  const t: Task[] = []
  if (a.id === 'missing') t.push({ tone: 'red', icon: IdCard, href: '/farmer/profile', text: <><b>Verify your ID</b> so you can list products</> })
  if (a.refundsOwed) t.push({ tone: 'red', icon: Undo2, href: '/farmer/orders', text: <><b>{plural(a.refundsOwed, 'GCash refund')}</b> owed to customers</> })
  if (a.overdue) t.push({ tone: 'red', icon: AlertTriangle, href: '/farmer/crops', text: <><b>{plural(a.overdue, 'planting')}</b> past the harvest window: record the harvest or what happened</> })
  if (a.suspended) t.push({ tone: 'red', icon: ShieldAlert, href: '/farmer/products', text: <><b>{plural(a.suspended, 'listing')} suspended</b>: fix and resubmit</> })
  if (a.newOrders) t.push({ tone: 'amber', icon: ShoppingCart, href: '/farmer/orders', text: <><b>{plural(a.newOrders, 'new order')}</b> to accept or reject</> })
  if (a.paymentsToCheck) t.push({ tone: 'amber', icon: Wallet, href: '/farmer/orders', text: <><b>{plural(a.paymentsToCheck, 'GCash payment')}</b> to check in your GCash app</> })
  if (a.readyToHandOver) t.push({ tone: 'amber', icon: Truck, href: '/farmer/orders', text: <><b>{plural(a.readyToHandOver, 'accepted order')}</b> to ship or get ready for pickup</> })
  if (a.harvestNow) t.push({ tone: 'amber', icon: Scissors, href: '/farmer/crops', text: <><b>{plural(a.harvestNow, 'planting')}</b> ready to harvest</> })
  if (a.outOfStock) t.push({ tone: 'amber', icon: PackageX, href: '/farmer/products', text: <><b>{plural(a.outOfStock, 'product')} out of stock</b>: customers can&apos;t order {a.outOfStock === 1 ? 'it' : 'them'}</> })
  if (a.lowStock) t.push({ tone: 'amber', icon: Package, href: '/farmer/products', text: <><b>{plural(a.lowStock, 'product')} running low</b> ({LOW_STOCK_THRESHOLD} or fewer left)</> })
  if (a.unreadMessages) t.push({ tone: 'amber', icon: MessageCircle, href: '/farmer/messages', text: <><b>{plural(a.unreadMessages, 'unread message')}</b> or notices</> })
  if (a.pendingReview) t.push({ tone: 'gray', icon: Clock, href: '/farmer/products', text: <>{plural(a.pendingReview, 'listing')} waiting for the cooperative&apos;s review</> })
  if (a.id === 'in_review') t.push({ tone: 'gray', icon: IdCard, href: '/farmer/profile', text: <>Your ID is being reviewed</> })
  return t
}

const TONE: Record<Tone, string> = {
  red: 'text-red-600 bg-red-50',
  amber: 'text-amber-700 bg-amber-50',
  gray: 'text-gray-500 bg-gray-100',
}

function Card({ title, icon: Icon, href, linkText, children, className = '' }: {
  title: string; icon: ElementType; href?: string; linkText?: string; children: ReactNode; className?: string
}) {
  return (
    <section className={`bg-white rounded-lg border border-gray-200 shadow-sm ${className}`}>
      <div className="flex items-center gap-2 px-5 pt-4 pb-3 border-b border-gray-100">
        <Icon size={16} className="text-paddy shrink-0" />
        <h2 className="text-sm font-semibold text-soil">{title}</h2>
        {href && (
          <Link href={href} className="ml-auto inline-flex items-center gap-0.5 text-xs font-medium text-paddy hover:underline">
            {linkText} <ChevronRight size={13} />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}

function Tile({ label, icon: Icon, value, note, sub, href }: {
  label: string; icon: ElementType; value: string; note?: ReactNode; sub?: ReactNode; href: string
}) {
  return (
    <Link href={href} className="bg-white rounded-lg border border-gray-200 shadow-sm p-3.5 sm:p-5 hover:border-paddy/40 transition-colors">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm text-gray-500 min-w-0 truncate">{label}</span>
        <Icon size={18} className="text-paddy shrink-0 ml-2" />
      </div>
      <p className="text-xl sm:text-2xl font-bold text-soil tabular break-all">{value}</p>
      {note && <p className="text-xs text-gray-500 mt-1">{note}</p>}
      {sub && <p className="text-xs text-gray-600 mt-2 pt-2 border-t border-gray-100">{sub}</p>}
    </Link>
  )
}

/** "₱1,200.00 more than November", for the revenue tile. */
function versusLastMonth(now: number, before: number, lastMonthName: string) {
  if (before === 0 && now === 0) return `No sales in ${lastMonthName} either`
  if (before === 0) return `No sales in ${lastMonthName}`
  const diff = now - before
  if (diff === 0) return `Same as ${lastMonthName}`
  return (
    <span className={diff > 0 ? 'text-paddy' : 'text-red-600'}>
      {diff > 0 ? '▲' : '▼'} {fmtMoney(Math.abs(diff))} {diff > 0 ? 'more' : 'less'} than {lastMonthName}
    </span>
  )
}

export default function FarmerOverviewPage() {
  const { token, user } = useAuth()
  const live = useLiveVersion()
  const [data, setData] = useState<Overview | null>(null)
  const [failed, setFailed] = useState(false)
  const [advisory, setAdvisory] = useState<AdvisoryGroup[]>([])
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([])

  useEffect(() => {
    if (!token || !user) return
    const headers = { Authorization: `Bearer ${token}` }

    // Announcements for everyone or for farmers. The API picks them by the
    // caller's role, so this request has to be signed in.
    fetch('/api/announcements', { headers })
      .then((r) => r.json())
      .then((d) => { if (Array.isArray(d)) setAnnouncements(d) })
      .catch(() => {})
    fetch('/api/farmer/advisory', { headers })
      .then((r) => r.json())
      .then((d) => { if (Array.isArray(d)) setAdvisory(d) })
      .catch(() => {})
    fetch('/api/farmer/overview', { headers })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: Overview) => { setData(d); setFailed(false) })
      .catch(() => setFailed(true))
  }, [token, user, live])

  if (!data && !failed) {
    return (
      <div className="flex items-center justify-center h-64 text-gray-500">
        <Loader2 size={28} className="animate-spin" />
      </div>
    )
  }

  const todo = data ? tasks(data.attention) : []
  const monthName = data ? periodLabel(data.month).split(' ')[0] : ''
  // The month before (January's is December): month numbers 1-12, Date months 0-11.
  const lastMonthName = data
    ? new Date(Date.UTC(2000, (Number(data.month.slice(5)) + 10) % 12, 1)).toLocaleDateString('en-PH', { month: 'long', timeZone: 'UTC' })
    : ''
  const s = data?.sales
  const inc = data?.expectedIncome

  return (
    <div className="p-4 sm:p-8">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-soil">Welcome, {user?.name}</h1>
          <p className="text-sm text-gray-500 mt-1">
            {data ? new Date(`${data.today}T00:00:00Z`).toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }) : 'Your farm at a glance'}
          </p>
          <div className="flex flex-wrap gap-2 mt-4">
            <Link href="/farmer/products/new" className="inline-flex items-center gap-1.5 px-3 py-2 bg-paddy text-white text-sm font-medium rounded-lg hover:bg-paddy-deep transition-colors">
              <Plus size={15} /> Add product
            </Link>
            <Link href="/farmer/crops/new" className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-gray-200 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors">
              <Sprout size={15} /> Record a planting
            </Link>
            <Link href="/farmer/reports" className="inline-flex items-center gap-1.5 px-3 py-2 bg-white border border-gray-200 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50 transition-colors">
              <BarChart2 size={15} /> Reports
            </Link>
          </div>
        </div>
        <WeatherWidget />
      </div>

      {failed && (
        <p className="mb-6 text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          Your farm&apos;s figures could not be loaded. Refresh the page to try again.
        </p>
      )}

      {data && s && inc && (
        <>
          {/* What needs the farmer, linked to where it's done */}
          <Card title="Needs your attention" icon={AlertTriangle} className="mb-6">
            {todo.length === 0 ? (
              <p className="px-5 py-4 text-sm text-gray-600 flex items-center gap-2">
                <CheckCircle2 size={17} className="text-paddy" /> Nothing needs you right now.
              </p>
            ) : (
              <ul className="divide-y divide-gray-100">
                {todo.map((t, i) => (
                  <li key={i}>
                    <Link href={t.href} className="flex items-center gap-3 px-5 py-2.5 text-sm text-gray-700 hover:bg-gray-50 [&_b]:font-semibold [&_b]:text-soil">
                      <span className={`w-7 h-7 rounded-full grid place-items-center shrink-0 ${TONE[t.tone]}`}><t.icon size={15} /></span>
                      <span className="min-w-0 flex-1">{t.text}</span>
                      <ChevronRight size={15} className="text-gray-400 shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {/* This month, with today underneath */}
          <h2 className="text-sm font-semibold text-gray-700 mb-3">{periodLabel(data.month)}</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-8">
            <Tile
              label="Revenue" icon={TrendingUp} href="/farmer/reports" value={fmtMoney(s.thisMonth.revenue)}
              note={versusLastMonth(s.thisMonth.revenue, s.lastMonth.revenue, lastMonthName)}
              sub={<>Today: <b className="text-soil">{fmtMoney(s.today.revenue)}</b></>}
            />
            <Tile
              label="Transactions" icon={ShoppingCart} href="/farmer/reports" value={String(s.thisMonth.transactions)}
              note={`Delivered, of ${plural(s.thisMonth.ordersPlaced, 'order')} placed`}
              sub={<>Today: <b className="text-soil">{s.today.transactions}</b> delivered, {s.today.ordersPlaced} placed</>}
            />
            <Tile
              label="Profit" icon={Coins} href="/farmer/reports" value={fmtMoney(s.thisMonth.profit)}
              note={`Revenue minus ${fmtMoney(s.thisMonth.expenses)} expenses`}
              sub={s.thisMonth.expenses === 0 ? 'Record expenses on your plantings' : `Expenses spent in ${monthName}`}
            />
            <Tile
              label="Expected Income" icon={Sprout} href="/farmer/crops"
              value={inc.counted ? fmtPesos(inc.total) : '—'}
              note={inc.counted ? 'Estimate from growing crops' : inc.missing > 0 ? 'Add expected yields to your plantings' : 'Record a planting to see an estimate'}
              sub={`${plural(data.crops.growing, 'planting')} growing`}
            />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-8">
            <Card title="Active orders" icon={ShoppingCart} href="/farmer/orders" linkText="All orders">
              {data.activeOrders.length === 0 ? (
                <p className="px-5 py-4 text-sm text-gray-500">No orders in progress.</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {data.activeOrders.map((o) => (
                    <li key={o.id}>
                      <Link href="/farmer/orders" className="flex items-center gap-3 px-5 py-2.5 text-sm hover:bg-gray-50">
                        <span className="hidden sm:inline text-gray-400 tabular w-10 shrink-0">#{o.id}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-gray-800">{o.customer}</span>
                          <span className="block text-xs text-gray-500">
                            {o.deliveryMethod === 'delivery' ? 'Delivery' : 'Pickup'} · {o.paymentMethod === 'gcash' ? 'GCash' : 'Cash'}
                            {o.paymentStatus === 'submitted' && <span className="text-amber-700"> · payment to check</span>}
                            {o.expectedOn && <> · {o.deliveryMethod === 'delivery' ? 'by' : 'ready'} {fmtDay(o.expectedOn)}</>}
                          </span>
                        </span>
                        <span className={`text-xs px-2 py-0.5 rounded-full shrink-0 ${ORDER_STATUS_COLORS[o.status] ?? 'bg-gray-100 text-gray-700'}`}>
                          {orderStatusLabel(o.status, o.deliveryMethod)}
                        </span>
                        <span className="tabular text-soil font-medium shrink-0 sm:w-24 text-right">{fmtMoney(o.amount)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="Crops" icon={Sprout} href="/farmer/crops" linkText="Crop Monitor">
              <div className="px-5 py-3">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Harvests due now or within 2 weeks</p>
                {data.crops.nextHarvests.length === 0 ? (
                  <p className="text-sm text-gray-500">
                    {data.crops.growing === 0 ? 'No crops growing. Record a planting to follow it here.' : 'None due yet.'}
                  </p>
                ) : (
                  <ul className="space-y-1.5">
                    {data.crops.nextHarvests.map((p) => {
                      const badge = plantingBadge({ status: 'growing', attention: p.attention })
                      return (
                        <li key={p.id}>
                          <Link href={`/farmer/crops/${p.id}`} className="flex items-center gap-2 text-sm hover:underline">
                            <span className="text-gray-800 min-w-0 truncate">{p.crop}</span>
                            <span className="text-xs text-gray-500 shrink-0">{fmtDay(p.harvestStart)} – {fmtDay(p.harvestEnd)}</span>
                            {p.attention && <span className={`ml-auto text-xs px-2 py-0.5 rounded-full shrink-0 ${badge.cls}`}>{badge.label}</span>}
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </div>
              {data.crops.problems.length > 0 && (
                <div className="px-5 py-3 border-t border-gray-100">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-2">Problems you reported (2 weeks)</p>
                  <ul className="space-y-1.5">
                    {data.crops.problems.map((l) => {
                      const kind = LOG_TYPES.find((k) => k.value === l.type)
                      const Icon = kind?.icon ?? Bug
                      return (
                        <li key={l.id}>
                          <Link href={`/farmer/crops/${l.plantingId}`} className="flex items-center gap-2 text-sm hover:underline">
                            <Icon size={14} className={kind?.cls ?? 'text-red-600'} />
                            <span className="text-gray-800">{kind?.label ?? 'Problem'} on {l.crop}</span>
                            <span className="ml-auto text-xs text-gray-500 shrink-0">{fmtDay(l.observedOn)}</span>
                          </Link>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
              <div className="px-5 py-3 border-t border-gray-100 text-sm text-gray-600 flex flex-wrap gap-x-4 gap-y-1">
                <Link href="/farmer/products" className="hover:underline">
                  <b className="text-soil">{data.products.live}</b> of {plural(data.products.total, 'listing')} on sale
                </Link>
                <span>
                  Best seller in {monthName}:{' '}
                  {data.products.topThisMonth
                    ? <b className="text-soil">{data.products.topThisMonth.name} ({data.products.topThisMonth.quantity.toLocaleString('en-PH', { maximumFractionDigits: 2 })} {data.products.topThisMonth.unit})</b>
                    : 'none yet'}
                </span>
              </div>
            </Card>
          </div>
        </>
      )}

      <WeatherForecast className="mb-8" />

      <MarketAlertsCard token={token} />

      {/* Announcements from the cooperative */}
      {announcements.length > 0 && (
        <div className="mb-8">
          <AnnouncementBoard announcements={announcements} shown={ANNOUNCEMENTS_SHOWN} heading="From the cooperative" />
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
    </div>
  )
}
