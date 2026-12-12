'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useAuth } from '@/contexts/AuthContext'
import { MenuDot, NavBadge, useNavBadges } from '@/components/NavBadge'
import {
  LayoutDashboard, Users, Tag, Package, ShoppingCart,
  ScrollText, BarChart2, Megaphone, Globe, Loader2, Menu, Sprout, CalendarRange, Bug, TrendingUp,
} from 'lucide-react'

type NavLink = { href: string; label: string; icon: typeof LayoutDashboard; exact?: boolean; adminOnly?: boolean }

// Grouped by job, most used first. Managers see everything but the admin-only links.
const NAV_GROUPS: { heading: string | null; links: NavLink[] }[] = [
  { heading: null, links: [{ href: '/dashboard', label: 'Overview', icon: LayoutDashboard, exact: true }] },
  {
    heading: 'Store',
    links: [
      { href: '/dashboard/orders', label: 'Orders', icon: ShoppingCart },
      { href: '/dashboard/products', label: 'Products', icon: Package },
      { href: '/dashboard/categories', label: 'Categories', icon: Tag },
    ],
  },
  {
    heading: 'Crops',
    links: [
      { href: '/dashboard/market', label: 'Market', icon: TrendingUp },
      { href: '/dashboard/supply', label: 'Supply', icon: CalendarRange },
      { href: '/dashboard/advisory', label: 'Crop Advisory', icon: Bug },
      { href: '/dashboard/crop-types', label: 'Crop Types', icon: Sprout },
    ],
  },
  { heading: 'People', links: [{ href: '/dashboard/users', label: 'Users', icon: Users }] },
  {
    heading: 'Content',
    links: [
      { href: '/dashboard/announcements', label: 'Announcements', icon: Megaphone },
      { href: '/dashboard/site', label: 'Site Content', icon: Globe, adminOnly: true },
    ],
  },
  {
    heading: 'Records',
    links: [
      { href: '/dashboard/reports', label: 'Reports', icon: BarChart2 },
      { href: '/dashboard/audit-logs', label: 'Audit Logs', icon: ScrollText, adminOnly: true },
    ],
  },
]

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, isAuthenticated, loading } = useAuth()
  const router = useRouter()
  const pathname = usePathname()
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const badges = useNavBadges()

  // Close sidebar on route change (mobile). Adjusted during render rather
  // than in an effect so the old open state never paints on the new page.
  const [prevPathname, setPrevPathname] = useState(pathname)
  if (pathname !== prevPathname) {
    setPrevPathname(pathname)
    setSidebarOpen(false)
  }

  useEffect(() => {
    if (loading) return
    if (!isAuthenticated) { router.replace('/login'); return }
    if (user?.role !== 'admin' && user?.role !== 'manager') router.replace('/')
  }, [loading, isAuthenticated, user, router])

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] text-gray-500">
        <Loader2 size={32} className="animate-spin" />
      </div>
    )
  }

  if (!isAuthenticated || (user?.role !== 'admin' && user?.role !== 'manager')) return null

  const groups = NAV_GROUPS
    .map((g) => ({ ...g, links: g.links.filter((l) => !l.adminOnly || user.role === 'admin') }))
    .filter((g) => g.links.length > 0)

  return (
    <div className="flex h-[calc(100vh-4rem)] overflow-hidden">

      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/50 z-20"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar: w-46 (184px) just fits the longest link, "Announcements" */}
      <aside
        className={`
          fixed lg:static inset-y-0 left-0 z-30
          w-46 shrink-0 bg-soil text-white/75 flex flex-col overflow-y-auto border-t border-white/10
          transition-transform duration-200
          ${sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}
        `}
      >
        <div className="px-4 py-5 border-b border-white/10">
          <p className="text-xs text-white/60">
            {user.role === 'admin' ? 'Administrator' : 'Manager'}
          </p>
          <p className="text-sm font-medium text-white mt-0.5 truncate">{user.name}</p>
        </div>

        <nav className="flex-1 py-3 px-2" aria-label="Dashboard">
          {groups.map((g) => (
            <div key={g.heading ?? 'top'} className="mb-1">
              {g.heading && <p className="px-3 pt-2 pb-0.5 text-[10.5px] font-semibold uppercase tracking-wider text-white/40">{g.heading}</p>}
              <div className="space-y-0.5">
                {g.links.map(({ href, label, icon: Icon, exact }) => {
                  const active = exact ? pathname === href : pathname.startsWith(href + '/') || pathname === href
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? 'page' : undefined}
                      className={`flex items-center gap-3 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
                        active ? 'bg-white/10 text-white shadow-[inset_3px_0_0_var(--color-calamansi)]' : 'hover:bg-white/10 hover:text-white'
                      }`}
                    >
                      <Icon size={16} className="shrink-0" />
                      <span className="whitespace-nowrap">{label}</span>
                      <NavBadge count={badges[href]} />
                    </Link>
                  )
                })}
              </div>
            </div>
          ))}
        </nav>
      </aside>

      {/* Main content */}
      {/* relative: screen-reader-only text (absolute) stays inside this scroll area instead of stretching the page */}
      <div className="relative flex-1 bg-field overflow-y-auto min-w-0">
        {/* Mobile top bar */}
        <div className="lg:hidden flex items-center gap-3 px-4 py-3 bg-white border-b border-gray-200 sticky top-0 z-10">
          <button
            onClick={() => setSidebarOpen(true)}
            className="relative p-1.5 rounded-lg hover:bg-gray-100 transition-colors text-gray-600"
            aria-label="Open menu"
          >
            <Menu size={20} />
            <MenuDot badges={badges} />
          </button>
          <span className="text-sm font-semibold text-soil truncate">
            {user.role === 'admin' ? 'Administrator' : 'Manager'}: {user.name}
          </span>
        </div>

        {children}
      </div>
    </div>
  )
}
