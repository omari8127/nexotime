import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import { Loader2, Send } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/input'
import { SUPPORT_MAX_CHARS, when, type SupportMessage } from '@/lib/support'
import { cn } from '@/lib/utils'

/** How often an open conversation looks for new messages. */
const REFRESH_MS = 20_000

/** One conversation: its messages and the box to write. Used by the company and by the owner's panel. */
export function ChatThread({
  load,
  send,
  isMine,
  senderName,
  empty,
  placeholder,
}: {
  load: () => Promise<SupportMessage[]>
  send: (body: string) => Promise<unknown>
  isMine: (m: SupportMessage) => boolean
  senderName: (m: SupportMessage) => string
  empty: string
  placeholder: string
}) {
  const [messages, setMessages] = useState<SupportMessage[] | null>(null)
  const [loadError, setLoadError] = useState('')
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [sendError, setSendError] = useState('')
  const end = useRef<HTMLDivElement>(null)
  // `load` is a new function on every render of the parent; keep the latest without restarting the timer.
  const loader = useRef(load)
  useEffect(() => {
    loader.current = load
  })

  const refresh = useCallback(async () => {
    try {
      setMessages(await loader.current())
      setLoadError('')
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'No se pudieron cargar los mensajes.')
    }
  }, [])

  useEffect(() => {
    const first = window.setTimeout(() => void refresh(), 0)
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, REFRESH_MS)
    return () => {
      window.clearTimeout(first)
      window.clearInterval(timer)
    }
  }, [refresh])

  const count = messages?.length ?? 0
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'nearest' })
  }, [count])

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const body = text.trim()
    if (!body || busy) return
    setBusy(true)
    setSendError('')
    try {
      await send(body)
      setText('')
      await refresh()
    } catch (err) {
      // The text stays in the box so it is not lost.
      setSendError(err instanceof Error ? err.message : 'No se pudo enviar.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      <div className="max-h-[45dvh] min-h-32 space-y-2 overflow-y-auto rounded-xl border border-border bg-card p-3" aria-live="polite">
        {messages === null && !loadError ? <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" /> : null}
        {messages?.length === 0 ? <p className="py-8 text-center text-sm text-muted-foreground">{empty}</p> : null}
        {messages?.map((m) => (
          <div key={m.id} className={cn('flex', isMine(m) ? 'justify-end' : 'justify-start')}>
            <div className={cn('max-w-[85%] rounded-xl px-3 py-2 text-sm', isMine(m) ? 'bg-primary text-primary-foreground' : 'bg-secondary text-foreground')}>
              <p className="whitespace-pre-wrap break-words">{m.body}</p>
              <p className="mt-1 text-[11px] opacity-70">
                {senderName(m)} · {when(m.created_at)}
              </p>
            </div>
          </div>
        ))}
        <div ref={end} />
      </div>
      {loadError ? <p role="alert" className="text-sm text-destructive">{loadError}</p> : null}
      <form onSubmit={submit} className="space-y-2">
        <Textarea
          aria-label="Mensaje"
          placeholder={placeholder}
          maxLength={SUPPORT_MAX_CHARS}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {sendError ? <p role="alert" className="text-sm text-destructive">{sendError}</p> : null}
        <div className="flex justify-end">
          <Button type="submit" disabled={busy || !text.trim()}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            Enviar
          </Button>
        </div>
      </form>
    </div>
  )
}
