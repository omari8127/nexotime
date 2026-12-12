import { useMemo } from 'react'
import { usePermissions } from '@/hooks/useScopedData'
import { setupSteps } from '@/lib/setupSteps'
import { useDataStore } from '@/store/dataStore'

/** The first steps as this person sees them: only the ones their role can do. */
export function useSetupSteps() {
  const branches = useDataStore((s) => s.branches.length)
  const schedules = useDataStore((s) => s.schedules.length)
  const employees = useDataStore((s) => s.employees.length)
  const { can } = usePermissions()
  return useMemo(() => {
    const steps = setupSteps({ branches, schedules, employees })
    const mine = steps.filter((s) => can(s.permission))
    // Someone who can do none of the pending ones has no use for the guide.
    const pending = mine.some((s) => !s.done)
    return { steps: mine, pending }
  }, [branches, schedules, employees, can])
}
