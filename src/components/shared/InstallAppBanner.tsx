import { useState } from 'react'
import { ArrowDown, ArrowUpRight, Check, Download, Ellipsis, EllipsisVertical, MonitorDown, Share, SquarePlus, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useInstallApp } from '@/hooks/useInstallApp'
import { dismissInstall, installDismissed, installSteps, shouldOfferInstall, type StepIcon } from '@/lib/installApp'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'
import { useDataStore } from '@/store/dataStore'

const STEP_ICONS: Record<StepIcon, typeof Share> = {
  share: Share,
  more: Ellipsis,
  addToHome: SquarePlus,
  menu: EllipsisVertical,
  install: MonitorDown,
  done: Check,
}

/**
 * Invites whoever opened NEXOTIME in a browser tab to install it: its own icon, full screen, no address bar.
 * Only for an account that is signed in, only while it is still a tab (once opened from the icon it is gone),
 * and "Ahora no" silences it for two weeks.
 */
export function InstallAppBanner({ floating = false, audience = 'staff' }: { floating?: boolean; audience?: 'staff' | 'employee' }) {
  const authenticated = useAuthStore((s) => s.status === 'authenticated')
  const live = useDataStore((s) => s.mode === 'live')
  // The employee's screen has its own sign-in (number + PIN), not a company session.
  const signedIn = audience === 'employee' || (authenticated && live)
  const { platform, nativePrompt, standalone, inAppBrowser, install } = useInstallApp()
  const [dismissed, setDismissed] = useState(() => {
    try {
      return installDismissed(window.localStorage)
    } catch {
      return false
    }
  })
  const [help, setHelp] = useState(false)

  const offer = shouldOfferInstall({ signedIn, standalone, dismissed, platform, nativePrompt, inAppBrowser })
  const how = installSteps(platform, audience)
  // Safari keeps its buttons at the bottom on an iPhone and at the top right on an iPad.
  const bigScreen = typeof window !== 'undefined' && window.innerWidth >= 700

  const hide = () => {
    try {
      dismissInstall(window.localStorage)
    } catch {
      /* ignore */
    }
    setDismissed(true)
  }

  const start = async () => {
    const result = await install()
    if (result === 'manual') setHelp(true)
  }

  return (
    <>
      {offer ? (
        <div
          role="region"
          aria-label="Instalar NEXOTIME como aplicación"
          className={cn(
            'flex items-center gap-3 bg-slate-900 px-3 py-2 text-sm text-slate-100',
            floating && 'fixed inset-x-3 top-[max(0.75rem,env(safe-area-inset-top))] z-40 mx-auto max-w-2xl rounded-xl shadow-xl shadow-slate-900/30',
          )}
        >
          <span className="hidden shrink-0 rounded bg-sky-500 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-white sm:inline">Nuevo</span>
          <p className="min-w-0 flex-1 leading-snug">
            <span className="font-semibold">{audience === 'employee' ? 'Pon el ícono en tu celular.' : 'Instala NEXOTIME como app.'}</span>{' '}
            <span className="hidden text-slate-300 sm:inline">Se abre en pantalla completa, con su propio ícono y sin la barra del navegador.</span>
          </p>
          <Button size="sm" className="shrink-0 bg-white text-slate-900 shadow-none hover:bg-slate-100" onClick={() => void start()}>
            <Download className="h-4 w-4" /> Instalar app
          </Button>
          <button
            type="button"
            onClick={hide}
            aria-label="Ahora no"
            title="Ahora no (vuelve a preguntar en 2 semanas)"
            className="shrink-0 rounded-md p-1.5 text-slate-400 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : null}

      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{how.title}</DialogTitle>
            <DialogDescription>Así NEXOTIME queda como una app más de tu equipo.</DialogDescription>
          </DialogHeader>
          <ol className="space-y-3 text-sm">
            {how.steps.map((step, i) => (
              <li key={step.text} className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                  {i + 1}
                </span>
                <span className="min-w-0 flex-1 pt-0.5">
                  {step.text}
                  {/* The buttons to look for, drawn as the phone shows them. */}
                  <span className="mt-2 flex gap-2" aria-hidden>
                  {step.icons?.map((icon) => {
                    const Icon = STEP_ICONS[icon]
                    return (
                      <span key={icon} className="flex h-11 w-11 items-center justify-center rounded-xl border border-border bg-secondary text-sky-600">
                        <Icon className="h-6 w-6" />
                      </span>
                    )
                  })}
                  </span>
                </span>
              </li>
            ))}
          </ol>
          {how.note ? <p className="rounded-lg bg-secondary p-3 text-sm text-muted-foreground">{how.note}</p> : null}
          {platform === 'ios' ? (
            <p className="flex items-center justify-center gap-2 text-sm font-semibold text-sky-600">
              {bigScreen ? (
                <>
                  En el iPad, los botones están arriba a la derecha
                  <ArrowUpRight className="h-5 w-5 animate-bounce" />
                </>
              ) : (
                <>
                  <ArrowDown className="h-5 w-5 animate-bounce" />
                  Están en la barra de abajo
                  <ArrowDown className="h-5 w-5 animate-bounce" />
                </>
              )}
            </p>
          ) : null}
          <DialogFooter>
            <Button onClick={() => setHelp(false)}>Entendido</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
