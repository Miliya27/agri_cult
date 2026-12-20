import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  Check,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Tractor,
} from 'lucide-react'
import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { listVillages } from '@/api/auth'
import { getBooking } from '@/api/bookings'
import { isNetworkError } from '@/api/client'
import { completeJob, getJob, startJob } from '@/api/jobs'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { ReportBreakdownDialog } from '@/components/operator/ReportBreakdownDialog'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  buildMapsUrl,
  formatDateTime,
  formatElapsed,
  getCropLabel,
} from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import { cn } from '@/lib/utils'
import type { Job } from '@/types/api'

type StepperKey = 'start' | 'in_progress' | 'complete'

interface CompleteFormErrors {
  endMeter?: string
  areaAcres?: string
  dieselLitres?: string
  photo?: string
}

function sanitizeDecimalInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '')
  const firstDot = cleaned.indexOf('.')
  if (firstDot === -1) return cleaned
  return `${cleaned.slice(0, firstDot + 1)}${cleaned.slice(firstDot + 1).replace(/\./g, '')}`
}

function getActiveStep(job: Job, showCompleteForm: boolean): StepperKey {
  if (job.status === 'assigned') return 'start'
  if (job.status === 'in_progress') {
    return showCompleteForm ? 'complete' : 'in_progress'
  }
  return 'complete'
}

const STEP_LABELS: Array<{ key: StepperKey; label: string }> = [
  { key: 'start', label: STRINGS.pages.operator.stepStart },
  { key: 'in_progress', label: STRINGS.pages.operator.stepInProgress },
  { key: 'complete', label: STRINGS.pages.operator.stepComplete },
]

export function OperatorJobDetail() {
  const { id } = useParams()
  const jobId = Number(id)

  const [job, setJob] = useState<Job | null>(null)
  const [loading, setLoading] = useState(Number.isInteger(jobId) && jobId > 0)
  const [loadError, setLoadError] = useState<unknown>(null)

  const [showCompleteForm, setShowCompleteForm] = useState(false)
  const [breakdownOpen, setBreakdownOpen] = useState(false)
  const [nowMs, setNowMs] = useState(() => Date.now())

  // Start step state
  const [startMeter, setStartMeter] = useState('')
  const [startMeterError, setStartMeterError] = useState<string | null>(null)
  const [startSubmitError, setStartSubmitError] = useState<unknown>(null)
  const [starting, setStarting] = useState(false)

  // Complete step state
  const [endMeter, setEndMeter] = useState('')
  const [areaAcres, setAreaAcres] = useState('')
  const [dieselLitres, setDieselLitres] = useState('')
  const [photoFile, setPhotoFile] = useState<File | null>(null)
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const [completeErrors, setCompleteErrors] = useState<CompleteFormErrors>({})
  const [completeSubmitError, setCompleteSubmitError] = useState<unknown>(null)
  const [completing, setCompleting] = useState(false)

  const fetchEnrichedJob = useCallback(async (id: number): Promise<Job> => {
    const loaded = await getJob(id)
    const [booking, villagesRes] = await Promise.all([
      getBooking(loaded.booking_id).catch(() => null),
      listVillages().catch(() => ({ items: [], total: 0 })),
    ])
    const village =
      booking?.village_id !== undefined
        ? villagesRes.items.find((item) => item.id === booking.village_id)
        : undefined
    return {
      ...loaded,
      machine_name: loaded.machine_name ?? booking?.machine_type,
      village_name: loaded.village_name ?? booking?.village_name ?? village?.name,
      field_latitude: loaded.field_latitude ?? village?.latitude ?? null,
      field_longitude: loaded.field_longitude ?? village?.longitude ?? null,
      scheduled_start: loaded.scheduled_start ?? booking?.requested_start ?? null,
      field_area_acres: loaded.field_area_acres ?? booking?.estimated_quantity ?? null,
    }
  }, [])

  const applyJob = useCallback((loaded: Job) => {
    setJob((prev) => ({
      ...prev,
      ...loaded,
      machine_name: loaded.machine_name ?? prev?.machine_name,
      village_name: loaded.village_name ?? prev?.village_name,
      field_latitude: loaded.field_latitude ?? prev?.field_latitude,
      field_longitude: loaded.field_longitude ?? prev?.field_longitude,
      scheduled_start: loaded.scheduled_start ?? prev?.scheduled_start,
      field_area_acres: loaded.field_area_acres ?? prev?.field_area_acres,
    }))
    if (loaded.field_area_acres) {
      setAreaAcres((prev) => prev || loaded.field_area_acres || '')
    }
  }, [])

  const fetchJob = useCallback(async () => {
    if (!Number.isInteger(jobId) || jobId <= 0) return
    setLoading(true)
    setLoadError(null)
    try {
      const loaded = await fetchEnrichedJob(jobId)
      applyJob(loaded)
    } catch (err) {
      setLoadError(err)
    } finally {
      setLoading(false)
    }
  }, [jobId, fetchEnrichedJob, applyJob])

  useEffect(() => {
    if (!Number.isInteger(jobId) || jobId <= 0) return
    let cancelled = false
    fetchEnrichedJob(jobId)
      .then((loaded) => {
        if (!cancelled) {
          applyJob(loaded)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(err)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [jobId, fetchEnrichedJob, applyJob])

  // Tick elapsed clock while job is actively in progress.
  useEffect(() => {
    if (job?.status !== 'in_progress' || !job.started_at) return
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [job?.status, job?.started_at])

  // Release temporary object URLs created for photo preview.
  useEffect(() => {
    return () => {
      if (photoPreviewUrl) {
        URL.revokeObjectURL(photoPreviewUrl)
      }
    }
  }, [photoPreviewUrl])

  const submitStart = async () => {
    if (!job) return
    const parsed = Number(startMeter)
    if (!startMeter.trim() || !Number.isFinite(parsed) || parsed < 0) {
      setStartMeterError(STRINGS.pages.operator.startMeterError)
      return
    }
    setStartMeterError(null)
    setStartSubmitError(null)
    setStarting(true)
    try {
      const updated = await startJob(job.id, { start_meter: startMeter.trim() })
      applyJob(updated)
      setNowMs(Date.now())
      toast.success(STRINGS.pages.operator.startSuccessToast)
    } catch (err) {
      setStartSubmitError(err)
    } finally {
      setStarting(false)
    }
  }

  const handleStartSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void submitStart()
  }

  const handlePhotoChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl)
    }
    setPhotoFile(file)
    setPhotoPreviewUrl(file ? URL.createObjectURL(file) : null)
    if (file && completeErrors.photo) {
      setCompleteErrors((prev) => ({ ...prev, photo: undefined }))
    }
  }

  const clearPhoto = () => {
    if (photoPreviewUrl) {
      URL.revokeObjectURL(photoPreviewUrl)
    }
    setPhotoFile(null)
    setPhotoPreviewUrl(null)
  }

  const submitComplete = async () => {
    if (!job) return
    const errors: CompleteFormErrors = {}
    const parsedEnd = Number(endMeter)
    const parsedStart = Number(job.start_meter ?? '0')

    if (!endMeter.trim() || !Number.isFinite(parsedEnd)) {
      errors.endMeter = STRINGS.pages.operator.endMeterRequiredError
    } else if (parsedEnd < parsedStart) {
      errors.endMeter = STRINGS.pages.operator.endMeterDecreasingError
    }

    if (areaAcres.trim()) {
      const parsedArea = Number(areaAcres)
      if (!Number.isFinite(parsedArea) || parsedArea <= 0) {
        errors.areaAcres = STRINGS.pages.operator.areaCoveredError
      }
    }

    if (dieselLitres.trim()) {
      const parsedDiesel = Number(dieselLitres)
      if (!Number.isFinite(parsedDiesel) || parsedDiesel < 0) {
        errors.dieselLitres = STRINGS.pages.operator.dieselError
      }
    }

    if (!photoFile) {
      errors.photo = STRINGS.pages.operator.photoRequiredError
    }

    setCompleteErrors(errors)
    if (Object.keys(errors).length > 0 || !photoFile) {
      return
    }

    setCompleteSubmitError(null)
    setCompleting(true)
    try {
      const updated = await completeJob(job.id, {
        end_meter: endMeter.trim(),
        area_acres: areaAcres.trim() ? areaAcres.trim() : undefined,
        diesel_litres: dieselLitres.trim() ? dieselLitres.trim() : undefined,
        photo: photoFile,
      })
      applyJob(updated)
      setShowCompleteForm(false)
      toast.success(STRINGS.pages.operator.completeSuccessToast)
    } catch (err) {
      setCompleteSubmitError(err)
    } finally {
      setCompleting(false)
    }
  }

  const handleCompleteSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    void submitComplete()
  }

  if (!Number.isInteger(jobId) || jobId <= 0) {
    return (
      <section className="space-y-4">
        <ErrorMessage message="Invalid job ID." />
        <Button asChild variant="outline" className="h-11 gap-2">
          <Link to="/operator">
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>{STRINGS.pages.operator.backToJobs}</span>
          </Link>
        </Button>
      </section>
    )
  }

  const mapsUrl = job
    ? buildMapsUrl(job.field_latitude, job.field_longitude, job.village_name)
    : null
  const activeStepKey = job ? getActiveStep(job, showCompleteForm) : 'start'
  const activeStepIndex = STEP_LABELS.findIndex((item) => item.key === activeStepKey)
  const isFinished =
    job?.status === 'completed' ||
    job?.status === 'confirmed' ||
    job?.status === 'disputed'

  return (
    <section className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          to="/operator"
          className="inline-flex h-10 items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>{STRINGS.pages.operator.backToJobs}</span>
        </Link>
        {job && <StatusBadge status={job.status} />}
      </div>

      {loading ? (
        <LoadingSpinner className="py-16" />
      ) : loadError ? (
        <ErrorMessage
          error={loadError}
          message={
            isNetworkError(loadError) ? STRINGS.pages.operator.offlineLoadError : undefined
          }
          onRetry={() => void fetchJob()}
        />
      ) : job ? (
        <div className="space-y-5">
          {/* Job header summary */}
          <Card>
            <CardContent className="space-y-3 pt-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="space-y-1">
                  <p className="text-xs font-medium text-muted-foreground">
                    {STRINGS.pages.operator.jobIdPrefix}
                    {job.id}
                  </p>
                  <h1 className="text-xl font-semibold tracking-tight text-foreground">
                    {job.farmer_name ?? `Booking #${job.booking_id}`}
                  </h1>
                  <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
                    <MapPin className="size-4 shrink-0" aria-hidden="true" />
                    <span>
                      {[job.village_name, job.field_name].filter(Boolean).join(' · ') || '—'}
                    </span>
                  </p>
                </div>

                {mapsUrl && (
                  <Button asChild variant="outline" className="h-11 gap-2 sm:shrink-0">
                    <a href={mapsUrl} target="_blank" rel="noopener noreferrer">
                      <ExternalLink className="size-4" aria-hidden="true" />
                      <span>{STRINGS.pages.operator.openInMaps}</span>
                    </a>
                  </Button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-border pt-3 text-sm text-muted-foreground">
                {job.machine_name && (
                  <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                    <Tractor className="size-4 text-muted-foreground" aria-hidden="true" />
                    {job.machine_name}
                  </span>
                )}
                {(job.field_area_acres ?? job.area_acres) && (
                  <span className="tabular-nums">
                    {job.field_area_acres ?? job.area_acres}{' '}
                    {STRINGS.pages.operator.acresUnit}
                  </span>
                )}
                {job.crop_type && <span>{getCropLabel(job.crop_type)}</span>}
              </div>
            </CardContent>
          </Card>

          {/* Stepper */}
          <ol className="grid grid-cols-3 gap-2" aria-label="Job progress">
            {STEP_LABELS.map((item, index) => {
              const isDone = isFinished || index < activeStepIndex
              const isCurrent = !isFinished && index === activeStepIndex
              return (
                <li
                  key={item.key}
                  className={cn(
                    'flex items-center gap-1.5 rounded-md border px-2 py-2 text-xs font-medium sm:gap-2 sm:px-3 sm:py-2.5 sm:text-sm',
                    isCurrent
                      ? 'border-primary bg-accent text-accent-foreground'
                      : isDone
                        ? 'border-primary/40 bg-card text-foreground'
                        : 'border-border bg-card text-muted-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'flex size-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold',
                      isCurrent || isDone
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {isDone ? <Check className="size-3" aria-hidden="true" /> : index + 1}
                  </span>
                  <span className="truncate">{item.label}</span>
                </li>
              )
            })}
          </ol>

          {/* Step 1: Start */}
          {job.status === 'assigned' && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">
                  {STRINGS.pages.operator.startSectionTitle}
                </CardTitle>
                <CardDescription>
                  {STRINGS.pages.operator.startSectionDescription}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleStartSubmit} noValidate className="space-y-5">
                  {Boolean(startSubmitError) && (
                    <ErrorMessage
                      error={startSubmitError}
                      message={
                        isNetworkError(startSubmitError)
                          ? STRINGS.pages.operator.offlineRetryError
                          : undefined
                      }
                      onRetry={() => void submitStart()}
                    />
                  )}

                  <Field data-invalid={Boolean(startMeterError)}>
                    <FieldLabel htmlFor="start-meter" className="text-base">
                      {STRINGS.pages.operator.startMeterLabel}
                    </FieldLabel>
                    <Input
                      id="start-meter"
                      type="text"
                      inputMode="decimal"
                      placeholder={STRINGS.pages.operator.startMeterPlaceholder}
                      value={startMeter}
                      onChange={(event) => {
                        setStartMeter(sanitizeDecimalInput(event.target.value))
                        if (startMeterError) setStartMeterError(null)
                      }}
                      aria-invalid={Boolean(startMeterError)}
                      disabled={starting}
                      className="h-14 text-xl font-medium tabular-nums"
                    />
                    {startMeterError && <FieldError>{startMeterError}</FieldError>}
                  </Field>

                  <Button
                    type="submit"
                    disabled={starting}
                    className="h-14 w-full text-base font-semibold"
                  >
                    {starting ? (
                      <>
                        <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                        <span>{STRINGS.pages.operator.startingJobAction}</span>
                      </>
                    ) : (
                      <span>{STRINGS.pages.operator.startJobAction}</span>
                    )}
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Step 2: In progress */}
          {job.status === 'in_progress' && !showCompleteForm && (
            <Card>
              <CardHeader className="text-center">
                <CardDescription>{STRINGS.pages.operator.elapsedLabel}</CardDescription>
                <CardTitle className="font-mono text-4xl font-semibold tracking-tight tabular-nums text-foreground">
                  {job.started_at ? formatElapsed(job.started_at, nowMs) : '00:00:00'}
                </CardTitle>
              </CardHeader>

              <CardContent className="space-y-5">
                <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/40 p-4 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      {STRINGS.pages.operator.startMeterLabel}
                    </dt>
                    <dd className="mt-0.5 text-base font-semibold tabular-nums text-foreground">
                      {job.start_meter ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">
                      {STRINGS.pages.operator.startedAtLabel}
                    </dt>
                    <dd className="mt-0.5 text-sm font-medium text-foreground">
                      {job.started_at ? formatDateTime(job.started_at) : '—'}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-3">
                  <Button
                    type="button"
                    onClick={() => setShowCompleteForm(true)}
                    className="h-14 w-full text-base font-semibold"
                  >
                    {STRINGS.pages.operator.proceedToCompleteAction}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setBreakdownOpen(true)}
                    className="h-12 w-full gap-2 border-destructive/30 text-base text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <AlertTriangle className="size-4" aria-hidden="true" />
                    <span>{STRINGS.pages.operator.reportBreakdownAction}</span>
                  </Button>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Step 3: Complete form */}
          {job.status === 'in_progress' && showCompleteForm && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">
                  {STRINGS.pages.operator.completeSectionTitle}
                </CardTitle>
                <CardDescription>
                  {STRINGS.pages.operator.completeSectionDescription}
                  {job.start_meter ? ` (${STRINGS.pages.operator.startMeterLabel}: ${job.start_meter})` : ''}
                </CardDescription>
              </CardHeader>

              <CardContent>
                <form onSubmit={handleCompleteSubmit} noValidate className="space-y-5">
                  {Boolean(completeSubmitError) && (
                    <ErrorMessage
                      error={completeSubmitError}
                      message={
                        isNetworkError(completeSubmitError)
                          ? STRINGS.pages.operator.offlineRetryError
                          : undefined
                      }
                      onRetry={() => void submitComplete()}
                    />
                  )}

                  <FieldGroup>
                    <Field data-invalid={Boolean(completeErrors.endMeter)}>
                      <FieldLabel htmlFor="end-meter" className="text-base">
                        {STRINGS.pages.operator.endMeterLabel}
                      </FieldLabel>
                      <Input
                        id="end-meter"
                        type="text"
                        inputMode="decimal"
                        placeholder={STRINGS.pages.operator.endMeterPlaceholder}
                        value={endMeter}
                        onChange={(event) => {
                          setEndMeter(sanitizeDecimalInput(event.target.value))
                          if (completeErrors.endMeter) {
                            setCompleteErrors((prev) => ({ ...prev, endMeter: undefined }))
                          }
                        }}
                        aria-invalid={Boolean(completeErrors.endMeter)}
                        disabled={completing}
                        className="h-12 text-lg tabular-nums"
                      />
                      {completeErrors.endMeter && (
                        <FieldError>{completeErrors.endMeter}</FieldError>
                      )}
                    </Field>

                    <Field data-invalid={Boolean(completeErrors.areaAcres)}>
                      <FieldLabel htmlFor="area-covered" className="text-base">
                        {STRINGS.pages.operator.areaCoveredLabel}
                      </FieldLabel>
                      <Input
                        id="area-covered"
                        type="text"
                        inputMode="decimal"
                        placeholder={STRINGS.pages.operator.areaCoveredPlaceholder}
                        value={areaAcres}
                        onChange={(event) => {
                          setAreaAcres(sanitizeDecimalInput(event.target.value))
                          if (completeErrors.areaAcres) {
                            setCompleteErrors((prev) => ({ ...prev, areaAcres: undefined }))
                          }
                        }}
                        aria-invalid={Boolean(completeErrors.areaAcres)}
                        disabled={completing}
                        className="h-12 text-lg tabular-nums"
                      />
                      {completeErrors.areaAcres && (
                        <FieldError>{completeErrors.areaAcres}</FieldError>
                      )}
                    </Field>

                    <Field data-invalid={Boolean(completeErrors.dieselLitres)}>
                      <FieldLabel htmlFor="diesel-litres" className="text-base">
                        {STRINGS.pages.operator.dieselLabel}
                      </FieldLabel>
                      <Input
                        id="diesel-litres"
                        type="text"
                        inputMode="decimal"
                        placeholder={STRINGS.pages.operator.dieselPlaceholder}
                        value={dieselLitres}
                        onChange={(event) => {
                          setDieselLitres(sanitizeDecimalInput(event.target.value))
                          if (completeErrors.dieselLitres) {
                            setCompleteErrors((prev) => ({ ...prev, dieselLitres: undefined }))
                          }
                        }}
                        aria-invalid={Boolean(completeErrors.dieselLitres)}
                        disabled={completing}
                        className="h-12 text-lg tabular-nums"
                      />
                      {completeErrors.dieselLitres && (
                        <FieldError>{completeErrors.dieselLitres}</FieldError>
                      )}
                    </Field>

                    <Field data-invalid={Boolean(completeErrors.photo)}>
                      <FieldLabel htmlFor="completion-photo" className="text-base">
                        {STRINGS.pages.operator.photoLabel}
                      </FieldLabel>

                      {photoPreviewUrl ? (
                        <div className="space-y-2">
                          <img
                            src={photoPreviewUrl}
                            alt="Completion photo preview"
                            className="h-52 w-full rounded-lg border border-border object-cover"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={clearPhoto}
                            disabled={completing}
                            className="h-10 w-full gap-2"
                          >
                            <Camera className="size-4" aria-hidden="true" />
                            <span>{STRINGS.pages.operator.photoRemoveAction}</span>
                          </Button>
                        </div>
                      ) : (
                        <label
                          htmlFor="completion-photo"
                          className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-border bg-muted/30 px-4 py-6 text-center text-sm text-muted-foreground transition-colors hover:bg-muted/60"
                        >
                          <Camera className="size-6 text-foreground" aria-hidden="true" />
                          <span>{STRINGS.pages.operator.photoCaptureHint}</span>
                        </label>
                      )}

                      <input
                        id="completion-photo"
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handlePhotoChange}
                        disabled={completing}
                        className="sr-only"
                      />
                      {completeErrors.photo && <FieldError>{completeErrors.photo}</FieldError>}
                    </Field>
                  </FieldGroup>

                  <div className="flex flex-col-reverse gap-2 sm:flex-row">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setShowCompleteForm(false)}
                      disabled={completing}
                      className="h-12 sm:w-40"
                    >
                      {STRINGS.pages.operator.backToTimerAction}
                    </Button>
                    <Button
                      type="submit"
                      disabled={completing}
                      className="h-14 flex-1 text-base font-semibold"
                    >
                      {completing ? (
                        <>
                          <Loader2 className="size-5 animate-spin" aria-hidden="true" />
                          <span>{STRINGS.pages.operator.submittingCompleteAction}</span>
                        </>
                      ) : (
                        <span>{STRINGS.pages.operator.submitCompleteAction}</span>
                      )}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Success / completed summary */}
          {isFinished && (
            <Card>
              <CardHeader className="items-center text-center">
                <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-accent text-primary">
                  <CheckCircle2 className="size-7" aria-hidden="true" />
                </div>
                <CardTitle className="text-xl">
                  {STRINGS.pages.operator.successTitle}
                </CardTitle>
                <CardDescription>{STRINGS.pages.operator.successDescription}</CardDescription>
              </CardHeader>

              <CardContent className="space-y-5">
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg border border-border bg-muted/40 p-4 text-center">
                    <p className="text-xs text-muted-foreground">
                      {STRINGS.pages.operator.successHoursLabel}
                    </p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                      {job.hours_worked ?? '—'} {STRINGS.pages.operator.hoursUnit}
                    </p>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/40 p-4 text-center">
                    <p className="text-xs text-muted-foreground">
                      {STRINGS.pages.operator.successAcresLabel}
                    </p>
                    <p className="mt-1 text-2xl font-semibold tabular-nums text-foreground">
                      {job.area_acres ?? '—'} {STRINGS.pages.operator.acresUnit}
                    </p>
                  </div>
                </div>

                {(photoPreviewUrl || job.photos?.[0]?.url) && (
                  <img
                    src={photoPreviewUrl ?? job.photos?.[0]?.url}
                    alt="Uploaded completion photo"
                    className="h-44 w-full rounded-lg border border-border object-cover"
                  />
                )}

                <dl className="divide-y divide-border text-sm">
                  <div className="flex items-center justify-between gap-4 py-2.5">
                    <dt className="text-muted-foreground">
                      {STRINGS.pages.operator.successStartMeterLabel}
                    </dt>
                    <dd className="font-medium tabular-nums text-foreground">
                      {job.start_meter ?? '—'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-4 py-2.5">
                    <dt className="text-muted-foreground">
                      {STRINGS.pages.operator.successEndMeterLabel}
                    </dt>
                    <dd className="font-medium tabular-nums text-foreground">
                      {job.end_meter ?? '—'}
                    </dd>
                  </div>
                  {job.completed_at && (
                    <div className="flex items-center justify-between gap-4 py-2.5">
                      <dt className="text-muted-foreground">
                        {STRINGS.pages.operator.successCompletedAtLabel}
                      </dt>
                      <dd className="font-medium text-foreground">
                        {formatDateTime(job.completed_at)}
                      </dd>
                    </div>
                  )}
                </dl>

                <Button asChild className="h-12 w-full text-base">
                  <Link to="/operator">{STRINGS.pages.operator.backToJobs}</Link>
                </Button>
              </CardContent>
            </Card>
          )}

          {job.machine_id && (
            <ReportBreakdownDialog
              open={breakdownOpen}
              onOpenChange={setBreakdownOpen}
              machineId={job.machine_id}
              machineName={job.machine_name}
              defaultEngineHours={job.start_meter}
            />
          )}
        </div>
      ) : null}
    </section>
  )
}
