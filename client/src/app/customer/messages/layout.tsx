'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import MessagesShell from '@/components/MessagesShell'

/** The customer's Messages: conversations on the left, the open one on the right. */
export default function CustomerMessagesLayout({ children }: { children: React.ReactNode }) {
  const { isAuthenticated, loading } = useAuth()
  const router = useRouter()

  useEffect(() => {
    if (!loading && !isAuthenticated) router.replace('/login')
  }, [loading, isAuthenticated, router])

  if (loading || !isAuthenticated) return (
    <div className="flex items-center justify-center py-20 text-gray-500">
      <Loader2 size={28} className="animate-spin" />
    </div>
  )

  return (
    // Fills the screen below the 4rem navbar, so only the lists scroll.
    <div className="h-[calc(100dvh-4rem)] lg:p-6">
      <MessagesShell
        basePath="/customer/messages"
        className="h-full max-w-[1400px] mx-auto"
        empty={
          <>
            <p>No messages yet.</p>
            <Link href="/products" className="mt-3 inline-block text-paddy text-sm font-medium hover:underline">
              Browse products and contact a farmer →
            </Link>
          </>
        }
      >
        {children}
      </MessagesShell>
    </div>
  )
}
