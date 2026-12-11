import { useState } from 'react'
import { ArrowLeft, Loader2 } from 'lucide-react'
import { ChatThread } from '@/components/support/ChatThread'
import { Button } from '@/components/ui/button'
import { when, type SupportThread } from '@/lib/support'
import { supportReply, supportThread } from '@/services/admin/platformApi'

/** The owner's inbox: one conversation per company user. */
export function Inbox({
  threads,
  error,
  onChanged,
}: {
  threads: SupportThread[] | null
  error: string
  onChanged: () => Promise<void>
}) {
  const [openId, setOpenId] = useState<string | null>(null)
  const current = threads?.find((t) => t.user_id === openId)

  if (current) {
    return (
      <div className="space-y-3">
        <Button variant="ghost" size="sm" onClick={() => setOpenId(null)}>
          <ArrowLeft className="h-4 w-4" /> Todos los mensajes
        </Button>
        <div>
          <h2 className="font-semibold">{current.company_name}</h2>
          <p className="break-all text-sm text-muted-foreground">
            {current.user_name} · {current.user_email}
          </p>
        </div>
        <ChatThread
          key={current.user_id}
          load={async () => {
            const messages = await supportThread(current.user_id)
            void onChanged()
            return messages
          }}
          send={(body) => supportReply(current.user_id, body)}
          isMine={(m) => m.from_platform}
          senderName={(m) => m.author_name || 'Soporte'}
          empty="Sin mensajes."
          placeholder="Escriba su respuesta"
        />
      </div>
    )
  }

  if (error) return <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">{error}</p>
  if (!threads) return <Loader2 className="mx-auto h-6 w-6 animate-spin text-muted-foreground" />
  if (threads.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        Todavía no hay mensajes.
      </p>
    )
  }

  return (
    <ul className="space-y-2">
      {threads.map((t) => (
        <li key={t.user_id}>
          <button
            type="button"
            onClick={() => setOpenId(t.user_id)}
            className="w-full rounded-xl border border-border bg-card p-4 text-left shadow-xs hover:bg-secondary"
          >
            <span className="flex items-center justify-between gap-3">
              <span className="min-w-0 truncate font-semibold">
                {t.company_name} <span className="font-normal text-muted-foreground">· {t.user_name}</span>
              </span>
              <span className="shrink-0 text-xs text-muted-foreground">{when(t.last_at)}</span>
            </span>
            <span className="mt-1 flex items-center justify-between gap-3">
              <span className="min-w-0 truncate text-sm text-muted-foreground">{t.last_body}</span>
              {t.unread > 0 ? (
                <span className="shrink-0 rounded-full bg-amber-400 px-2 text-[11px] font-bold text-amber-950">{t.unread} sin leer</span>
              ) : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}
