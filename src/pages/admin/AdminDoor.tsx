import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import { FullScreenLoader } from '@/components/shared/Loaders'
import { isAdminPath } from '@/lib/adminDoor'
import { PlatformAdminPage } from '@/pages/admin/PlatformAdminPage'

/** Shows the panel only at the secret address; any other /p/… is an ordinary "page not found". */
export function AdminDoor({ pathname }: { pathname: string }) {
  const [open, setOpen] = useState<boolean>()
  useEffect(() => {
    void isAdminPath(pathname).then(setOpen, () => setOpen(false))
  }, [pathname])

  if (open === undefined) return <FullScreenLoader />
  return open ? <PlatformAdminPage /> : <Navigate to="/404" replace />
}
