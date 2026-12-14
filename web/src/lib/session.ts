import { useSyncExternalStore } from 'react'
import { clearToken } from '@/lib/api'
import type { User } from '@/types'

const USER_KEY = 'itsm_user'
const listeners = new Set<() => void>()

function load(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY)
    return raw ? (JSON.parse(raw) as User) : null
  } catch {
    return null
  }
}

let current: User | null = load()

export function setUser(user: User | null): void {
  current = user
  if (user) localStorage.setItem(USER_KEY, JSON.stringify(user))
  else localStorage.removeItem(USER_KEY)
  listeners.forEach((listener) => listener())
}

export function clearSession(): void {
  clearToken()
  setUser(null)
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function useUser(): User | null {
  return useSyncExternalStore(subscribe, () => current)
}
