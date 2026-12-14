import { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/switch'
import { WeeklyHoursPicker } from '@/components/shared/WeeklyHoursPicker'
import { toast } from '@/components/ui/toast'
import { useDataStore } from '@/store/dataStore'
import {
  WEEKDAY_LABEL,
  WEEKDAY_ORDER,
  scheduledMinutesForDay,
} from '@/lib/attendance'
import { crossesMidnight } from '@/lib/shift'
import { anchorFor, weekIndex } from '@/lib/rotation'
import { useToday } from '@/hooks/useToday'
import { formatDuration } from '@/lib/utils'
import type { Schedule, ScheduleDay } from '@/types'

const COLORS = ['#2563eb', '#7c3aed', '#0891b2', '#db2777', '#ea580c', '#16a34a']

function defaultDays(): ScheduleDay[] {
  return WEEKDAY_ORDER.map((weekday) => ({
    weekday,
    enabled: weekday !== 'sat' && weekday !== 'sun',
    entry: '09:00',
    lunchOut: '14:00',
    lunchIn: '15:00',
    exit: '18:00',
  }))
}

export function ScheduleFormDialog({
  open,
  onOpenChange,
  schedule,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  schedule?: Schedule
}) {
  const addSchedule = useDataStore((s) => s.addSchedule)
  const updateSchedule = useDataStore((s) => s.updateSchedule)
  const currentUser = useDataStore((s) => s.currentUser)

  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [target, setTarget] = useState(45)
  const [color, setColor] = useState(COLORS[0])
  const [weeks, setWeeks] = useState<ScheduleDay[][]>(() => [defaultDays()])
  /** The week being edited, and the one that is running now (both 0-based). */
  const [editing, setEditing] = useState(0)
  const [current, setCurrent] = useState(0)
  const today = useToday()
  const rotating = weeks.length > 1
  const days = weeks[editing] ?? weeks[0]

  useEffect(() => {
    if (!open) return
    if (schedule) {
      setName(schedule.name)
      setDescription(schedule.description ?? '')
      setTarget(schedule.weeklyTargetHours)
      setColor(schedule.color)
      setWeeks([schedule.days, ...(schedule.rotation?.weeks ?? [])].map((week) => week.map((d) => ({ ...d }))))
      setEditing(weekIndex(schedule, today))
      setCurrent(weekIndex(schedule, today))
    } else {
      setName('')
      setDescription('')
      setTarget(45)
      setColor(COLORS[0])
      setWeeks([defaultDays()])
      setEditing(0)
      setCurrent(0)
    }
    // `today` only picks which week opens first: a new day must not throw away what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, schedule])

  const computedWeekly = days.reduce((a, d) => a + scheduledMinutesForDay(d), 0)

  const patchDay = (weekday: string, patch: Partial<ScheduleDay>) =>
    setWeeks((prev) => prev.map((week, i) => (i === editing ? week.map((d) => (d.weekday === weekday ? { ...d, ...patch } : d)) : week)))

  /** Monday's hours on every other day of this week; which days are worked stays as it is. */
  const copyMonday = () => {
    const monday = days.find((d) => d.weekday === 'mon')
    if (!monday) return
    const { entry, lunchOut, lunchIn, exit } = monday
    setWeeks((prev) => prev.map((week, i) => (i === editing ? week.map((d) => ({ ...d, entry, lunchOut, lunchIn, exit })) : week)))
  }

  /** New weeks start as a copy of week 1, so only the hours that differ have to be typed. */
  const setWeekCount = (count: number) => {
    setWeeks((prev) => Array.from({ length: count }, (_, i) => prev[i] ?? prev[0].map((d) => ({ ...d }))))
    setEditing((i) => Math.min(i, count - 1))
    setCurrent((i) => Math.min(i, count - 1))
  }

  const save = () => {
    if (!name.trim()) {
      toast.error('Falta el nombre del horario')
      return
    }
    const payload = {
      name: name.trim(),
      description: description.trim() || undefined,
      weeklyTargetHours: target,
      color,
      days: weeks[0],
      // Always sent, so turning rotation off really removes the other weeks.
      rotation: rotating ? { anchor: anchorFor(today, current + 1), weeks: weeks.slice(1) } : undefined,
    }
    if (schedule) {
      updateSchedule(schedule.id, payload, currentUser)
      toast.success('Horario actualizado', 'Se recalculó la asistencia asociada.')
    } else {
      addSchedule(payload, currentUser)
      toast.success('Horario creado', payload.name)
    }
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{schedule ? 'Editar horario' : 'Nuevo horario'}</DialogTitle>
          <DialogDescription>
            Define la jornada por día. El objetivo semanal es configurable — no está fijo en 46 horas.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Nombre</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Horario Administrativo" />
            </div>
            <div className="space-y-1.5">
              <Label>Horas semanales objetivo</Label>
              <WeeklyHoursPicker value={target} onChange={setTarget} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Descripción</Label>
            <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} />
          </div>

          <div className="space-y-1.5">
            <Label>Color</Label>
            <div className="flex gap-2">
              {COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`h-7 w-7 rounded-full border-2 transition-transform ${
                    color === c ? 'scale-110 border-foreground' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                />
              ))}
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border p-3">
            <label className="flex items-start gap-2 text-sm font-medium">
              <Checkbox checked={rotating} onCheckedChange={(v) => setWeekCount(v ? 2 : 1)} />
              <span>
                El horario cambia cada semana (turnos rotativos)
                <span className="block text-xs font-normal text-muted-foreground">
                  Por ejemplo: una semana de mañana, la siguiente de tarde.
                </span>
              </span>
            </label>
            {rotating ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label>Semanas que se turnan</Label>
                    <div className="flex gap-2">
                      {[2, 3, 4].map((n) => (
                        <Button key={n} type="button" size="sm" variant={weeks.length === n ? 'default' : 'secondary'} onClick={() => setWeekCount(n)}>
                          {n}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Esta semana toca</Label>
                    <div className="flex flex-wrap gap-2">
                      {weeks.map((_, i) => (
                        <Button key={i} type="button" size="sm" variant={current === i ? 'default' : 'secondary'} onClick={() => setCurrent(i)}>
                          Semana {i + 1}
                        </Button>
                      ))}
                    </div>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Cambia cada lunes y al terminar la última vuelve a la Semana 1. Abajo escribe las horas de cada semana:
                </p>
                <div role="tablist" className="flex gap-1 rounded-lg bg-secondary p-1">
                  {weeks.map((_, i) => (
                    <button
                      key={i}
                      type="button"
                      role="tab"
                      aria-selected={editing === i}
                      onClick={() => setEditing(i)}
                      className={`flex-1 rounded-md px-2 py-1.5 text-sm font-medium transition-colors ${
                        editing === i ? 'bg-card shadow-xs' : 'text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      Semana {i + 1}
                    </button>
                  ))}
                </div>
              </>
            ) : null}
          </div>

          <div className="space-y-2 rounded-xl border border-border bg-secondary/30 p-3">
            <div className="hidden grid-cols-[110px_1fr_1fr_1fr_1fr] gap-2 px-1 text-xs font-medium text-muted-foreground sm:grid">
              <span>Día</span>
              <span>Entrada</span>
              <span>Salida comida</span>
              <span>Regreso</span>
              <span>Salida</span>
            </div>
            {days.map((d) => (
              <div
                key={d.weekday}
                className="grid grid-cols-2 items-center gap-2 rounded-lg bg-card p-2 sm:grid-cols-[110px_1fr_1fr_1fr_1fr]"
              >
                <label className="col-span-2 flex items-center gap-2 text-sm font-medium sm:col-span-1">
                  <Checkbox
                    checked={d.enabled}
                    onCheckedChange={(v) => patchDay(d.weekday, { enabled: v })}
                  />
                  {WEEKDAY_LABEL[d.weekday]}
                </label>
                <TimeCell value={d.entry} disabled={!d.enabled} onChange={(v) => patchDay(d.weekday, { entry: v })} />
                <TimeCell
                  value={d.lunchOut ?? ''}
                  disabled={!d.enabled}
                  onChange={(v) => patchDay(d.weekday, { lunchOut: v })}
                />
                <TimeCell
                  value={d.lunchIn ?? ''}
                  disabled={!d.enabled}
                  onChange={(v) => patchDay(d.weekday, { lunchIn: v })}
                />
                <TimeCell value={d.exit} disabled={!d.enabled} onChange={(v) => patchDay(d.weekday, { exit: v })} />
                {crossesMidnight(d) ? (
                  <p className="col-span-2 text-xs text-amber-600 dark:text-amber-400 sm:col-span-5">
                    Turno nocturno: la salida es al día siguiente.
                  </p>
                ) : null}
              </div>
            ))}
          </div>

          <button type="button" onClick={copyMonday} className="text-sm font-medium text-primary hover:underline">
            Copiar las horas del lunes a los demás días
          </button>

          <div className="flex items-center justify-between rounded-lg bg-accent px-3 py-2 text-sm text-accent-foreground">
            <span>{rotating ? `Horas calculadas · Semana ${editing + 1}` : 'Horas calculadas por semana'}</span>
            <span className="font-semibold tabular-nums">
              {formatDuration(computedWeekly)}{' '}
              <span className="font-normal">· objetivo {target} h</span>
            </span>
          </div>
        </div>

        <DialogFooter>
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button onClick={save}>{schedule ? 'Guardar cambios' : 'Crear horario'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function TimeCell({
  value,
  onChange,
  disabled,
}: {
  value: string
  onChange: (value: string) => void
  disabled?: boolean
}) {
  return (
    <Input
      type="time"
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      className="h-8"
    />
  )
}
