import { useState } from 'react'

import { useAuth } from '@/features/auth/useAuth'
import { todayInColombo } from '@/lib/format'

import { useLastRequester } from './api'
import type { RequestValues } from './userForm'

/**
 * The request part of a new form, filled in as far as it can be: whoever asked last time,
 * approved by the person logged in, and today's date. The defaults hold until something is typed.
 */
export function useRequestDraft(): [RequestValues, (v: RequestValues) => void] {
  const { profile } = useAuth()
  const last = useLastRequester()
  const [typed, setTyped] = useState<RequestValues | null>(null)
  const today = todayInColombo()
  return [
    typed ?? {
      requested_by: last.data ?? '',
      requested_on: today,
      approved_by: profile?.full_name ?? '',
      approved_on: today,
      it_notes: '',
      notes: '',
    },
    setTyped,
  ]
}
