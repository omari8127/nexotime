import { useEffect, useState } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { LifeBuoy } from 'lucide-react'
import { unreadSupportReplies } from '@/services/live/supportApi'
import { useDataStore } from '@/store/dataStore'
import { cn } from '@/lib/utils'

/** Sidebar entry for "Ayuda y soporte", with the number of replies not read yet. */
export function SupportLink({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const live = useDataStore((s) => s.mode === 'live')
  const { pathname } = useLocation()
  const [unread, setUnread] = useState(0)

  useEffect(() => {
    if (!live) return
    // Silent on purpose: without connection (or before migration 019) there is just no number.
    const check = () => void unreadSupportReplies().then(setUnread, () => setUnread(0))
    // A moment after arriving, so opening the conversation has already marked it as read.
    const soon = window.setTimeout(check, 1500)
    const timer = window.setInterval(check, 120_000)
    return () => {
      window.clearTimeout(soon)
      window.clearInterval(timer)
    }
  }, [live, pathname])

  const shown = live && pathname !== '/soporte' ? unread : 0
  return (
    <NavLink
      to="/soporte"
      onClick={onNavigate}
      title="Ayuda y soporte"
      className={({ isActive }) =>
        cn(
          'relative mb-2 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
          isActive ? 'bg-sidebar-accent text-sidebar-accent-foreground' : 'text-sidebar-foreground',
          collapsed && 'justify-center px-0',
        )
      }
    >
      <LifeBuoy className="h-[18px] w-[18px] shrink-0" />
      {!collapsed && <span>Ayuda y soporte</span>}
      {shown > 0 ? (
        <span
          className={cn(
            'flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-amber-950',
            collapsed ? 'absolute right-1 top-0' : 'ml-auto',
          )}
        >
          {shown}
        </span>
      ) : null}
    </NavLink>
  )
}
