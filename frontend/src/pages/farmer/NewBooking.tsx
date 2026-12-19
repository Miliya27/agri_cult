import { ArrowLeft, ArrowRight, Check, Loader2, Tractor, Wrench } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { listVillages } from '@/api/auth'
import { createBooking } from '@/api/bookings'
import { listFields } from '@/api/fields'
import { listMachineTypes } from '@/api/machines'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/context/AuthContext'
import {
  formatDateTime,
  formatDeposit,
  formatInr,
  formatRateWithUnit,
  formatUnitPlural,
  istDateTimeInputToUtcIso,
  multiplyRateByQuantity,
} from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import { cn } from '@/lib/utils'
import type { Field as FieldRecord, MachineType, Village } from '@/types/api'

type Step = 1 | 2 | 3

interface Step2Errors {
  fieldId?: string
  requestedStart?: string
  quantity?: string
}

const STEPS: Array<{ step: Step; label: string }> = [
  { step: 1, label: STRINGS.pages.farmer.bookStep1 },
  { step: 2, label: STRINGS.pages.farmer.bookStep2 },
  { step: 3, label: STRINGS.pages.farmer.bookStep3 },
]

export function FarmerNewBooking() {
  const { user } = useAuth()
  const farmerId = user?.farmer_id ?? undefined
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const preselectedTypeId = Number(searchParams.get('machineTypeId'))

  const [machineTypes, setMachineTypes] = useState<MachineType[]>([])
  const [fields, setFields] = useState<FieldRecord[]>([])
  const [villages, setVillages] = useState<Village[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState<unknown>(null)

  const [step, setStep] = useState<Step>(1)
  const [machineTypeId, setMachineTypeId] = useState<number | null>(null)
  const [fieldId, setFieldId] = useState('')
  const [requestedStart, setRequestedStart] = useState('')
  const [quantity, setQuantity] = useState('')
  const [notes, setNotes] = useState('')

  const [step1Error, setStep1Error] = useState<string | null>(null)
  const [step2Errors, setStep2Errors] = useState<Step2Errors>({})
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  const applyInitialData = useCallback(
    (typesRes: MachineType[], fieldsRes: FieldRecord[], villagesRes: Village[]) => {
      setMachineTypes(typesRes)
      setFields(fieldsRes)
      setVillages(villagesRes)
      if (
        Number.isInteger(preselectedTypeId) &&
        typesRes.some((item) => item.id === preselectedTypeId)
      ) {
        setMachineTypeId(preselectedTypeId)
      }
    },
    [preselectedTypeId],
  )

  const loadData = useCallback(async () => {
    setLoading(true)
    setLoadError(null)
    try {
      const [typesRes, fieldsRes, villagesRes] = await Promise.all([
        listMachineTypes(),
        listFields({ limit: 100 }),
        listVillages(),
      ])
      applyInitialData(typesRes.items, fieldsRes.items, villagesRes.items)
    } catch (err) {
      setLoadError(err)
    } finally {
      setLoading(false)
    }
  }, [applyInitialData])

  useEffect(() => {
    let cancelled = false
    Promise.all([listMachineTypes(), listFields({ limit: 100 }), listVillages()])
      .then(([typesRes, fieldsRes, villagesRes]) => {
        if (!cancelled) {
          applyInitialData(typesRes.items, fieldsRes.items, villagesRes.items)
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
  }, [applyInitialData])

  const villageNames = useMemo(
    () => new Map(villages.map((village) => [village.id, village.name])),
    [villages],
  )

  const visibleFields = useMemo(() => {
    if (farmerId === undefined) return fields
    return fields.filter((field) => field.farmer_id === farmerId)
  }, [fields, farmerId])

  const selectedMachineType = useMemo(
    () => machineTypes.find((item) => item.id === machineTypeId) ?? null,
    [machineTypes, machineTypeId],
  )

  const selectedField = useMemo(
    () => visibleFields.find((item) => String(item.id) === fieldId) ?? null,
    [visibleFields, fieldId],
  )

  const estimatedCost = useMemo(() => {
    if (!selectedMachineType || !quantity.trim()) return '0.00'
    return multiplyRateByQuantity(selectedMachineType.rate, quantity)
  }, [selectedMachineType, quantity])

  const handleFieldChange = (value: string) => {
    setFieldId(value)
    if (step2Errors.fieldId) {
      setStep2Errors((prev) => ({ ...prev, fieldId: undefined }))
    }
    // Prefill area when booking acre-billed equipment and quantity is empty.
    if (selectedMachineType?.billing_unit === 'acre' && !quantity.trim()) {
      const picked = visibleFields.find((item) => String(item.id) === value)
      if (picked) {
        setQuantity(picked.area_acres)
      }
    }
  }

  const goFromStep1 = () => {
    if (!machineTypeId) {
      setStep1Error(STRINGS.pages.farmer.bookSelectEquipmentError)
      return
    }
    setStep1Error(null)
    setStep(2)
  }

  const goFromStep2 = () => {
    const errors: Step2Errors = {}

    if (!fieldId) {
      errors.fieldId = STRINGS.pages.farmer.bookFieldError
    }

    const utcStart = requestedStart ? istDateTimeInputToUtcIso(requestedStart) : ''
    if (!utcStart) {
      errors.requestedStart = STRINGS.pages.farmer.bookDateTimeError
    }

    const parsedQuantity = Number(quantity)
    if (!quantity.trim() || !Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
      errors.quantity = STRINGS.pages.farmer.bookQuantityError
    }

    setStep2Errors(errors)
    if (Object.keys(errors).length > 0) {
      return
    }
    setSubmitError(null)
    setStep(3)
  }

  const handleSubmit = async () => {
    if (!selectedMachineType || !selectedField || !requestedStart) return
    const utcStart = istDateTimeInputToUtcIso(requestedStart)
    if (!utcStart) {
      setStep2Errors((prev) => ({
        ...prev,
        requestedStart: STRINGS.pages.farmer.bookDateTimeError,
      }))
      setStep(2)
      return
    }
    setSubmitError(null)
    setSubmitting(true)
    try {
      await createBooking({
        field_id: selectedField.id,
        machine_type_id: selectedMachineType.id,
        requested_start: utcStart,
        estimated_quantity: Number(quantity).toFixed(2),
        notes: notes.trim() ? notes.trim() : null,
      })
      toast.success(STRINGS.pages.farmer.bookSuccessToast)
      navigate('/farmer/bookings', { replace: true })
    } catch (err) {
      setSubmitError(err)
    } finally {
      setSubmitting(false)
    }
  }

  const hasDeposit = selectedMachineType ? Number(selectedMachineType.deposit) > 0 : false

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {STRINGS.pages.farmer.bookTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.farmer.bookSubtitle}
          </p>
        </div>
        <Link
          to="/farmer/equipment"
          className="text-sm font-medium text-primary hover:underline"
        >
          {STRINGS.pages.farmer.viewEquipmentLink}
        </Link>
      </div>

      {/* 3-step indicator */}
      <ol className="grid grid-cols-3 gap-2" aria-label="Booking steps">
        {STEPS.map((item) => {
          const isCurrent = step === item.step
          const isDone = step > item.step
          return (
            <li
              key={item.step}
              className={cn(
                'flex items-center gap-2 rounded-md border px-3 py-2 text-xs font-medium sm:text-sm',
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
                {isDone ? <Check className="size-3" aria-hidden="true" /> : item.step}
              </span>
              <span className="truncate">{item.label}</span>
            </li>
          )
        })}
      </ol>

      {loading ? (
        <LoadingSpinner className="py-16" />
      ) : loadError ? (
        <ErrorMessage error={loadError} onRetry={() => void loadData()} />
      ) : step === 1 ? (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {STRINGS.pages.farmer.bookChooseEquipmentPrompt}
          </p>

          {step1Error && <ErrorMessage message={step1Error} />}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {machineTypes.map((machineType) => {
              const selected = machineType.id === machineTypeId
              const Icon = machineType.code === 'small_tool' ? Wrench : Tractor
              return (
                <button
                  key={machineType.id}
                  type="button"
                  onClick={() => {
                    setMachineTypeId(machineType.id)
                    setStep1Error(null)
                    if (selectedField && machineType.billing_unit === 'acre') {
                      setQuantity(selectedField.area_acres)
                    }
                  }}
                  aria-pressed={selected}
                  className={cn(
                    'flex w-full items-start justify-between gap-3 rounded-lg border bg-card p-4 text-left transition-colors',
                    selected
                      ? 'border-primary bg-accent/60 ring-1 ring-primary'
                      : 'border-border hover:bg-muted/50',
                  )}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={cn(
                        'flex size-10 shrink-0 items-center justify-center rounded-md',
                        selected
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted text-muted-foreground',
                      )}
                    >
                      <Icon className="size-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">
                          {machineType.name}
                        </span>
                        {machineType.is_assumed_rate && (
                          <Badge
                            variant="outline"
                            className="border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200"
                          >
                            {STRINGS.pages.farmer.equipmentAssumedRate}
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm font-medium tabular-nums text-foreground">
                        {formatRateWithUnit(machineType.rate, machineType.billing_unit)}
                      </p>
                      {Number(machineType.deposit) > 0 && (
                        <p className="text-xs text-muted-foreground">
                          + {formatDeposit(machineType.deposit)}
                        </p>
                      )}
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

          <div className="flex justify-end pt-2">
            <Button type="button" onClick={goFromStep1} className="h-11 gap-2 px-6">
              <span>{STRINGS.pages.farmer.bookNextAction}</span>
              <ArrowRight className="size-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      ) : step === 2 && selectedMachineType ? (
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">{selectedMachineType.name}</CardTitle>
            <CardDescription>
              {formatRateWithUnit(selectedMachineType.rate, selectedMachineType.billing_unit)}
              {hasDeposit ? ` · + ${formatDeposit(selectedMachineType.deposit)}` : ''}
            </CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {visibleFields.length === 0 ? (
              <EmptyState
                title={STRINGS.pages.farmer.bookNoFieldsTitle}
                description={STRINGS.pages.farmer.bookNoFieldsDescription}
                action={
                  <Button asChild className="h-10">
                    <Link to="/farmer/fields">
                      {STRINGS.pages.farmer.bookGoToFieldsAction}
                    </Link>
                  </Button>
                }
              />
            ) : (
              <FieldGroup>
                <Field data-invalid={Boolean(step2Errors.fieldId)}>
                  <FieldLabel htmlFor="book-field">
                    {STRINGS.pages.farmer.bookFieldLabel}
                  </FieldLabel>
                  <Select value={fieldId} onValueChange={handleFieldChange}>
                    <SelectTrigger
                      id="book-field"
                      aria-invalid={Boolean(step2Errors.fieldId)}
                      className="h-11 w-full text-base"
                    >
                      <SelectValue placeholder={STRINGS.pages.farmer.bookFieldPlaceholder} />
                    </SelectTrigger>
                    <SelectContent>
                      {visibleFields.map((field) => (
                        <SelectItem key={field.id} value={String(field.id)}>
                          {field.name} ({field.area_acres} {STRINGS.pages.farmer.fieldAreaUnit})
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {step2Errors.fieldId && <FieldError>{step2Errors.fieldId}</FieldError>}
                </Field>

                <Field data-invalid={Boolean(step2Errors.requestedStart)}>
                  <FieldLabel htmlFor="book-start">
                    {STRINGS.pages.farmer.bookDateTimeLabel}
                  </FieldLabel>
                  <Input
                    id="book-start"
                    type="datetime-local"
                    value={requestedStart}
                    onChange={(event) => {
                      setRequestedStart(event.target.value)
                      if (step2Errors.requestedStart) {
                        setStep2Errors((prev) => ({ ...prev, requestedStart: undefined }))
                      }
                    }}
                    aria-invalid={Boolean(step2Errors.requestedStart)}
                    className="h-11 text-base"
                  />
                  {step2Errors.requestedStart && (
                    <FieldError>{step2Errors.requestedStart}</FieldError>
                  )}
                </Field>

                <Field data-invalid={Boolean(step2Errors.quantity)}>
                  <FieldLabel htmlFor="book-quantity">
                    {STRINGS.pages.farmer.bookQuantityLabelPrefix} (
                    {formatUnitPlural(selectedMachineType.billing_unit)})
                  </FieldLabel>
                  <Input
                    id="book-quantity"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0.01"
                    placeholder={STRINGS.pages.farmer.bookQuantityPlaceholder}
                    value={quantity}
                    onChange={(event) => {
                      setQuantity(event.target.value)
                      if (step2Errors.quantity) {
                        setStep2Errors((prev) => ({ ...prev, quantity: undefined }))
                      }
                    }}
                    aria-invalid={Boolean(step2Errors.quantity)}
                    className="h-11 text-base"
                  />
                  {step2Errors.quantity && <FieldError>{step2Errors.quantity}</FieldError>}
                </Field>

                <Field>
                  <FieldLabel htmlFor="book-notes">
                    {STRINGS.pages.farmer.bookNotesLabel}
                  </FieldLabel>
                  <textarea
                    id="book-notes"
                    rows={3}
                    placeholder={STRINGS.pages.farmer.bookNotesPlaceholder}
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-base shadow-xs placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  />
                </Field>
              </FieldGroup>
            )}

            {/* Live estimated cost */}
            <div className="rounded-md border border-primary/25 bg-accent/60 p-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-accent-foreground">
                  {STRINGS.pages.farmer.bookEstimateLabel}
                </span>
                <span className="text-2xl font-semibold tabular-nums text-foreground">
                  {formatInr(estimatedCost)}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {STRINGS.pages.farmer.bookEstimateFormulaPrefix}:{' '}
                {formatRateWithUnit(selectedMachineType.rate, selectedMachineType.billing_unit)} ×{' '}
                {quantity.trim() || '0'} {formatUnitPlural(selectedMachineType.billing_unit)}
              </p>
              {hasDeposit && (
                <p className="mt-1 text-xs text-foreground">
                  {STRINGS.pages.farmer.bookDepositExtra}: {formatInr(selectedMachineType.deposit)}
                </p>
              )}
              <p className="mt-1 text-xs text-muted-foreground">
                {STRINGS.pages.farmer.bookEstimateNoGst}
              </p>
            </div>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(1)}
                className="h-11 gap-2"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>{STRINGS.pages.farmer.bookBackAction}</span>
              </Button>
              <Button
                type="button"
                onClick={goFromStep2}
                disabled={visibleFields.length === 0}
                className="h-11 gap-2 px-6"
              >
                <span>{STRINGS.pages.farmer.bookNextAction}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : selectedMachineType && selectedField ? (
        <Card>
          <CardHeader className="pb-4">
            <CardTitle className="text-lg">{STRINGS.pages.farmer.bookReviewTitle}</CardTitle>
            <CardDescription>{STRINGS.pages.farmer.bookEstimateNoGst}</CardDescription>
          </CardHeader>

          <CardContent className="space-y-5">
            {Boolean(submitError) && <ErrorMessage error={submitError} />}

            <dl className="divide-y divide-border text-sm">
              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted-foreground">
                  {STRINGS.pages.farmer.bookReviewEquipment}
                </dt>
                <dd className="font-medium text-foreground">{selectedMachineType.name}</dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted-foreground">
                  {STRINGS.pages.farmer.bookReviewRate}
                </dt>
                <dd className="font-medium tabular-nums text-foreground">
                  {formatRateWithUnit(selectedMachineType.rate, selectedMachineType.billing_unit)}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted-foreground">
                  {STRINGS.pages.farmer.bookReviewField}
                </dt>
                <dd className="text-right font-medium text-foreground">
                  {selectedField.name}
                  {villageNames.get(selectedField.village_id)
                    ? ` · ${villageNames.get(selectedField.village_id)}`
                    : ''}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted-foreground">
                  {STRINGS.pages.farmer.bookReviewStart}
                </dt>
                <dd className="font-medium text-foreground">
                  {formatDateTime(istDateTimeInputToUtcIso(requestedStart))}
                </dd>
              </div>

              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="text-muted-foreground">
                  {STRINGS.pages.farmer.bookReviewQuantity}
                </dt>
                <dd className="font-medium tabular-nums text-foreground">
                  {Number(quantity).toFixed(2)}{' '}
                  {formatUnitPlural(selectedMachineType.billing_unit)}
                </dd>
              </div>

              {hasDeposit && (
                <div className="flex items-center justify-between gap-4 py-3">
                  <dt className="text-muted-foreground">
                    {STRINGS.pages.farmer.bookDepositExtra}
                  </dt>
                  <dd className="font-medium tabular-nums text-foreground">
                    {formatInr(selectedMachineType.deposit)}
                  </dd>
                </div>
              )}

              {notes.trim() && (
                <div className="flex flex-col gap-1 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <dt className="text-muted-foreground">
                    {STRINGS.pages.farmer.bookReviewNotes}
                  </dt>
                  <dd className="font-medium text-foreground sm:text-right">{notes.trim()}</dd>
                </div>
              )}

              <div className="flex items-center justify-between gap-4 py-3">
                <dt className="font-medium text-foreground">
                  {STRINGS.pages.farmer.bookReviewEstimatedCost}
                </dt>
                <dd className="text-xl font-semibold tabular-nums text-primary">
                  {formatInr(estimatedCost)}
                </dd>
              </div>
            </dl>

            <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep(2)}
                disabled={submitting}
                className="h-11 gap-2"
              >
                <ArrowLeft className="size-4" aria-hidden="true" />
                <span>{STRINGS.pages.farmer.bookBackAction}</span>
              </Button>
              <Button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={submitting}
                className="h-11 gap-2 px-6"
              >
                {submitting ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>{STRINGS.pages.farmer.bookSubmittingAction}</span>
                  </>
                ) : (
                  <span>{STRINGS.pages.farmer.bookSubmitAction}</span>
                )}
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </section>
  )
}
