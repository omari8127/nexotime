import { describe, expect, it } from 'vitest'
import { missingMenus, setupSteps } from '@/lib/setupSteps'

const menus = (branches: number, schedules: number, employees: number) =>
  [...missingMenus(setupSteps({ branches, schedules, employees }))]

describe('primeros pasos de una empresa nueva', () => {
  it('sin nada: marca sucursales y horarios; empleados todavía no se puede', () => {
    expect(menus(0, 0, 0)).toEqual(['/sucursales', '/horarios'])
    expect(setupSteps({ branches: 0, schedules: 0, employees: 0 })[2]).toMatchObject({ blocked: true, done: false })
  })
  it('falta solo una de las dos', () => {
    expect(menus(1, 0, 0)).toEqual(['/horarios'])
    expect(menus(0, 2, 0)).toEqual(['/sucursales'])
  })
  it('con sucursal y horario, lo que sigue es el empleado', () => {
    expect(menus(1, 1, 0)).toEqual(['/empleados'])
  })
  it('todo listo: nada en rojo', () => {
    expect(menus(1, 1, 3)).toEqual([])
    expect(setupSteps({ branches: 1, schedules: 1, employees: 3 }).every((s) => s.done)).toBe(true)
  })
  it('cada paso abre su formulario', () => {
    expect(setupSteps({ branches: 0, schedules: 0, employees: 0 }).map((s) => s.to)).toEqual([
      '/sucursales?nuevo=1',
      '/horarios?nuevo=1',
      '/empleados?nuevo=1',
    ])
  })
})
