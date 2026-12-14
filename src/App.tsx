import { lazy, Suspense, useEffect, type ComponentType, type ReactNode } from 'react'
import type { Permission } from '@/types'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { AnimatePresence } from 'framer-motion'
import { Toaster } from '@/components/ui/toast'
import { ClockAccessGate, OnboardingGate, RequirePermission } from '@/components/shared/OnboardingGate'
import { AuthBoot } from '@/components/shared/AuthBoot'
import { FullScreenLoader } from '@/components/shared/Loaders'
import { PlanGate } from '@/components/subscription/PlanGate'
import { FeatureGuard } from '@/components/license/FeatureGuard'
import { RouteMeta } from '@/components/shared/RouteMeta'
import { CookieNotice } from '@/components/shared/CookieNotice'
import { UpdateBanner } from '@/components/shared/UpdateBanner'
import { KioskLockGate } from '@/components/shared/KioskLockGate'
import { LEGAL_PATHS } from '@/data/legal'
import { PUBLIC_SIGNUP } from '@/data/signup'
import { applyZoomLock } from '@/lib/zoomLock'

// The first visit (bienvenida / login / registro) loads right away; everything
// else is split per screen and downloaded when it is first opened, which keeps
// the first load small. The service worker precaches every chunk, so the reloj
// still opens with no connection.
import { WelcomePage } from '@/pages/WelcomePage'
import { LoginPage } from '@/pages/auth/LoginPage'
import { SignupPage } from '@/pages/auth/SignupPage'
import { RecoverPasswordPage, ResetPasswordPage } from '@/pages/auth/RecoverPasswordPage'
import { EmailConfirmedPage } from '@/pages/auth/EmailConfirmedPage'

/** `lazy` for a module that exports the page under a name instead of as default. If a new
 *  deploy removed the file this open tab still asks for, reload once to pick up the new
 *  version instead of showing an error (the flag stops it from looping when truly offline). */
function page<M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M) {
  return lazy(() =>
    load()
      .then((m) => {
        sessionStorage.removeItem('nx-chunk-reload')
        return { default: m[name] as ComponentType }
      })
      .catch((err: unknown) => {
        if (!sessionStorage.getItem('nx-chunk-reload')) {
          sessionStorage.setItem('nx-chunk-reload', '1')
          window.location.reload()
          return new Promise<never>(() => undefined)
        }
        throw err
      }),
  )
}

const AdminLayout = page(() => import('@/layouts/AdminLayout'), 'AdminLayout')
const DashboardPage = page(() => import('@/pages/DashboardPage'), 'DashboardPage')
const EmployeesPage = page(() => import('@/pages/EmployeesPage'), 'EmployeesPage')
const EmployeeProfilePage = page(() => import('@/pages/EmployeeProfilePage'), 'EmployeeProfilePage')
const AttendancePage = page(() => import('@/pages/AttendancePage'), 'AttendancePage')
const SchedulesPage = page(() => import('@/pages/SchedulesPage'), 'SchedulesPage')
const BranchesPage = page(() => import('@/pages/BranchesPage'), 'BranchesPage')
const BranchDetailPage = page(() => import('@/pages/BranchDetailPage'), 'BranchDetailPage')
const ReportsPage = page(() => import('@/pages/ReportsPage'), 'ReportsPage')
const PayrollPeriodPage = page(() => import('@/pages/PayrollPeriodPage'), 'PayrollPeriodPage')
const DevicesPage = page(() => import('@/pages/DevicesPage'), 'DevicesPage')
const UsersPage = page(() => import('@/pages/UsersPage'), 'UsersPage')
const AuditPage = page(() => import('@/pages/AuditPage'), 'AuditPage')
const SettingsPage = page(() => import('@/pages/SettingsPage'), 'SettingsPage')
const OnboardingPage = page(() => import('@/pages/OnboardingPage'), 'OnboardingPage')
const MyAttendancePage = page(() => import('@/pages/MyAttendancePage'), 'MyAttendancePage')
const IncidenciasPage = page(() => import('@/pages/IncidenciasPage'), 'IncidenciasPage')
const VacationsPage = page(() => import('@/pages/VacationsPage'), 'VacationsPage')
const ActivationPage = page(() => import('@/pages/portal/ActivationPage'), 'ActivationPage')
const PersonalLinkPage = page(() => import('@/pages/portal/PersonalLinkPage'), 'PersonalLinkPage')
const EmployeePortalPage = page(() => import('@/pages/portal/EmployeePortalPage'), 'EmployeePortalPage')
const EmployeePortalLink = page(() => import('@/pages/portal/EmployeePortalPage'), 'EmployeePortalLink')
// The platform owner's own panel: it runs apart from the companies' program.
const AdminDoor = lazy(() => import('@/pages/admin/AdminDoor').then((m) => ({ default: m.AdminDoor })))
const SupportPage = page(() => import('@/pages/SupportPage'), 'SupportPage')
const AccountPage = page(() => import('@/pages/AccountPage'), 'AccountPage')
const NotFoundPage = page(() => import('@/pages/NotFoundPage'), 'NotFoundPage')
const ClockPage = page(() => import('@/pages/clock/ClockPage'), 'ClockPage')
const AvisoLegalPage = page(() => import('@/pages/legal/LegalPages'), 'AvisoLegalPage')
const PrivacidadPage = page(() => import('@/pages/legal/LegalPages'), 'PrivacidadPage')
const TerminosPage = page(() => import('@/pages/legal/LegalPages'), 'TerminosPage')
const CookiesPage = page(() => import('@/pages/legal/LegalPages'), 'CookiesPage')
const GoogleDriveCallbackPage = page(
  () => import('@/pages/integrations/GoogleDriveCallbackPage'),
  'GoogleDriveCallbackPage',
)

const guard = (permission: Permission, element: ReactNode) => (
  <RequirePermission permission={permission}>{element}</RequirePermission>
)

export function App() {
  const location = useLocation()
  useEffect(() => {
    applyZoomLock(location.pathname)
  }, [location.pathname])

  // No company session, plan gate or kiosk lock applies to the owner's panel.
  if (location.pathname.startsWith('/p/')) {
    return (
      <>
        <Suspense fallback={<FullScreenLoader />}>
          <AdminDoor pathname={location.pathname} />
        </Suspense>
        <Toaster />
      </>
    )
  }

  return (
    <>
      <AuthBoot />
      <UpdateBanner />
      <RouteMeta />
      <PlanGate>
      <Suspense fallback={<FullScreenLoader />}>
      <AnimatePresence mode="wait">
        <Routes location={location} key={location.pathname.split('/')[1] || 'root'}>
          <Route path="/bienvenida" element={<WelcomePage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={PUBLIC_SIGNUP ? <SignupPage /> : <Navigate to="/bienvenida" replace />} />
          <Route path="/recuperar" element={<RecoverPasswordPage />} />
          <Route path="/nueva-contrasena" element={<ResetPasswordPage />} />
          <Route path="/correo-confirmado" element={<EmailConfirmedPage />} />
          <Route path="/onboarding" element={<OnboardingPage />} />
          <Route path="/activar" element={<ActivationPage />} />
          <Route path="/empleado" element={<EmployeePortalPage />} />
          <Route path="/empleado/:code" element={<EmployeePortalLink />} />
          <Route path="/e/:code" element={<PersonalLinkPage />} />
          <Route path={LEGAL_PATHS.aviso} element={<AvisoLegalPage />} />
          <Route path={LEGAL_PATHS.privacidad} element={<PrivacidadPage />} />
          <Route path={LEGAL_PATHS.terminos} element={<TerminosPage />} />
          <Route path={LEGAL_PATHS.cookies} element={<CookiesPage />} />
          <Route
            path="/clock"
            element={
              <ClockAccessGate>
                <ClockPage />
              </ClockAccessGate>
            }
          />

          <Route
            element={
              <OnboardingGate>
                <KioskLockGate>
                  <AdminLayout />
                </KioskLockGate>
              </OnboardingGate>
            }
          >
            {/* The bare address still works: it goes on to the panel (after the sign-in check above). */}
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={guard('dashboard.view', <DashboardPage />)} />
            <Route path="/soporte" element={<SupportPage />} />
            <Route path="/cuenta" element={<AccountPage />} />
            <Route path="/mi-asistencia" element={guard('self.view', <MyAttendancePage />)} />
            <Route path="/empleados" element={guard('employees.view', <EmployeesPage />)} />
            <Route path="/empleados/:id" element={guard('employees.view', <EmployeeProfilePage />)} />
            <Route path="/asistencia" element={guard('attendance.view', <AttendancePage />)} />
            <Route path="/incidencias" element={guard('incidencias.view', <IncidenciasPage />)} />
            <Route path="/vacaciones" element={guard('incidencias.view', <VacationsPage />)} />
            <Route path="/horarios" element={guard('schedules.view', <SchedulesPage />)} />
            <Route path="/sucursales" element={guard('branches.view', <BranchesPage />)} />
            <Route path="/sucursales/:id" element={guard('branches.view', <BranchDetailPage />)} />
            <Route path="/reportes" element={guard('reports.view', <FeatureGuard feature="reports"><ReportsPage /></FeatureGuard>)} />
            <Route path="/cierre" element={guard('payroll.manage', <FeatureGuard feature="reports"><PayrollPeriodPage /></FeatureGuard>)} />
            <Route
              path="/dispositivos"
              element={
                <RequirePermission permission="devices.view">
                  <DevicesPage />
                </RequirePermission>
              }
            />
            <Route
              path="/usuarios"
              element={
                <RequirePermission permission="users.view">
                  <UsersPage />
                </RequirePermission>
              }
            />
            <Route
              path="/auditoria"
              element={
                <RequirePermission permission="audit.view">
                  <FeatureGuard feature="audit">
                    <AuditPage />
                  </FeatureGuard>
                </RequirePermission>
              }
            />
            <Route
              path="/configuracion"
              element={
                <RequirePermission permission="settings.view">
                  <SettingsPage />
                </RequirePermission>
              }
            />
            <Route
              path="/integraciones/google/callback"
              element={
                <RequirePermission permission="settings.view">
                  <GoogleDriveCallbackPage />
                </RequirePermission>
              }
            />
          </Route>

          <Route path="/404" element={<NotFoundPage />} />
          <Route path="*" element={<Navigate to="/404" replace />} />
        </Routes>
      </AnimatePresence>
      </Suspense>
      </PlanGate>
      <CookieNotice />
      <Toaster />
    </>
  )
}
