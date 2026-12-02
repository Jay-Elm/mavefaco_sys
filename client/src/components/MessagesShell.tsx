'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ArrowLeft, MessageCircle } from 'lucide-react'
import ConversationList from '@/components/ConversationList'

/**
 * Messages laid out like a chat app: on a computer the conversations sit
 * on the left and the open one fills the rest of the screen; on a phone
 * the list and the conversation take turns, with a back arrow.
 */
export default function MessagesShell({
  basePath,
  empty,
  above,
  className,
  children,
}: {
  /** e.g. /customer/messages */
  basePath: string
  /** Shown in the list when there are no conversations. */
  empty: ReactNode
  /** Pinned first in the list (the farmer's notices). */
  above?: ReactNode
  /** The height to fill, which differs between the customer and farmer pages. */
  className: string
  /** The right pane: a conversation, or a "pick one" placeholder. */
  children: ReactNode
}) {
  const pathname = usePathname()
  // Anything below /messages (a conversation, the farmer's notices) is open.
  const open = pathname !== basePath
  const activeId = Number(pathname.slice(basePath.length + 1)) || null

  return (
    <div className={`flex bg-white lg:border lg:border-gray-200 lg:rounded-card overflow-hidden ${className}`}>
      <aside className={`${open ? 'hidden lg:flex' : 'flex'} w-full lg:w-[340px] xl:w-[380px] shrink-0 flex-col min-h-0 lg:border-r lg:border-gray-200`}>
        <div className="flex items-center gap-2.5 px-4 pt-4 pb-3">
          <MessageCircle size={20} className="text-paddy" aria-hidden="true" />
          <h1 className="font-display text-3xl font-bold text-soil leading-none">Messages</h1>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-3 pb-3">
          <ConversationList basePath={basePath} empty={empty} above={above} activeId={activeId} variant="pane" />
        </div>
      </aside>
      <section className={`${open ? 'flex' : 'hidden lg:flex'} flex-1 min-w-0 min-h-0 flex-col bg-field/40`}>
        {open && (
          <Link
            href={basePath}
            className="lg:hidden flex items-center gap-2 px-4 py-2.5 border-b border-gray-200 bg-white text-sm text-gray-600 hover:text-paddy"
          >
            <ArrowLeft size={16} aria-hidden="true" /> All conversations
          </Link>
        )}
        <div className="flex-1 min-h-0 flex flex-col">{children}</div>
      </section>
    </div>
  )
}

/** The right pane when no conversation is open (computers only). */
export function PickConversation() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center text-center text-gray-500 px-6">
      <MessageCircle size={40} className="mb-3 text-gray-300" aria-hidden="true" />
      <p className="font-medium text-soil">Choose a conversation</p>
      <p className="text-sm mt-1">Your messages open here.</p>
    </div>
  )
}
