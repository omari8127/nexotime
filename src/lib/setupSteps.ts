/**
 * The first steps of a new company: a branch, a schedule and then the employees (an employee needs the other
 * two). Used to mark what is missing in the menu and in the little guide at the bottom of the panel.
 */
import type { Permission } from '@/types'

export interface SetupCounts {
  branches: number
  schedules: number
  employees: number
}

export interface SetupStep {
  id: 'branch' | 'schedule' | 'employee'
  title: string
  hint: string
  /** The menu entry it belongs to, and where "Ir" leads (opening the form). */
  menu: string
  to: string
  permission: Permission
  done: boolean
  /** It cannot be done until the earlier steps are. */
  blocked: boolean
}

export function setupSteps({ branches, schedules, employees }: SetupCounts): SetupStep[] {
  const ready = branches > 0 && schedules > 0
  return [
    {
      id: 'branch',
      title: 'Crea tu sucursal',
      hint: 'El lugar donde trabaja tu gente.',
      menu: '/sucursales',
      to: '/sucursales?nuevo=1',
      permission: 'branches.manage',
      done: branches > 0,
      blocked: false,
    },
    {
      id: 'schedule',
      title: 'Crea un horario',
      hint: 'Hora de entrada, salida y comida.',
      menu: '/horarios',
      to: '/horarios?nuevo=1',
      permission: 'schedules.manage',
      done: schedules > 0,
      blocked: false,
    },
    {
      id: 'employee',
      title: 'Registra a tu primer empleado',
      hint: ready ? 'Con su número y su PIN.' : 'Primero la sucursal y el horario.',
      menu: '/empleados',
      to: '/empleados?nuevo=1',
      permission: 'employees.create',
      done: employees > 0,
      blocked: !ready,
    },
  ]
}

/** Menu entries to paint red: what is missing and can already be done. */
export function missingMenus(steps: SetupStep[]): Set<string> {
  return new Set(steps.filter((s) => !s.done && !s.blocked).map((s) => s.menu))
}
