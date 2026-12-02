'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Bell } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { useLiveVersion } from '@/contexts/LiveUpdatesContext'
import MessagesShell from '@/components/MessagesShell'
import { when } from '@/components/ConversationList'

interface Notice { id: number; title: string; read: boolean; createdAt: string }

/** The farmer's Messages: notices and conversations on the left, the open one on the right. */
export default function FarmerMessagesLayout({ children }: { children: React.ReactNode }) {
  const { token } = useAuth()
  const live = useLiveVersion()
  const pathname = usePathname()
  const [notices, setNotices] = useState<Notice[]>([])

  useEffect(() => {
    if (!token) return
    fetch('/api/notices', { headers: { Authorization: `Bearer ${token}` } })
      .then((r) => r.json())
      .then((n) => { if (Array.isArray(n)) setNotices(n) })
  }, [token, live, pathname])

  const unreadNotices = notices.filter((n) => !n.read).length
  const onNotices = pathname === '/farmer/messages/notices'

  return (
    // The farmer portal's content area already sits below the navbar.
    <div className="h-full lg:p-6">
      <MessagesShell
        basePath="/farmer/messages"
        className="h-full"
        empty={<p>No messages yet. Customers can message you from your farmer page.</p>}
        above={
          // System notices (e.g. a suspended listing): always first, can't be deleted
          notices.length > 0 && (
            <Link
              href="/farmer/messages/notices"
              aria-current={onNotices ? 'page' : undefined}
              className={`mb-2 flex items-center gap-3 px-3 py-3 rounded-lg border transition-colors ${
                onNotices ? 'bg-shoot/50 border-paddy/30' : 'bg-white border-gray-200 hover:bg-gray-50'
              }`}
            >
              <div className="w-10 h-10 rounded-full bg-red-50 flex items-center justify-center shrink-0">
                <Bell size={18} className="text-red-600" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <p className="font-medium text-soil text-sm">MaVeFaCo notices</p>
                  {unreadNotices > 0 && (
                    <span className="ml-auto bg-red-600 text-white text-xs font-bold px-2 py-0.5 rounded-full">{unreadNotices}</span>
                  )}
                </div>
                <p className="text-xs text-gray-500 truncate mt-0.5">{notices[0].title}</p>
              </div>
              <p className="text-xs text-gray-500 shrink-0">{when(notices[0].createdAt)}</p>
            </Link>
          )
        }
      >
        {children}
      </MessagesShell>
    </div>
  )
}
