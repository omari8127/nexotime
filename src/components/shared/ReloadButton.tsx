import { useState } from 'react'
import { RotateCw } from 'lucide-react'
import { toast } from '@/components/ui/toast'

/**
 * The installed app on a phone or tablet has no browser bar, so this is its "reload": it brings the latest
 * data and, since the page is fetched again, the latest version of the program.
 */
export function ReloadButton() {
  const [busy, setBusy] = useState(false)

  const reload = () => {
    if (!navigator.onLine) {
      toast.error('Sin Internet', 'Conéctate para actualizar.')
      return
    }
    setBusy(true)
    window.location.reload()
  }

  return (
    <button
      type="button"
      onClick={reload}
      aria-label="Recargar la página"
      title="Recargar la página"
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
    >
      <RotateCw className={`h-[18px] w-[18px] ${busy ? 'animate-spin' : ''}`} />
    </button>
  )
}
