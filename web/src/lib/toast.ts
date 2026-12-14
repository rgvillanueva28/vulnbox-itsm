import { useSyncExternalStore } from 'react'

export type ToastKind = 'success' | 'error' | 'info'
export interface ToastItem {
  id: number
  kind: ToastKind
  message: string
}

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<() => void>()

function emit(): void {
  listeners.forEach((l) => l())
}

export function dismissToast(id: number): void {
  items = items.filter((t) => t.id !== id)
  emit()
}

function push(kind: ToastKind, message: string): void {
  const id = nextId++
  items = [...items, { id, kind, message }]
  emit()
  window.setTimeout(() => dismissToast(id), kind === 'error' ? 8000 : 4000)
}

export const toast = {
  success: (message: string) => push('success', message),
  error: (message: string) => push('error', message),
  info: (message: string) => push('info', message),
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function useToasts(): ToastItem[] {
  return useSyncExternalStore(subscribe, () => items)
}
