'use client'
import { useCallback } from 'react'
import SignupForm from '@/components/v3-onboarding/SignupForm'
import type { MissingFields, OnboardingSubmission, PolicyDocuments } from '@/components/v3-onboarding/form-model'

type Props = { newAccount: boolean; missing: MissingFields; initialDisplayName: string; policies: PolicyDocuments; currentYear: number; destination: string; expectedId: string }
const endpoint = '/api/onlineteacherv3/onboarding'
async function send(body: object, signal?: AbortSignal) {
  const response = await fetch(endpoint, { method: 'POST', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
  const result = await response.json()
  return { response, result }
}
export default function OnboardingClient({ destination, expectedId, ...props }: Props) {
  const checkUsername = useCallback(async (username: string, signal: AbortSignal) => {
    const { response, result } = await send({ action: 'availability', username, expectedId }, signal)
    if (!response.ok || typeof result.available !== 'boolean') throw new Error('Unavailable')
    return result.available as boolean
  }, [expectedId])
  const submitOnboarding = useCallback(async (submission: OnboardingSubmission): Promise<{ok: true}|{ok: false; message: string}> => {
    const { response, result } = await send({ action: 'complete', ...submission, expectedId })
    if (!response.ok || result.ok !== true) return { ok: false, message: typeof result.message === 'string' ? result.message : 'Could not save your information.' }
    window.location.replace(destination)
    return { ok: true }
  }, [destination, expectedId])
  return <SignupForm {...props} checkUsername={checkUsername} submitOnboarding={submitOnboarding} />
}
