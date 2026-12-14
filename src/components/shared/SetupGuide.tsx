import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Check, ChevronDown, ChevronUp } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useSetupSteps } from '@/hooks/useSetupSteps'
import { cn } from '@/lib/utils'

const KEY = 'nexotime.setupGuide.collapsed'

/** Collapsed by choice (remembered), or by default on a phone so it does not cover the screen. */
function startCollapsed(): boolean {
  try {
    const saved = localStorage.getItem(KEY)
    return saved ? saved === '1' : window.innerWidth < 640
  } catch {
    return false
  }
}

/**
 * "Primeros pasos", at the bottom of the panel while a new company still lacks its branch, its schedule or its
 * first employee. It disappears by itself once the three exist.
 */
export function SetupGuide() {
  const navigate = useNavigate()
  const { steps, pending } = useSetupSteps()
  const [collapsed, setCollapsed] = useState(startCollapsed)
  if (!pending) return null

  const left = steps.filter((s) => !s.done).length
  const toggle = () => {
    const next = !collapsed
    setCollapsed(next)
    try {
      localStorage.setItem(KEY, next ? '1' : '0')
    } catch {
      /* ignore */
    }
  }

  return (
    <aside
      aria-label="Primeros pasos"
      className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))] z-30 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-border bg-card shadow-xl shadow-slate-900/15"
    >
      <button type="button" onClick={toggle} aria-expanded={!collapsed} className="flex w-full items-center gap-2 px-4 py-3 text-left">
        <span className="flex h-6 min-w-6 items-center justify-center rounded-full bg-destructive px-1.5 text-xs font-bold text-destructive-foreground">
          {left}
        </span>
        <span className="flex-1 text-sm font-semibold">Primeros pasos para empezar</span>
        {collapsed ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
      </button>
      {collapsed ? null : (
        <ol className="space-y-1 border-t border-border p-2">
          {steps.map((step, i) => (
            <li key={step.id} className="flex items-center gap-3 rounded-lg px-2 py-2">
              <span
                className={cn(
                  'flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold',
                  step.done
                    ? 'bg-success/15 text-success'
                    : step.blocked
                      ? 'bg-muted text-muted-foreground'
                      : 'bg-destructive/10 text-destructive ring-1 ring-destructive/40',
                )}
              >
                {step.done ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : i + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className={cn('block text-sm font-medium', step.done && 'text-muted-foreground line-through')}>{step.title}</span>
                {step.done ? null : <span className="block text-xs text-muted-foreground">{step.hint}</span>}
              </span>
              {step.done || step.blocked ? null : (
                <Button size="sm" onClick={() => navigate(step.to)}>
                  Ir
                </Button>
              )}
            </li>
          ))}
        </ol>
      )}
    </aside>
  )
}
