import { useToday } from '@/hooks/useToday'
import { weekCount, weekDays, weekIndex } from '@/lib/rotation'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarPlus, Clock, PencilLine, Users } from 'lucide-react'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { ScheduleFormDialog } from '@/components/schedules/ScheduleFormDialog'
import { useScopedData, usePermissions } from '@/hooks/useScopedData'
import { useDataStore } from '@/store/dataStore'
import { WEEKDAY_SHORT, scheduledMinutesForDay } from '@/lib/attendance'
import { formatDuration, formatTime12 } from '@/lib/utils'
import type { Schedule } from '@/types'

export function SchedulesPage() {
  const schedules = useDataStore((s) => s.schedules)
  const { employees } = useScopedData()
  const { can } = usePermissions()
  const today = useToday()
  const [open, setOpen] = useState(false)
  // The "Primeros pasos" guide arrives with ?nuevo=1 to open the form.
  const [params, setParams] = useSearchParams()
  const asked = params.get('nuevo') === '1'
  const [editing, setEditing] = useState<Schedule | undefined>()

  const countBySchedule = useMemo(() => {
    const map = new Map<string, number>()
    for (const e of employees) map.set(e.scheduleId, (map.get(e.scheduleId) ?? 0) + 1)
    return map
  }, [employees])

  return (
    <div className="space-y-6">
      <PageHeader
        title="Horarios"
        description="Gestiona las jornadas laborales de tu empresa."
        actions={
          can('schedules.manage') ? (
            <Button
              onClick={() => {
                setEditing(undefined)
                setOpen(true)
              }}
            >
              <CalendarPlus className="h-4 w-4" />
              Nuevo horario
            </Button>
          ) : null
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {schedules.map((s) => {
          // A rotating schedule shows the week that is running.
          const week = weekDays(s, today)
          const activeDays = week.filter((d) => d.enabled)
          const first = activeDays[0]
          const computed = week.reduce((a, d) => a + scheduledMinutesForDay(d), 0)
          return (
            <Card key={s.id}>
              <CardHeader className="space-y-0">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2.5">
                    <span
                      className="mt-0.5 h-8 w-1.5 shrink-0 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    <div>
                      <p className="font-semibold">{s.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {activeDays.map((d) => WEEKDAY_SHORT[d.weekday]).join(' · ')}
                      </p>
                    </div>
                  </div>
                  {can('schedules.manage') ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => {
                        setEditing(s)
                        setOpen(true)
                      }}
                    >
                      <PencilLine className="h-4 w-4" />
                    </Button>
                  ) : null}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {weekCount(s) > 1 ? (
                  <Badge variant="secondary">
                    Rotativo · {weekCount(s)} semanas · esta semana: Semana {weekIndex(s, today) + 1}
                  </Badge>
                ) : null}
                {first ? (
                  <div className="grid grid-cols-2 gap-2 text-sm">
                    <Row label="Entrada" value={formatTime12(first.entry)} />
                    <Row
                      label="Salida comida"
                      value={first.lunchOut ? formatTime12(first.lunchOut) : '—'}
                    />
                    <Row
                      label="Regreso"
                      value={first.lunchIn ? formatTime12(first.lunchIn) : '—'}
                    />
                    <Row label="Salida" value={formatTime12(first.exit)} />
                  </div>
                ) : null}
                <div className="flex items-center justify-between border-t border-border pt-3 text-xs">
                  <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                    <Clock className="h-3.5 w-3.5" />
                    {formatDuration(computed)} / sem · objetivo {s.weeklyTargetHours} h
                  </span>
                  <Badge variant="secondary">
                    <Users className="h-3 w-3" />
                    {countBySchedule.get(s.id) ?? 0}
                  </Badge>
                </div>
              </CardContent>
            </Card>
          )
        })}
      </div>

      <ScheduleFormDialog
        open={open || (asked && can('schedules.manage'))}
        onOpenChange={(next) => {
          setOpen(next)
          if (!next && asked) setParams({}, { replace: true })
        }}
        schedule={editing}
      />
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-medium tabular-nums">{value}</p>
    </div>
  )
}
