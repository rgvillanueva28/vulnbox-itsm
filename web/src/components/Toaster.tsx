import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { dismissToast, useToasts, type ToastKind } from '@/lib/toast'
import { cn } from '@/lib/utils'

const STYLE: Record<ToastKind, string> = {
  success: 'border-green-600/40 bg-green-50 text-green-900',
  error: 'border-destructive/40 bg-red-50 text-red-900',
  info: 'border-border bg-background text-foreground',
}
const ICON = { success: CheckCircle2, error: AlertCircle, info: Info }

export function Toaster() {
  const toasts = useToasts()
  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[100] flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-2" aria-live="polite">
      {toasts.map((t) => {
        const Icon = ICON[t.kind]
        return (
          <div key={t.id} role={t.kind === 'error' ? 'alert' : 'status'} className={cn('pointer-events-auto flex items-start gap-2 rounded-md border p-3 text-sm shadow-lg', STYLE[t.kind])}>
            <Icon className="mt-0.5 h-4 w-4 shrink-0" />
            <span className="min-w-0 flex-1 break-words">{t.message}</span>
            <button type="button" aria-label="Dismiss" onClick={() => dismissToast(t.id)} className="opacity-60 hover:opacity-100">
              <X className="h-4 w-4" />
            </button>
          </div>
        )
      })}
    </div>
  )
}
