'use client'

import { useState } from 'react'
import { useParams } from 'next/navigation'
import MessageThread from '@/components/MessageThread'

export default function CustomerConversationPage() {
  const params = useParams()
  const otherId = Number(params.userId)
  const [otherName, setOtherName] = useState('Farmer')

  return <MessageThread key={otherId} otherId={otherId} otherName={otherName} onOtherName={setOtherName} />
}
