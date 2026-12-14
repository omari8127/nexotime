import { useCallback, useEffect, useState } from 'react'
import { ArrowRight, Download, ShieldAlert, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { toast } from '@/components/ui/toast'
import { useDataStore } from '@/store/dataStore'
import { liveFetchHistory, liveVerifyHistory } from '@/services/live/liveApi'
import { buildWorkbookPayload, downloadCSV } from '@/services/exportService'
import { HISTORY_TABLES, historyChanges, operationLabel, type HistoryRow } from '@/lib/history'

const PAGE = 100
const DOWNLOAD_PAGE = 1000

const when = (iso: string) => new Date(iso).toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'medium' })

/** Everything that changed, as the database itself wrote it down. */
export function HistoryPanel() {
  const live = useDataStore((s) => s.mode === 'live')
  const [rows, setRows] = useState<HistoryRow[]>([])
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading')
  const [more, setMore] = useState(false)
  const [table, setTable] = useState('all')
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<'verify' | 'download' | 'more' | null>(null)
  const [check, setCheck] = useState<Awaited<ReturnType<typeof liveVerifyHistory>> | null>(null)

  const load = useCallback(async () => {
    setState('loading')
    try {
      const data = await liveFetchHistory(PAGE)
      if (!data) return setState('missing')
      setRows(data)
      setMore(data.length === PAGE)
      setState('ready')
    } catch {
      setState('error')
    }
  }, [])

  useEffect(() => {
    if (live) void load()
  }, [live, load])

  const run = async (what: 'verify' | 'download' | 'more', job: () => Promise<void>) => {
    setBusy(what)
    try {
      await job()
    } catch (e) {
      toast.error('No se pudo completar', e instanceof Error ? e.message : undefined)
    } finally {
      setBusy(null)
    }
  }

  const loadMore = () =>
    run('more', async () => {
      const data = (await liveFetchHistory(PAGE, rows[rows.length - 1]?.seq)) ?? []
      setRows((prev) => [...prev, ...data])
      setMore(data.length === PAGE)
    })

  const verify = () => run('verify', async () => setCheck(await liveVerifyHistory()))

  const download = () =>
    run('download', async () => {
      const all: HistoryRow[] = []
      for (let before: number | undefined; ; before = all[all.length - 1].seq) {
        const page = (await liveFetchHistory(DOWNLOAD_PAGE, before)) ?? []
        all.push(...page)
        if (page.length < DOWNLOAD_PAGE) break
      }
      downloadCSV(
        buildWorkbookPayload(
          'Historial',
          [
            { key: 'seq', header: 'Folio' },
            { key: 'date', header: 'Fecha y hora' },
            { key: 'actor', header: 'Quién' },
            { key: 'op', header: 'Movimiento' },
            { key: 'table', header: 'Sobre' },
            { key: 'label', header: 'Detalle' },
            { key: 'before', header: 'Antes' },
            { key: 'after', header: 'Después' },
            { key: 'ip', header: 'Conexión (IP)' },
            { key: 'hash', header: 'Huella' },
          ],
          all.map((r) => {
            const changes = historyChanges(r)
            return {
              seq: r.seq,
              date: when(r.changed_at),
              actor: r.actor_name,
              op: operationLabel(r.operation),
              table: HISTORY_TABLES[r.table_name] ?? r.table_name,
              label: r.label ?? '',
              before: changes.map((c) => `${c.field}: ${c.before}`).join(' | '),
              after: changes.map((c) => `${c.field}: ${c.after}`).join(' | '),
              ip: r.ip ?? '',
              hash: r.hash,
            }
          }),
        ),
        'nexotime-historial',
      )
    })

  const note = (text: string) => (
    <Card>
      <CardContent className="py-10 text-center text-sm text-muted-foreground">{text}</CardContent>
    </Card>
  )

  if (!live) return note('El historial lo escribe la base de datos: aparece al entrar con la cuenta de una empresa, no en la demostración.')
  if (state === 'loading') return note('Cargando historial…')
  if (state === 'missing') return note('Falta activar el historial en la base de datos (actualización 032). Pídelo a tu proveedor.')
  if (state === 'error') {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-10 text-sm text-muted-foreground">
          No se pudo cargar el historial.
          <Button variant="secondary" onClick={() => void load()}>
            Reintentar
          </Button>
        </CardContent>
      </Card>
    )
  }

  const q = query.trim().toLowerCase()
  const shown = rows.filter(
    (r) => (table === 'all' || r.table_name === table) && (!q || `${r.actor_name} ${r.label ?? ''}`.toLowerCase().includes(q)),
  )

  return (
    <div className="space-y-4">
      <Card className="space-y-3 p-4">
        <div className="grid gap-2 sm:grid-cols-[1fr_220px]">
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Buscar por persona" />
          <Select
            value={table}
            onValueChange={setTable}
            options={[
              { value: 'all', label: 'Todo' },
              ...Object.entries(HISTORY_TABLES).map(([value, label]) => ({ value, label })),
            ]}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={verify} disabled={busy !== null}>
            <ShieldCheck className="h-4 w-4" />
            {busy === 'verify' ? 'Comprobando…' : 'Comprobar que nadie lo alteró'}
          </Button>
          <Button variant="secondary" onClick={download} disabled={busy !== null}>
            <Download className="h-4 w-4" />
            {busy === 'download' ? 'Preparando…' : 'Descargar todo'}
          </Button>
        </div>
        {check ? (
          check.ok ? (
            <p className="flex items-start gap-2 text-sm text-success">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
              <span>Historial íntegro: {check.total} movimientos, ninguno alterado.</span>
            </p>
          ) : (
            <p className="flex items-start gap-2 text-sm text-destructive">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                Se alteró el historial en el folio {check.brokenAt}
                {check.brokenDate ? ` (${when(check.brokenDate)})` : ''}. Avisa a tu proveedor y no borres nada.
              </span>
            </p>
          )
        ) : null}
      </Card>

      <Card>
        <CardContent className="divide-y divide-border pt-2">
          {shown.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">Sin movimientos para mostrar.</p>
          ) : (
            shown.map((r) => {
              const changes = historyChanges(r)
              return (
                <div key={r.seq} className="space-y-1.5 py-3">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <Badge variant="secondary">{operationLabel(r.operation)}</Badge>
                    <span className="font-medium">{HISTORY_TABLES[r.table_name] ?? r.table_name}</span>
                    {r.label ? <span>{r.label}</span> : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {when(r.changed_at)} · {r.actor_name} · folio {r.seq}
                  </p>
                  {changes.length ? (
                    <details className="text-xs">
                      <summary className="cursor-pointer text-primary">Ver qué cambió ({changes.length})</summary>
                      <div className="mt-1.5 space-y-1 rounded-lg border border-border bg-secondary/40 p-2.5">
                        {changes.map((c) => (
                          <div key={c.field} className="flex flex-wrap items-center gap-2 [overflow-wrap:anywhere]">
                            <span className="font-medium">{c.field}</span>
                            {r.operation === 'update' ? (
                              <>
                                <span className="text-muted-foreground line-through">{c.before}</span>
                                <ArrowRight className="h-3 w-3 text-muted-foreground" />
                                <span className="font-medium">{c.after}</span>
                              </>
                            ) : (
                              <span>{r.operation === 'delete' ? c.before : c.after}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </details>
                  ) : null}
                </div>
              )
            })
          )}
        </CardContent>
      </Card>
      {more ? (
        <div className="flex justify-center">
          <Button variant="secondary" onClick={loadMore} disabled={busy !== null}>
            {busy === 'more' ? 'Cargando…' : 'Ver más antiguos'}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
