import { useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowLeft,
  Camera,
  Check,
  TriangleAlert,
  Barcode,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  LoaderCircle,
  LogIn,
  LogOut,
  Maximize,
  MapPin,
  Minimize,
  QrCode,
  ScanFace,
  UserRound,
  Utensils,
  UtensilsCrossed,
  WifiOff,
} from 'lucide-react'
import { NexotimeLogo } from '@/components/shared/Logo'
import { Button } from '@/components/ui/button'
import { Avatar, Progress } from '@/components/ui/misc'
import { Dropdown, DropdownItem, DropdownLabel } from '@/components/ui/dropdown'
import { AnalogClock } from '@/components/clock/AnalogClock'
import { FaceScanFlow } from '@/components/clock/FaceScanFlow'
import { ScanFlow } from '@/components/clock/ScanFlow'
import { FaceVerifyFlow } from '@/components/clock/FaceVerifyFlow'
import { LightStage } from '@/components/clock/LightStage'
import { LiveTime } from '@/components/clock/LiveTime'
import { ExitCodeSetup } from '@/components/clock/ExitCodeSetup'
import { useDeviceUse } from '@/hooks/useDeviceUse'
import { enterSharedMode, lockPanel, unlockPanel } from '@/lib/deviceUse'
import { panelSession } from '@/lib/sessionKeep'
import { signOutLive } from '@/services/live/liveApi'
import { can as roleCan, isStaffRole } from '@/data/roles'
import { photoIsFresh, type PhotoCapture } from '@/lib/photoEvidence'
import { requiresEntryPhoto, resolveCheckin, type CheckinMethod } from '@/lib/checkin'
import { NumberPinFlow } from '@/components/clock/NumberPinFlow'
import { KioskExitGate } from '@/components/clock/KioskExitGate'
import { METHOD_META } from '@/components/shared/badges'
import { useFeature } from '@/lib/license/features'
import { copyrightLine } from '@/data/legal'
import { PunchBlockedCard } from '@/components/clock/PunchBlockedCard'
import { allowedPunchTypes } from '@/lib/kioskFeedback'
import { useDataStore } from '@/store/dataStore'
import { useUpdateStore } from '@/lib/appUpdate'
import { useSyncStore } from '@/store/syncStore'
import { applyTheme, useUIStore } from '@/store/uiStore'
import { KIOSK_DEFAULTS, idleReturnMs, kioskDevice, pickKioskBranch, punchableEmployees, resolveKiosk } from '@/lib/kiosk'
import { borrowCamera, keepCameraOpen } from '@/lib/sharedCamera'
import { CODE_ERROR_TEXT, credentialValue, findEmployeeByCode } from '@/lib/credentials'
import { useClockReader, useLiveClock, formatClockTime } from '@/hooks/useLiveClock'
import { useFullscreen } from '@/hooks/useFullscreen'
import { InstallAppBanner } from '@/components/shared/InstallAppBanner'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'
import { useToday } from '@/hooks/useToday'
import { useGeolocation } from '@/hooks/useGeolocation'
import { ROUGH_FIX_METERS, formatDistance, locationSource, pickPunchLocation } from '@/lib/geo'
import { MiniMap } from '@/components/shared/MiniMap'
import { useLiveRefresh } from '@/hooks/useLiveRefresh'
import { faceCandidates, loadFaceApi } from '@/lib/face'
import { useFaceEngineStatus } from '@/hooks/useFaceEngineStatus'
import { PreparingScreen } from '@/components/shared/Loaders'
import {
  calculateWeeklyHours,
  canRegisterPunch,
  describeStatus,
  detectNextPunch,
  getRecordFlags,
  PUNCH_TYPE_LABEL,
} from '@/lib/attendance'
import { workDateFor } from '@/lib/shift'
import { prepareCodeReader } from '@/lib/codeReader'
import { fetchFreshAttendance } from '@/services/live/freshDay'
import { addDaysISO } from '@/lib/vacations'
import { useWakeLock } from '@/hooks/useWakeLock'
import { weekDates } from '@/lib/week'
import { formatClock24, formatDuration, formatLongDate, formatTime12 } from '@/lib/utils'
import type { CaptureMethod, Employee, Punch, PunchLocation, PunchType } from '@/types'

type Phase =
  | 'idle'
  | 'method'
  | 'face'
  | 'qr'
  | 'barcode'
  | 'number'
  | 'verify'
  | 'confirm'
  | 'punch'
  | 'success'
  | 'blocked'

const METHODS: Array<{ key: Phase; method: CaptureMethod; title: string; text: string; Icon: typeof QrCode; soon?: boolean }> = [
  { key: 'face', method: 'face', title: 'Reconocimiento facial', text: 'Mira a la cámara', Icon: ScanFace },
  { key: 'qr', method: 'qr', title: 'Escanear código QR', text: 'Muestra tu credencial a la cámara', Icon: QrCode },
  { key: 'barcode', method: 'barcode', title: 'Código de barras', text: 'Acerca tu credencial a la cámara o lector', Icon: Barcode },
  { key: 'number', method: 'employee_number', title: 'Número de empleado', text: 'Escribe tu número y tu PIN', Icon: UserRound },
]

const PUNCH_TYPE_ICON: Record<PunchType, typeof LogIn> = {
  entry: LogIn,
  lunch_out: Utensils,
  lunch_in: UtensilsCrossed,
  exit: LogOut,
}

const PUNCH_TYPE_ORDER: PunchType[] = ['entry', 'lunch_out', 'lunch_in', 'exit']

/** Each movement has its own colour, so it is recognised at a glance from a step away. */
const PUNCH_TYPE_STYLE: Record<PunchType, { icon: string; card: string }> = {
  entry: { icon: 'bg-emerald-100 text-emerald-600', card: 'hover:border-emerald-300 active:bg-emerald-50' },
  lunch_out: { icon: 'bg-amber-100 text-amber-600', card: 'hover:border-amber-300 active:bg-amber-50' },
  lunch_in: { icon: 'bg-sky-100 text-sky-600', card: 'hover:border-sky-300 active:bg-sky-50' },
  exit: { icon: 'bg-rose-100 text-rose-600', card: 'hover:border-rose-300 active:bg-rose-50' },
}

/** How long the success screen stays up before closing itself. Longer when it
 *  has a verification photo on it — there's actually something to look at. */
const SUCCESS_SCREEN_MS = 4500
const SUCCESS_SCREEN_MS_WITH_PHOTO = 5000
/** The "that can't be registered" screen has to be read and acted on, so it stays longer. */
const BLOCKED_SCREEN_MS = 10_000

const CLOCK_BRANCH_KEY = 'nexotime.clockBranch'

/** The branch this device's kiosk was last set to (per device, so a tablet keeps its own). */
function readClockBranch(): string {
  try {
    return localStorage.getItem(CLOCK_BRANCH_KEY) ?? ''
  } catch {
    return ''
  }
}

function saveClockBranch(id: string) {
  try {
    localStorage.setItem(CLOCK_BRANCH_KEY, id)
  } catch {
    /* private mode: it just won't be remembered */
  }
}

export function ClockPage() {
  const company = useDataStore((s) => s.company)
  const branches = useDataStore((s) => s.branches)
  const devices = useDataStore((s) => s.devices)
  const allEmployees = useDataStore((s) => s.employees)
  const mode = useDataStore((s) => s.mode)
  const panelTheme = useUIStore((s) => s.theme)
  const attendance = useDataStore((s) => s.attendance)
  const schedules = useDataStore((s) => s.schedules)
  const registerPunch = useDataStore((s) => s.registerPunch)
  const registerPunchWithPhoto = useDataStore((s) => s.registerPunchWithPhoto)
  const punchBusy = useRef(false)
  // The page does not re-render every second (it made the camera steps stutter on weak tablets): the
  // time is read when a punch is stamped, and the ticking digits live in their own small components.
  const readClock = useClockReader()
  const faceAllowed = useFeature('face')
  const today = useToday()
  const { isFullscreen, toggle: toggleFullscreen } = useFullscreen()
  const isOnline = useOnlineStatus()
  const { location: deviceLocation } = useGeolocation()

  // Load and warm up the face models as soon as the kiosk opens, so neither "Reconocimiento facial" nor
  // the photo of an entry (number, QR or barcode) waits on them. Preparing them keeps the page
  // busy for a second or two: it happens behind the "Preparando el reloj checador" screen, not while
  // someone is trying to tap a button on a page that seems frozen.
  // Configuración → Métodos de registro: what this company's reloj offers, and whether it takes photos.
  const checkin = resolveCheckin(company.attendanceSettings, faceAllowed)
  const wantsFace = allEmployees.length > 0 && (checkin.photo || checkin.face)
  const wantsCamera = checkin.photo || checkin.face || checkin.qr || checkin.barcode
  const engine = useFaceEngineStatus()
  useEffect(() => {
    if (!wantsFace) return
    // After the first paint, so the loading screen is already up.
    const id = requestAnimationFrame(() => void loadFaceApi().catch(() => undefined))
    return () => cancelAnimationFrame(id)
  }, [wantsFace])
  useWakeLock() // a clock at the entrance must not go dark
  // One permission for the camera: it stays open while the reloj is on screen. A real reloj opens it
  // right away, so whoever sets up the tablet answers the question, not the first employee.
  useEffect(() => {
    keepCameraOpen(true)
    if (mode === 'live' && wantsCamera && navigator.mediaDevices) {
      void borrowCamera(navigator.mediaDevices).catch(() => undefined)
    }
    return () => keepCameraOpen(false)
  }, [mode, wantsCamera])
  // The QR / barcode reader too, so the first badge of the day is read at once.
  useEffect(() => {
    void prepareCodeReader().catch(() => undefined)
  }, [])
  const [bootSkipped, setBootSkipped] = useState(false)
  const [bootSlow, setBootSlow] = useState(false)
  const engineLoading = engine === 'idle' || engine === 'downloading' || engine === 'preparing'
  useEffect(() => {
    if (!wantsFace || !engineLoading) return
    // A first download on a slow connection: let them use the other methods meanwhile.
    const id = window.setTimeout(() => setBootSlow(true), 12_000)
    return () => clearTimeout(id)
  }, [wantsFace, engineLoading])

  // Which branch this kiosk is for: what was picked on this screen, else the branch being worked on in
  // the panel, else the one this device used last time, else the first. It used to be "the first one"
  // every time, which silently showed a different set of employees whenever a company has 2+ branches.
  const panelBranch = useUIStore((s) => s.branchFilter)
  const [branchId, setBranchId] = useState('')
  const [phase, setPhase] = useState<Phase>('idle')
  // Reload the company's data only while nobody is mid-way through clocking in.
  useLiveRefresh(phase !== 'idle')
  const [selectedPunchType, setSelectedPunchType] = useState<PunchType | null>(null)
  const [method, setMethod] = useState<CaptureMethod>('qr')
  const [employee, setEmployee] = useState<Employee | null>(null)
  const [lastPunch, setLastPunch] = useState<
    { type: PunchType; time: string; location?: PunchLocation; photo?: string } | null
  >(null)
  // The photo of the person at this movement (shown on the confirmation and the success screen).
  const [pendingPhoto, setPendingPhoto] = useState<string | undefined>(undefined)
  // The photo taken at the number + PIN step (it is what gets saved with an entry), what that step was
  // (compare with the enrolled face, or only a photo for the record) and whether the face matched.
  const [evidence, setEvidence] = useState<PhotoCapture | null>(null)
  const [verifyMode, setVerifyMode] = useState<'verify' | 'evidence'>('verify')
  const [faceVerified, setFaceVerified] = useState(false)
  // Whether `evidence` came from the camera step, which only shoots when it sees a face. The frame taken
  // while a badge is being read usually shows the badge: it does not count for an entry.
  const [faceShot, setFaceShot] = useState(false)
  // Where to continue after a photo that was asked for in the middle of registering.
  const resumeType = useRef<PunchType | null>(null)
  // A new version was installed in the background: take it as soon as nobody is mid-way through a punch.
  const updateReady = useUpdateStore((s) => s.ready)
  useEffect(() => {
    if (!updateReady || phase !== 'idle') return
    const id = window.setTimeout(() => window.location.reload(), 2500)
    return () => clearTimeout(id)
  }, [updateReady, phase])
  // An idle kiosk left on overnight must notice the new day without being re-rendered every second.
  const [, setDayTick] = useState(0)
  useEffect(() => {
    if (phase !== 'idle') return
    const id = window.setInterval(() => setDayTick((n) => n + 1), 30_000)
    return () => clearInterval(id)
  }, [phase])
  // Each screen starts at its top, wherever the previous one had been scrolled to.
  useEffect(() => {
    window.scrollTo(0, 0) // braces: newer browsers return a promise, which React must not receive
  }, [phase])
  const [showWeekSummary, setShowWeekSummary] = useState(false)
  const [notices, setNotices] = useState<Array<{ title: string; detail: string }>>([])
  const [showExitGate, setShowExitGate] = useState(false)
  // This device may be the company's clock: then the panel is locked behind the exit code (see deviceUse).
  const [deviceUse] = useDeviceUse()
  const updateSettings = useDataStore((s) => s.updateSettings)
  const currentUser = useDataStore((s) => s.currentUser)
  const currentUserRole = useDataStore((s) => s.currentUser.role)
  // The company's dedicated clock account has no panel to unlock: the device is a kiosk by definition and
  // the exit code signs it out, so an administrator can sign in with their own account.
  const dedicatedAccount = mode === 'live' && currentUserRole === 'kiosk'
  // Any other device signed in with a company account (an administrator's own computer, say) is in the hands of
  // whoever stands in front of the clock: leaving it for the panel needs the exit code too.
  const sharedDevice = mode === 'live' && !dedicatedAccount && isStaffRole(currentUserRole)
  useEffect(() => {
    // Arriving at the clock closes the panel again on a kiosk device.
    if (deviceUse === 'kiosk' || dedicatedAccount) lockPanel()
    else if (sharedDevice) enterSharedMode()
  }, [deviceUse, dedicatedAccount, sharedDevice])
  // A working reloj must still be signed in after the app is closed, however its session was started.
  useEffect(() => {
    if (mode === 'live') panelSession.keep()
  }, [mode])
  // Why a movement could not be registered, shown as a full screen instead of a corner toast.
  const [blockedMessage, setBlockedMessage] = useState('')
  const pendingSync = useSyncStore((s) => s.pending)

  // Salir del reloj checador: el botón "Salir" (arriba a la derecha) o un toque al logo. En una tablet que
  // es reloj checador, con la cuenta dedicada, o con la sesión de cualquier persona del panel, pide el código
  // de salida al momento. Solo la demostración (sin sesión) sale directo: no hay nada que proteger.
  const needsExitCode = deviceUse === 'kiosk' || dedicatedAccount || sharedDevice
  const requestExit = () => {
    if (needsExitCode) setShowExitGate(true)
    else window.location.assign('/bienvenida')
  }

  // Falls back to the first branch once real data loads — a brand-new live
  // company has no "br_centro" (that id only exists in the demo seed).
  const effectiveBranchId =
    pickKioskBranch(branches, branchId, panelBranch, readClockBranch())
  const chooseBranch = (id: string) => {
    setBranchId(id)
    saveClockBranch(id)
  }

  const branch = branches.find((b) => b.id === effectiveBranchId)
  // The branch's own address (fixed once by an admin) is the real source of truth for a
  // kiosk that never moves — instant and reliable, unlike the device's own GPS. Only
  // fall back to the device's location while the branch has none configured yet.
  // Where a movement is stamped: the branch's fixed point, set once by an admin (the reloj does not
  // move, and a PC or tablet only guesses its position); the device's own reading only when the
  // branch has no point yet (see pickPunchLocation).
  const effectiveLocation: PunchLocation | undefined = pickPunchLocation(
    deviceLocation,
    branch?.lat != null && branch?.lng != null ? { lat: branch.lat, lng: branch.lng } : undefined,
  )
  const device = kioskDevice(devices, effectiveBranchId)
  const branchEmployees = useMemo(
    () => allEmployees.filter((e) => e.branchId === effectiveBranchId && e.status === 'active'),
    [allEmployees, effectiveBranchId],
  )
  // Number + PIN, like face and QR/barcode, works for anyone of the company at any of its kiosks.
  const punchable = useMemo(() => punchableEmployees(allEmployees, effectiveBranchId), [allEmployees, effectiveBranchId])

  // Rotating demo candidate for the "scan" methods; Juan Pérez leads.
  const candidate = useMemo(() => {
    const preferred = branchEmployees.find((e) => e.employeeNumber === 'EMP-001')
    return preferred ?? branchEmployees[0]
  }, [branchEmployees])

  /** Badge codes work at any branch of the company, not only this kiosk's. */
  function handleCode(kind: 'qr' | 'barcode', code: string, photo?: PhotoCapture): string | null {
    const match = findEmployeeByCode(allEmployees, code)
    if (!match.ok) return CODE_ERROR_TEXT[match.reason]
    identify(match.employee, kind, photo)
    return null
  }

  /** Today, or yesterday when this movement closes a night shift that started then. */
  const workDateOf = (emp: Employee, now: string, records = attendance) =>
    workDateFor({
      today,
      now,
      records: records.filter((r) => r.employeeId === emp.id),
      schedule: schedules.find((s) => s.id === emp.scheduleId),
    })

  const workDate = employee ? workDateOf(employee, formatClock24(readClock())) : today
  const todayRecord = employee
    ? attendance.find((r) => r.employeeId === employee.id && r.date === workDate)
    : undefined
  const punches: Punch[] = todayRecord?.punches ?? []
  const nextPunch = detectNextPunch(punches, company.attendanceSettings.trackLunch)
  // What the confirm/registration screens act on: the movement the employee explicitly
  // chose on the first screen, falling back to auto-detection only if none was set.
  const confirmPunch = selectedPunchType
    ? { type: selectedPunchType, label: `Registrar ${PUNCH_TYPE_LABEL[selectedPunchType].toLowerCase()}` }
    : nextPunch
  const kiosk = useMemo(() => resolveKiosk(company.attendanceSettings), [company.attendanceSettings])

  const weekSummary = useMemo(() => {
    if (!employee) return null
    const week = weekDates(today)
    const records = attendance.filter(
      (r) => r.employeeId === employee.id && r.date >= week[0] && r.date <= week[6],
    )
    const schedule = schedules.find((s) => s.id === employee.scheduleId)
    return calculateWeeklyHours(records, schedule?.weeklyTargetHours ?? 40)
  }, [employee, attendance, schedules, today])

  useEffect(() => {
    setShowWeekSummary(false)
  }, [employee])

  // The kiosk is designed for a bright, fixed look; the panel's dark mode does not apply here.
  useEffect(() => {
    applyTheme('light')
    return () => applyTheme(panelTheme)
  }, [panelTheme])

  // Auto-register: when the cancel window ends, register the proposed movement.
  useEffect(() => {
    if (phase !== 'confirm' || !confirmPunch) return
    // Every method gets the full time configured for cancelling: a registration that happens by itself
    // two seconds after the camera turns on does not give the person time to see what is being registered.
    const seconds = kiosk.autoRegisterSeconds
    const id = setTimeout(() => doPunch(confirmPunch.type), seconds * 1000)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  useEffect(() => {
    if (phase !== 'success') return
    // More time to actually look at the verification photo when there is one.
    const id = setTimeout(() => reset(), lastPunch?.photo ? SUCCESS_SCREEN_MS_WITH_PHOTO : SUCCESS_SCREEN_MS)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  // Nobody touching the screen: back to "Registra tu asistencia", so the next person never finds someone
  // else's half-done registration. Any tap or key starts the count again.
  const idleLimit = idleReturnMs(phase, kiosk.autoRegister)
  useEffect(() => {
    if (!idleLimit) return
    let id = window.setTimeout(reset, idleLimit)
    const again = () => {
      clearTimeout(id)
      id = window.setTimeout(reset, idleLimit)
    }
    const events = ['pointerdown', 'keydown', 'input', 'wheel', 'touchmove']
    events.forEach((name) => window.addEventListener(name, again, true))
    return () => {
      clearTimeout(id)
      events.forEach((name) => window.removeEventListener(name, again, true))
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, idleLimit])

  // Which identification is current: leaving the screen while the server answers cancels it.
  const identifyTurn = useRef(0)
  const [checking, setChecking] = useState(false)

  /** With other clocks or phones around, look at the server before judging the movement. */
  async function catchUp(emp: Employee): Promise<void> {
    if (mode !== 'live' || !navigator.onLine) return
    const slow = window.setTimeout(() => setChecking(true), 400)
    try {
      const records = await fetchFreshAttendance(company.id, emp.id, addDaysISO(today, -1), () => useDataStore.getState().attendance)
      if (records) useDataStore.setState({ attendance: records })
    } finally {
      clearTimeout(slow)
      setChecking(false)
    }
  }

  function reset() {
    identifyTurn.current += 1
    setPhase('idle')
    setSelectedPunchType(null)
    setEmployee(null)
    setLastPunch(null)
    setNotices([])
    setPendingPhoto(undefined)
    setEvidence(null)
    setFaceVerified(false)
    setFaceShot(false)
    resumeType.current = null
    setBlockedMessage('')
  }

  // The "can't register" screen closes itself after a while, like the success one.
  useEffect(() => {
    if (phase !== 'blocked') return
    const id = setTimeout(() => reset(), BLOCKED_SCREEN_MS)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase])

  function showBlocked(message: string) {
    setBlockedMessage(message)
    setPhase('blocked')
  }

  function backToMethod() {
    identifyTurn.current += 1
    setPhase('method')
  }

  /**
   * Once someone is identified: validate the movement they picked on the first screen
   * against today's record, then go to a short confirmation before registering it.
   * Every movement keeps the photo of who clocked it (face, badge or number + PIN alike): it was taken
   * when the person was identified, and is saved together with the movement.
   */
  async function identify(emp: Employee, capture: CaptureMethod, photo?: PhotoCapture) {
    const turn = ++identifyTurn.current
    await catchUp(emp)
    if (turn !== identifyTurn.current) return
    const records = useDataStore.getState().attendance
    setEmployee(emp)
    setMethod(capture)
    setPendingPhoto(checkin.photo ? photo?.dataUrl : undefined)
    setEvidence(checkin.photo ? (photo ?? null) : null)
    setFaceVerified(false)
    setFaceShot(false)
    const date = workDateOf(emp, formatClock24(readClock()), records)
    const record = records.find((r) => r.employeeId === emp.id && r.date === date)
    const type = selectedPunchType ?? detectNextPunch(record?.punches ?? [], company.attendanceSettings.trackLunch)?.type
    if (type) {
      const blocked = canRegisterPunch(record?.punches ?? [], type, company.attendanceSettings, {
        minutes: kiosk.minGapMinutes,
        now: formatClock24(readClock()),
      })
      if (blocked) {
        showBlocked(blocked)
        return
      }
    }
    const step = cameraStep(emp, capture, type)
    if (step) {
      openCamera(step)
      return
    }
    setPhase(kiosk.autoRegister && type ? 'confirm' : 'punch')
  }

  /**
   * The camera step that has to happen BEFORE anything can be registered, so nobody presses "registrar",
   * walks away and leaves the photo waiting. Number + PIN always (the PIN says who they claim to be, the
   * camera checks it is really them, or keeps a photo for the record); a badge only when coming in.
   */
  function cameraStep(emp: Employee, capture: CaptureMethod, type: PunchType | undefined): 'verify' | 'evidence' | null {
    if (!checkin.photo) return null
    if (capture === 'employee_number') {
      return faceAllowed && kiosk.faceCheckOnPin && faceCandidates([emp]).length > 0 ? 'verify' : 'evidence'
    }
    return type && requiresEntryPhoto(company.attendanceSettings, capture, type) ? 'evidence' : null
  }

  function openCamera(step: 'verify' | 'evidence') {
    // The frame taken while the badge was read does not stand in for the photo of the face.
    setEvidence(null)
    setPendingPhoto(undefined)
    setVerifyMode(step)
    setPhase('verify')
  }

  /** Another movement picked on the "can't register" screen: same rule, camera first. */
  function chooseInstead(type: PunchType) {
    setSelectedPunchType(type)
    const step = employee && !faceShot ? cameraStep(employee, method, type) : null
    if (step) openCamera(step)
    else setPhase(kiosk.autoRegister ? 'confirm' : 'punch')
  }

  async function doPunch(type: PunchType, freshEvidence?: PhotoCapture) {
    if (!employee || punchBusy.current) return
    // The movement is saved with the photo taken when the person was identified. An entry by number, QR or
    // barcode cannot be saved without a photo of the face: if it is missing or too old (someone walked away and came back), the
    // camera step is shown again. Any other movement simply goes through without a photo if it has none.
    const photo: PhotoCapture | undefined = !checkin.photo
      ? undefined
      : (freshEvidence ?? (evidence && photoIsFresh(evidence) ? evidence : undefined))
    if (requiresEntryPhoto(company.attendanceSettings, method, type)) {
      if (!photo || !(faceShot || freshEvidence)) {
        // Only if the photo went stale with the screen open.
        resumeType.current = type
        setVerifyMode(cameraStep(employee, method, type) ?? 'evidence')
        setPhase('verify')
        return
      }
    }
    punchBusy.current = true
    const time = formatClock24(readClock())
    try {
      const input = {
        employeeId: employee.id,
        type,
        time,
        method,
        deviceId: device?.id,
        date: workDateOf(employee, time),
        location: effectiveLocation,
      }
      const { record } = photo ? await registerPunchWithPhoto(input, photo) : registerPunch(input)
      // Friendly heads-up when the punch reveals something worth knowing.
      const found: Array<{ title: string; detail: string }> = []
      const schedule = schedules.find((s) => s.id === record.scheduleId)
      const flags = getRecordFlags(record, schedule, company.attendanceSettings, today)
      const shown = describeStatus(record, schedule, company.attendanceSettings)
      if (type === 'entry' && shown.key === 'rest_worked') {
        found.push({ title: 'Día de descanso', detail: 'Hoy no está en tu horario: queda marcado como trabajado en descanso.' })
      } else if (type === 'entry' && shown.key === 'off_schedule') {
        found.push({ title: 'Fuera de horario', detail: 'Esta entrada está lejos de tu horario. Si es un error, avisa a tu jefe o a RH.' })
      } else if (type === 'entry' && record.lateMinutes > 0) {
        found.push({
          title: 'Entrada con retardo',
          detail: `Llegaste ${humanMinutes(record.lateMinutes)} después de tu hora de entrada.`,
        })
      }
      if (type === 'lunch_in' && flags.lunchExcessMinutes > 0) {
        found.push({
          title: 'Comida excedida',
          detail: `Tu comida duró ${humanMinutes(flags.lunchExcessMinutes)} más de lo programado.`,
        })
      }
      if (type === 'exit' && flags.earlyLeaveMinutes > 0) {
        found.push({
          title: 'Salida anticipada',
          detail: `Saliste ${humanMinutes(flags.earlyLeaveMinutes)} antes de tu hora de salida.`,
        })
      }
      setNotices(found)
    } catch (e) {
      // Impossible sequences (doble entrada, regreso sin comida…) are refused with a clear reason.
      showBlocked(e instanceof Error ? e.message : 'No se pudo registrar el movimiento.')
      return
    } finally { punchBusy.current = false }
    // El registro siempre queda guardado localmente de inmediato; si no hay
    // conexión se encola en este dispositivo y se sincroniza al reconectar.
    setLastPunch({ type, time, location: effectiveLocation, photo: photo?.dataUrl ?? pendingPhoto })
    setPhase('success')
  }

  // Only while the kiosk sits on its start screen: never in the middle of someone's check-in.
  const booting = wantsFace && engineLoading && !bootSkipped && phase === 'idle'

  return (
    <div className="nx-safe-x grid min-h-dvh content-start bg-slate-100 text-slate-900 land:grid-cols-[minmax(200px,30%)_minmax(0,1fr)] lg:grid-cols-[minmax(340px,40%)_minmax(0,1fr)] lg:content-stretch">
      <InstallAppBanner floating />
      {checking ? (
        <div role="status" className="fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-50 mx-auto flex w-fit items-center gap-2 rounded-full bg-slate-900 px-4 py-2 text-sm font-medium text-white shadow-lg">
          <LoaderCircle className="h-4 w-4 animate-spin" /> Un momento…
        </div>
      ) : null}
      <PreparingScreen
        show={booting}
        title="Preparando el reloj checador"
        detail={
          engine === 'preparing'
            ? 'Un momento: el reconocimiento facial se está preparando en este equipo.'
            : 'La primera vez tarda un poco más: se descarga el reconocimiento facial.'
        }
        steps={[
          { label: 'Datos de la empresa', state: 'done' },
          { label: 'Descargar el reconocimiento facial', state: engine === 'preparing' ? 'done' : 'working' },
          { label: 'Preparar el reconocimiento facial', state: engine === 'preparing' ? 'working' : 'waiting' },
        ]}
        action={
          bootSlow ? (
            <button
              type="button"
              onClick={() => setBootSkipped(true)}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Continuar sin esperar (QR, código o número)
            </button>
          ) : null
        }
      />
      {/* ------------------------------------------------------------- side panel */}
      <aside className="nx-safe-top relative flex flex-col justify-between gap-6 overflow-hidden bg-sidebar px-8 py-6 text-white tight:flex-row tight:flex-wrap tight:items-center tight:gap-3 tight:px-4 tight:pb-3 tight:[--pad-y:0.75rem] land:min-h-dvh land:flex-col land:flex-nowrap land:items-start land:justify-start land:gap-6 lg:min-h-dvh lg:gap-8 lg:py-10">
        <button
          type="button"
          onClick={requestExit}
          onContextMenu={(e) => e.preventDefault()}
          onDragStart={(e) => e.preventDefault()}
          style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
          className="w-fit select-none tight:portrait:[&_span]:hidden"
          aria-label="Salir del reloj checador"
        >
          <NexotimeLogo tone="light" size="lg" />
        </button>

        <div className="flex flex-col items-start gap-6 tight:ml-auto tight:items-end tight:text-right land:ml-0 land:items-start land:text-left lg:items-center lg:text-center">
          <SideClock />
        </div>

        <div className="hidden space-y-3 border-t border-white/10 pt-5 text-[13px] lg:block">
          <p className="truncate text-xs font-semibold uppercase tracking-wide text-slate-400">
            {company.legalName || company.name}
          </p>
          <dl className="space-y-2">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-400">Punto de registro</dt>
              <dd className="truncate font-medium text-slate-100">{device?.name ?? branch?.name ?? '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-400">Sucursal</dt>
              <dd className="truncate font-medium text-slate-100">{branch?.name ?? '—'}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-400">Versión</dt>
              <dd className="font-mono text-slate-100">{__BUILD_ID__}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-slate-400">Conexión</dt>
              <dd className="flex items-center gap-1.5 font-medium text-slate-100">
                <span
                  className={`h-2 w-2 rounded-full ${
                    !isOnline ? 'bg-amber-400' : pendingSync > 0 ? 'bg-sky-400' : 'bg-emerald-400'
                  }`}
                />
                {!isOnline
                  ? 'Sin conexión'
                  : pendingSync > 0
                    ? `Sincronizando (${pendingSync})`
                    : mode === 'live'
                      ? 'En línea'
                      : 'Demostración'}
              </dd>
            </div>
          </dl>
        </div>
      </aside>

      {/* ------------------------------------------------------------ main panel */}
      <section className="nx-safe-bottom flex min-h-[70dvh] flex-col tight:min-h-0 land:min-h-dvh">
        <div className="flex items-center justify-end px-6 pt-5 tight:px-4 tight:pt-3 land:[padding-top:max(0.5rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={requestExit}
            title={needsExitCode ? 'Salir del reloj checador (pide el código de salida)' : 'Salir del reloj checador'}
            className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-600 shadow-xs transition-colors hover:bg-slate-50 hover:text-slate-900"
          >
            <LogOut className="h-4 w-4" />
            Salir
          </button>
          <button
            type="button"
            onClick={toggleFullscreen}
            title={isFullscreen ? 'Salir de pantalla completa' : 'Modo kiosco (pantalla completa)'}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 shadow-xs transition-colors hover:bg-slate-50 hover:text-slate-700"
          >
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </button>
          <Dropdown
            align="end"
            trigger={
              <button
                type="button"
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium shadow-xs"
              >
                {branch?.name}
                <ChevronDown className="h-4 w-4 text-slate-400" />
              </button>
            }
          >
            <DropdownLabel>Punto de registro</DropdownLabel>
            {branches.map((b) => (
              <DropdownItem key={b.id} onSelect={() => chooseBranch(b.id)}>
                {b.name}
              </DropdownItem>
            ))}
          </Dropdown>
        </div>
        </div>

      <AnimatePresence>
        {!isOnline ? (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="overflow-hidden"
          >
            <div className="mx-6 mt-4 flex items-center gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
              <WifiOff className="h-4 w-4 shrink-0" />
              Sin conexión — los registros se guardan en este dispositivo y se sincronizan
              automáticamente al reconectar
              {pendingSync > 0 ? ` (${pendingSync} pendiente${pendingSync === 1 ? '' : 's'})` : ''}.
            </div>
          </motion.div>
        ) : null}
      </AnimatePresence>

      {isOnline && pendingSync > 0 ? (
        <div className="mx-6 mt-4 rounded-lg border border-primary/30 bg-primary/10 px-3 py-2 text-sm text-primary">
          Enviando {pendingSync} {pendingSync === 1 ? 'registro pendiente' : 'registros pendientes'} al servidor…
        </div>
      ) : null}

      <div className="flex flex-1 items-center justify-center p-6 tight:p-4 land:py-2">
        <div className="w-full max-w-xl lg:max-w-2xl">
          <AnimatePresence mode="wait">
            {phase === 'idle' && (
              <motion.div
                key="idle"
                initial={{ y: 12 }}
                animate={{ y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="space-y-7 tight:space-y-3"
              >
                <div>
                  <h1 className="text-3xl font-bold tracking-tight text-slate-900 md:text-4xl tight:text-2xl">
                    Registra tu asistencia
                  </h1>
                  <p className="mt-2 text-lg text-slate-500 tight:mt-1 tight:text-sm">¿Qué movimiento quieres registrar?</p>
                </div>

                <div className="grid grid-cols-2 gap-4 tight:gap-3">
                  {PUNCH_TYPE_ORDER.filter(
                    (t) => company.attendanceSettings.trackLunch || (t !== 'lunch_out' && t !== 'lunch_in'),
                  ).map((t) => {
                    const Icon = PUNCH_TYPE_ICON[t]
                    const style = PUNCH_TYPE_STYLE[t]
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => {
                          setSelectedPunchType(t)
                          setPhase('method')
                        }}
                        className={`group flex min-h-[10.5rem] flex-col items-center justify-center gap-4 rounded-2xl border-2 border-slate-200 bg-white p-6 text-center shadow-sm transition-colors tight:min-h-[8rem] tight:gap-2 tight:p-3 land:min-h-[5rem] land:flex-row land:justify-start land:gap-3 land:text-left ${style.card}`}
                      >
                        <span className={`flex h-[4.5rem] w-[4.5rem] shrink-0 items-center justify-center rounded-full tight:h-14 tight:w-14 land:h-11 land:w-11 ${style.icon}`}>
                          <Icon className="h-9 w-9 tight:h-7 tight:w-7 land:h-6 land:w-6" />
                        </span>
                        <span className="text-xl font-bold leading-tight text-slate-900 tight:text-base">{PUNCH_TYPE_LABEL[t]}</span>
                      </button>
                    )
                  })}
                </div>
              </motion.div>
            )}

            {phase === 'method' && (
              <motion.div
                key="method"
                initial={{ y: 12 }}
                animate={{ y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="space-y-7 tight:space-y-3"
              >
                <div className="space-y-3 tight:space-y-2">
                  <button
                    type="button"
                    onClick={reset}
                    className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-500 hover:text-slate-800"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Volver
                  </button>
                  <div>
                    <h1 className="text-3xl font-bold tracking-tight text-slate-900 md:text-4xl tight:text-2xl">
                      Registra tu asistencia
                    </h1>
                    <p className="mt-2 text-lg text-slate-500 tight:hidden">Elige cómo quieres identificarte.</p>
                  </div>
                  {selectedPunchType ? (
                    <span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-4 py-1.5 text-sm font-bold text-primary">
                      {(() => {
                        const Icon = PUNCH_TYPE_ICON[selectedPunchType]
                        return <Icon className="h-3.5 w-3.5" />
                      })()}
                      {PUNCH_TYPE_LABEL[selectedPunchType]}
                    </span>
                  ) : null}
                </div>

                <div className="space-y-3 tight:space-y-2 land:grid land:grid-cols-2 land:gap-2 land:space-y-0">
                  {METHODS.filter((m) => checkin[m.key as CheckinMethod]).map((m) => (
                    <button
                      key={m.key}
                      type="button"
                      onClick={() => setPhase(m.key)}
                      className="group flex w-full items-center gap-5 rounded-2xl border-2 border-slate-200 bg-white p-5 text-left shadow-sm transition-colors hover:border-primary/40 hover:bg-slate-50 active:bg-slate-100 tight:gap-3 tight:p-3"
                    >
                      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary tight:h-11 tight:w-11">
                        <m.Icon className="h-8 w-8 tight:h-6 tight:w-6" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-2 text-xl font-bold leading-tight text-slate-900 tight:text-base">
                          {m.title}
                          {m.soon ? (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">
                              Demo
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 block text-base text-slate-500 tight:text-[13px] tight:leading-snug land:hidden">{m.text}</span>
                      </span>
                      <ChevronRight className="h-6 w-6 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5 group-hover:text-slate-500" />
                    </button>
                  ))}
                </div>
              </motion.div>
            )}

            {phase === 'face' && (
              <LightStage key="face" title="Reconocimiento facial" onBack={backToMethod}>
                <FaceScanFlow
                  employees={allEmployees}
                  settings={kiosk}
                  onCancel={backToMethod}
                  onConfirmed={(emp, photo) => identify(emp, 'face', photo)}
                  takesPhoto={checkin.photo}
                />
              </LightStage>
            )}

            {(phase === 'qr' || phase === 'barcode') && (
              <FlowCard key={phase} onBack={backToMethod} title={phase === 'qr' ? 'Código QR' : 'Código de barras'}>
                <ScanFlow
                  mode={phase}
                  onCancel={backToMethod}
                  onCode={(code, photo) => handleCode(phase, code, photo)}
                  takesPhoto={checkin.photo}
                  demoCode={mode === 'demo' && candidate ? credentialValue(candidate, phase) : undefined}
                />
              </FlowCard>
            )}

            {phase === 'number' && (
              <FlowCard key="number" onBack={backToMethod}>
                <NumberPinFlow
                  employees={punchable}
                  steps={checkin.photo ? 3 : 2}
                  onCancel={backToMethod}
                  onIdentified={(emp) => identify(emp, 'employee_number')}
                />
              </FlowCard>
            )}

            {phase === 'verify' && employee && (
              <LightStage
                key="verify"
                title={`Verificación · ${employee.firstName}`}
                onBack={reset}
                backLabel="Cancelar"
              >
                <FaceVerifyFlow
                  employee={employee}
                  employees={allEmployees}
                  settings={kiosk}
                  mode={verifyMode}
                  keepPhoto
                  stepLabel={method === 'employee_number' ? undefined : 'Paso 2 de 2 · Foto de entrada'}
                  // An entry cannot be saved without its photo; any other movement can, if the camera fails.
                  onSkip={
                    requiresEntryPhoto(company.attendanceSettings, method, resumeType.current ?? selectedPunchType ?? 'entry')
                      ? undefined
                      : () => {
                          setEvidence(null)
                          setPendingPhoto(undefined)
                          setPhase(kiosk.autoRegister && confirmPunch ? 'confirm' : 'punch')
                        }
                  }
                  onCancel={reset}
                  onVerified={({ photo }) => {
                    setEvidence(photo)
                    setFaceShot(true)
                    setPendingPhoto(photo.dataUrl)
                    setFaceVerified(verifyMode === 'verify')
                    const resume = resumeType.current
                    resumeType.current = null
                    if (resume) {
                      void doPunch(resume, photo)
                    } else {
                      setPhase(kiosk.autoRegister && confirmPunch ? 'confirm' : 'punch')
                    }
                  }}
                />
              </LightStage>
            )}

            {phase === 'confirm' && employee && confirmPunch && (
              <FlowCard key="confirm" onBack={reset} title="Confirmar registro">
                <div className="space-y-6 tight:space-y-3 land:grid land:grid-cols-2 land:items-center land:gap-4 land:space-y-0">
                  <div className="space-y-6 tight:space-y-3 land:space-y-2">
                  <div className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3.5 tight:gap-3 tight:px-3 tight:py-2.5">
                    {pendingPhoto ? (
                      <img src={pendingPhoto} alt="" className="h-16 w-16 shrink-0 rounded-full object-cover ring-2 ring-white shadow-sm" />
                    ) : (
                      <Avatar name={employee.fullName} size="lg" className="ring-2 ring-white shadow-sm" />
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-base font-semibold text-slate-900">{employee.fullName}</p>
                      <p className="truncate text-[13px] text-slate-500">
                        {employee.employeeNumber} · {employee.position}
                      </p>
                    </div>
                    <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-white px-2.5 py-1 text-xs font-medium text-slate-500 shadow-xs tight:hidden">
                      {(() => {
                        const Icon = METHOD_META[method].Icon
                        return <Icon className="h-3.5 w-3.5" />
                      })()}
                      {METHOD_META[method].label}
                    </span>
                  </div>

                  <div className="flex flex-col items-center gap-3 py-1 text-center tight:gap-1 tight:py-0">
                    <span className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary tight:hidden">
                      {(() => {
                        const Icon = PUNCH_TYPE_ICON[confirmPunch.type]
                        return <Icon className="h-7 w-7" />
                      })()}
                    </span>
                    <div>
                      <p className="text-sm text-slate-500">Se va a registrar</p>
                      <p className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900">
                        {PUNCH_TYPE_LABEL[confirmPunch.type]}
                      </p>
                    </div>
                    <p className="font-mono text-4xl font-bold tabular-nums tracking-tight text-slate-900">
                      <LiveTime format={(d) => formatTime12(formatClock24(d))} />
                    </p>
                  </div>
                  </div>

                  <div className="space-y-6 tight:space-y-3 land:space-y-2">
                  <AutoRegisterCountdown seconds={kiosk.autoRegisterSeconds} />

                  <div className="space-y-2.5 tight:space-y-2 land:space-y-1.5">
                    <Button
                      size="xl"
                      variant="success"
                      className="w-full text-base"
                      onClick={() => doPunch(confirmPunch.type)}
                    >
                      <Check className="h-5 w-5" strokeWidth={3} />
                      Registrar ahora
                    </Button>
                    <Button size="lg" variant="destructive" className="w-full" onClick={reset}>
                      No soy yo / Cancelar
                    </Button>
                    <div className="text-center">
                      <button
                        type="button"
                        onClick={() => setPhase('punch')}
                        className="rounded-full px-3 py-1.5 text-[13px] font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
                      >
                        Es otro movimiento
                      </button>
                    </div>
                  </div>
                  </div>
                </div>
              </FlowCard>
            )}

            {phase === 'punch' && employee && (
              <FlowCard key="punch" onBack={reset} title="Identificación confirmada">
                <div className="space-y-4">
                  <div className="flex items-center gap-3 rounded-lg border border-slate-200 px-3.5 py-3">
                    <Avatar name={employee.fullName} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold text-slate-900">
                        {employee.fullName}
                      </p>
                      <p className="truncate text-[13px] text-slate-500">
                        {employee.employeeNumber} · {employee.position}
                      </p>
                    </div>
                    <span className="flex shrink-0 items-center gap-1.5 text-xs text-slate-500">
                      {(() => {
                        const Icon = METHOD_META[method].Icon
                        return <Icon className="h-3.5 w-3.5" />
                      })()}
                      {METHOD_META[method].label}
                    </span>
                  </div>

                  {punches.length > 0 ? (
                    <div className="rounded-lg border border-slate-200">
                      <p className="border-b border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                        Registros de hoy
                      </p>
                      <ul className="divide-y divide-slate-100 text-[13px]">
                        {[...punches]
                          .sort((a, b) => a.time.localeCompare(b.time))
                          .map((p) => (
                            <li key={p.type} className="flex justify-between px-3.5 py-2">
                              <span className="text-slate-500">{PUNCH_TYPE_LABEL[p.type]}</span>
                              <span className="font-medium tabular-nums text-slate-800">
                                {formatTime12(p.time)}
                              </span>
                            </li>
                          ))}
                      </ul>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => setShowWeekSummary((v) => !v)}
                    className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3.5 py-2.5 text-[13px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    Resumen de mi semana
                    {showWeekSummary ? (
                      <ChevronUp className="h-4 w-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-slate-400" />
                    )}
                  </button>

                  {showWeekSummary && weekSummary ? (
                    <div className="rounded-lg border border-slate-200 p-3.5">
                      <div className="flex items-baseline justify-between text-[13px]">
                        <span className="text-slate-500">Horas trabajadas</span>
                        <span className="font-semibold tabular-nums text-slate-900">
                          {formatDuration(weekSummary.workedMinutes)}{' '}
                          <span className="font-normal text-slate-400">
                            / {formatDuration(weekSummary.targetMinutes)}
                          </span>
                        </span>
                      </div>
                      <Progress
                        value={
                          weekSummary.targetMinutes
                            ? (weekSummary.workedMinutes / weekSummary.targetMinutes) * 100
                            : 0
                        }
                        className="mt-2"
                      />
                      <dl className="mt-3 grid grid-cols-3 divide-x divide-slate-100 text-center">
                        <div>
                          <dd className="text-sm font-semibold tabular-nums text-slate-900">
                            {weekSummary.lateCount}
                          </dd>
                          <dt className="text-[11px] text-slate-500">Retardos</dt>
                        </div>
                        <div>
                          <dd className="text-sm font-semibold tabular-nums text-slate-900">
                            {weekSummary.absenceCount}
                          </dd>
                          <dt className="text-[11px] text-slate-500">Faltas</dt>
                        </div>
                        <div>
                          <dd className="text-sm font-semibold tabular-nums text-slate-900">
                            {formatDuration(weekSummary.overtimeMinutes)}
                          </dd>
                          <dt className="text-[11px] text-slate-500">Extra</dt>
                        </div>
                      </dl>
                    </div>
                  ) : null}

                  {confirmPunch ? (
                    <div className="space-y-2 pt-1">
                      <Button size="xl" className="w-full text-base" onClick={() => doPunch(confirmPunch.type)}>
                        {confirmPunch.label}
                        <span className="ml-2 font-mono text-sm opacity-90">
                          <LiveTime format={(d) => formatClockTime(d).replace(/:\d\d /, ' ')} />
                        </span>
                      </Button>
                      <div className="flex items-center justify-between">
                        <Dropdown
                          align="start"
                          className="w-72"
                          trigger={
                            <button type="button" className="text-[13px] text-slate-500 hover:text-slate-800">
                              Registrar otro movimiento
                            </button>
                          }
                        >
                          {(['entry', 'lunch_out', 'lunch_in', 'exit'] as PunchType[]).map((t) => {
                            const blocked = canRegisterPunch(punches, t, company.attendanceSettings)
                            return (
                              <DropdownItem key={t} onSelect={() => doPunch(t)} disabled={!!blocked}>
                                <span className="flex flex-col">
                                  {PUNCH_TYPE_LABEL[t]}
                                  {blocked ? (
                                    <span className="text-[11px] font-normal text-slate-400">{blocked}</span>
                                  ) : null}
                                </span>
                              </DropdownItem>
                            )
                          })}
                        </Dropdown>
                        <button type="button" onClick={reset} className="text-[13px] text-slate-500 hover:text-slate-800">
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-3 pt-1">
                      <p className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3.5 py-2.5 text-[13px] text-emerald-800">
                        Ya registraste todos tus movimientos de hoy.
                      </p>
                      <Button variant="secondary" size="lg" className="w-full" onClick={reset}>
                        Cerrar
                      </Button>
                    </div>
                  )}
                </div>
              </FlowCard>
            )}

            {phase === 'blocked' && employee && (
              <PunchBlockedCard
                key="blocked"
                employee={employee}
                message={blockedMessage}
                punches={punches}
                trackLunch={company.attendanceSettings.trackLunch}
                allowed={allowedPunchTypes(punches, company.attendanceSettings, {
                  minutes: kiosk.minGapMinutes,
                  now: formatClock24(readClock()),
                })}
                onChoose={chooseInstead}
                onClose={reset}
                closeAfterMs={BLOCKED_SCREEN_MS}
              />
            )}

            {phase === 'success' && employee && lastPunch && (
              <motion.div
                key="success"
                initial={{ y: 10, opacity: 0 }}
                animate={{ y: 0, opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/[0.08] land:grid land:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]"
              >
                <div className="relative overflow-hidden bg-gradient-to-b from-emerald-100 via-emerald-50 to-white px-7 pb-8 pt-10 text-center tight:px-4 tight:pb-4 tight:pt-5 land:flex land:flex-col land:justify-center">
                  <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-[radial-gradient(closest-side,rgba(16,185,129,0.22),transparent)]" />
                  <div className="relative mx-auto flex h-28 w-28 items-center justify-center tight:h-20 tight:w-20 land:h-16 land:w-16">
                    <motion.span
                      initial={{ scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ delay: 0.05, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
                      className="absolute inset-0 rounded-full bg-emerald-500/15"
                    />
                    <motion.span
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ delay: 0.1, type: 'spring', stiffness: 320, damping: 16 }}
                      className="flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg shadow-emerald-500/30 ring-4 ring-white tight:h-14 tight:w-14 land:h-12 land:w-12"
                    >
                      <Check className="h-11 w-11 tight:h-8 tight:w-8" strokeWidth={3} />
                    </motion.span>
                  </div>

                  <p className="relative mt-5 text-lg font-bold uppercase tracking-wider text-emerald-700 md:text-xl tight:mt-2 tight:text-base">
                    {PUNCH_TYPE_LABEL[lastPunch.type]} registrada
                  </p>
                  <p className="relative mt-2 font-mono text-6xl font-bold tabular-nums tracking-tight text-slate-900 md:text-7xl tight:mt-1 tight:text-4xl land:text-3xl">
                    {formatTime12(lastPunch.time)}
                  </p>
                  <p className="relative mt-2 text-base text-slate-500 tight:mt-1 tight:text-sm">{formatLongDate(readClock())}</p>
                </div>

                <div className="border-t border-slate-100 px-7 pb-7 pt-6 tight:px-4 tight:pb-4 tight:pt-4 land:border-l land:border-t-0">
                  <div className="flex items-center gap-3.5 rounded-xl border border-slate-200 bg-slate-50/70 px-4 py-3.5">
                    <Avatar name={employee.fullName} size="xl" className="h-16 w-16 text-lg ring-4 ring-white shadow-sm" />
                    <div className="min-w-0">
                      <p className="truncate text-xl font-bold text-slate-900">{employee.fullName}</p>
                      <p className="truncate text-sm text-slate-500">
                        {employee.employeeNumber} · {employee.position}
                      </p>
                    </div>
                  </div>

                  {/* The photo and, beside it, a small map of where it was made. */}
                  {lastPunch.photo || lastPunch.location ? (
                    <div className={`mt-3.5 grid gap-3 ${lastPunch.photo && lastPunch.location ? 'grid-cols-2' : 'grid-cols-1'} land:hidden`}>
                      {lastPunch.photo ? (
                        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200">
                          <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-500">
                            <Camera className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{faceVerified ? 'Rostro verificado · foto guardada' : 'Foto guardada'}</span>
                          </div>
                          <img src={lastPunch.photo} alt="Foto de verificación" className="h-40 w-full object-cover" />
                        </div>
                      ) : null}
                      {lastPunch.location ? (
                        <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200">
                          <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-500">
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">Dónde se registró</span>
                          </div>
                          <MiniMap location={lastPunch.location} className="h-40 w-full" />
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {requiresEntryPhoto(company.attendanceSettings, method, lastPunch.type) ? (
                    <p className="mt-3 text-sm text-slate-600">
                      {mode === 'demo' ? 'Foto guardada en este dispositivo de demostración.' :
                        pendingSync > 0 ? 'Entrada y foto guardadas en este equipo; sincronización pendiente.' : 'Foto vinculada a la entrada para revisión.'}
                    </p>
                  ) : null}
                  {notices.length > 0 ? (
                    <div className="mt-3.5 space-y-2">
                      {notices.map((n) => (
                        <div
                          key={n.title}
                          className="flex gap-2.5 rounded-lg border border-amber-200 border-l-4 border-l-amber-500 bg-amber-50/60 px-3.5 py-2.5"
                        >
                          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                          <div>
                            <p className="text-[13px] font-semibold text-amber-900">{n.title}</p>
                            <p className="text-[13px] text-amber-800/90">{n.detail}</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="mt-4 grid grid-cols-2 gap-3 land:hidden">
                    <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                        {(() => {
                          const Icon = METHOD_META[method].Icon
                          return <Icon className="h-4 w-4" />
                        })()}
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] uppercase tracking-wide text-slate-400">Método</p>
                        <p className="truncate text-[13px] font-medium text-slate-800">{METHOD_META[method].label}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 rounded-xl border border-slate-200 px-3.5 py-3">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                        <MapPin className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] uppercase tracking-wide text-slate-400">Punto de registro</p>
                        <p className="truncate text-[13px] font-medium text-slate-800">
                          {device?.name ?? branch?.name ?? '—'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {lastPunch.location ? (
                    <div className="land:hidden">
                      <KioskLocationLine location={lastPunch.location} branchName={branch?.name} />
                    </div>
                  ) : null}

                  <Button className="mt-5 w-full text-base tight:mt-3" size="xl" onClick={reset}>
                    Listo
                  </Button>
                </div>

                {/* Auto-close countdown */}
                <div className="h-1 bg-slate-100 land:col-span-2">
                  <motion.div
                    className="h-full origin-left bg-emerald-500/70"
                    initial={{ scaleX: 1 }}
                    animate={{ scaleX: 0 }}
                    transition={{
                      duration: (lastPunch.photo ? SUCCESS_SCREEN_MS_WITH_PHOTO : SUCCESS_SCREEN_MS) / 1000,
                      ease: 'linear',
                    }}
                  />
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      <p className="px-4 pb-4 text-center text-xs text-slate-400 land:hidden">Nexotime · Control de asistencia · {copyrightLine()}</p>
      </section>

      {/* A device turned into the clock (see LoginPage / ActivationPage) must not keep the factory exit code:
          whoever set it up chooses theirs before the clock opens for the staff. Nobody is asked what the device is. */}
      <ExitCodeSetup
        open={
          mode === 'live' &&
          (deviceUse === 'kiosk' || sharedDevice) &&
          !dedicatedAccount &&
          roleCan(currentUserRole, 'settings.manage') &&
          kiosk.exitPin === KIOSK_DEFAULTS.exitPin
        }
        onSave={(exitPin) =>
          updateSettings({ kiosk: { ...(company.attendanceSettings.kiosk ?? {}), exitPin } }, currentUser)
        }
      />

      <KioskExitGate
        open={showExitGate}
        expectedPin={kiosk.exitPin}
        signsOut={dedicatedAccount}
        note={
          sharedDevice
            ? 'Este reloj usa una cuenta de administración. Es más seguro usar la cuenta «Reloj checador (tablet)»: créala en Usuarios → Nuevo usuario.'
            : undefined
        }
        onClose={() => setShowExitGate(false)}
        // A full load, not a route change: the tablet's page may be days old, and the panel must come from the current build.
        // The code was typed correctly: back to the welcome page ("Sesión iniciada" menu: panel, clock, portal),
        // with the panel open for the next 15 minutes.
        onSuccess={() => {
          if (dedicatedAccount) {
            void signOutLive()
              .catch(() => undefined)
              .finally(() => window.location.assign('/bienvenida'))
            return
          }
          unlockPanel()
          window.location.assign('/bienvenida')
        }}
      />
    </div>
  )
}

/** 146 → "2 h 26 min" */
function humanMinutes(total: number): string {
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h === 0) return `${m} min`
  return m === 0 ? `${h} h` : `${h} h ${m} min`
}

function FlowCard({
  children,
  onBack,
  title,
}: {
  children: React.ReactNode
  onBack: () => void
  title?: string
}) {
  return (
    <motion.div
      initial={{ y: 10 }}
      animate={{ y: 0 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-md"
    >
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 py-3 tight:px-4 tight:py-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-[13px] font-medium text-slate-600 hover:text-slate-900"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Volver
        </button>
        {title ? <span className="text-[13px] text-slate-500">{title}</span> : null}
      </div>
      <div className="p-6 tight:p-3">{children}</div>
    </motion.div>
  )
}

/** "Se registra solo en N s": the person sees how long is left to cancel or choose another movement. */
function AutoRegisterCountdown({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds)
  useEffect(() => {
    const id = window.setInterval(() => setLeft((n) => Math.max(0, n - 1)), 1000)
    return () => clearInterval(id)
  }, [])
  return (
    <div className="space-y-1.5">
      <div className="h-2 overflow-hidden rounded-full bg-slate-100">
        <motion.div
          className="h-full origin-left rounded-full bg-emerald-500"
          initial={{ scaleX: 1 }}
          animate={{ scaleX: 0 }}
          transition={{ duration: seconds, ease: 'linear' }}
        />
      </div>
      <p className="text-center text-sm font-medium text-slate-600">
        Se registra solo en {left} s · toca <span className="font-semibold">Registrar ahora</span> o cancela
      </p>
    </div>
  )
}

/** Analog + digital clock and date of the side panel: the only part of the page that ticks every second. */
function SideClock() {
  const now = useLiveClock()
  return (
    <>
      <AnalogClock now={now} className="hidden h-56 w-56 lg:block xl:h-64 xl:w-64" />
      <div className="lg:text-center">
        <p className="whitespace-nowrap font-mono text-4xl font-semibold tabular-nums tracking-tight sm:text-5xl lg:text-4xl xl:text-5xl 2xl:text-6xl tight:text-2xl">
          {formatClockTime(now)}
        </p>
        <p className="mt-2 text-sm text-slate-300 tight:mt-0 tight:text-[11px]">{formatLongDate(now)}</p>
      </div>
    </>
  )
}

/**
 * Where the movement was stamped. A text line, not an embedded map: loading a whole third-party map
 * page at the moment someone clocks in froze weak tablets (and needs the Internet). A device reading
 * without real precision is a guess from the network, and is said plainly.
 */
function KioskLocationLine({ location, branchName }: { location: PunchLocation; branchName?: string }) {
  const fixed = locationSource(location) === 'branch'
  const rough = !fixed && (location.accuracy ?? Infinity) > ROUGH_FIX_METERS
  return (
    <div className={`mt-3 rounded-xl border px-3.5 py-3 ${rough ? 'border-amber-200 bg-amber-50/60' : 'border-slate-200'}`}>
      <div className="flex items-center gap-2.5">
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
            rough ? 'bg-amber-100 text-amber-700' : 'bg-emerald-50 text-emerald-600'
          }`}
        >
          <MapPin className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] uppercase tracking-wide text-slate-400">
            {fixed
              ? 'Ubicación de la sucursal'
              : rough
                ? `Ubicación aproximada del equipo${location.accuracy != null ? ` · ±${formatDistance(location.accuracy)}` : ''}`
                : `Ubicación por GPS${location.accuracy != null ? ` · ±${Math.round(location.accuracy)} m` : ''}`}
          </p>
          <p className="truncate text-sm font-medium text-slate-800">
            {branchName ?? 'Ubicación registrada'} · {location.lat.toFixed(5)}, {location.lng.toFixed(5)}
          </p>
        </div>
      </div>
      {rough ? (
        <p className="mt-2 text-xs leading-snug text-amber-800">
          Este equipo no sabe su ubicación exacta. Para que quede la correcta, en Sucursales pega el punto de esta
          sucursal desde Google Maps.
        </p>
      ) : null}
    </div>
  )
}
