import { AlertTriangle, CheckCircle2, Loader2, Plus, Wrench } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { listBookings } from '@/api/bookings'
import { listMachines, listMachineTypes } from '@/api/machines'
import {
  createMaintenance,
  listMaintenanceRecords,
  updateMaintenance,
} from '@/api/maintenance'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { formatDateTime, formatInr } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type {
  Booking,
  Machine,
  MachineType,
  MaintenanceKind,
  MaintenanceRecord,
} from '@/types/api'

const ACTIVE_BOOKING_STATUSES = new Set(['requested', 'allocated', 'in_progress'])

function ScheduleMaintenanceBody({
  machines,
  defaultMachineId,
  onCreated,
  onClose,
}: {
  machines: Machine[]
  defaultMachineId?: number
  onCreated: () => Promise<void>
  onClose: () => void
}) {
  const [machineId, setMachineId] = useState(
    defaultMachineId ? String(defaultMachineId) : '',
  )
  const [kind, setKind] = useState<MaintenanceKind>('service')
  const [description, setDescription] = useState('')
  const [partsUsed, setPartsUsed] = useState('')
  const [cost, setCost] = useState('')
  const [descError, setDescError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!machineId) {
      setDescError('Select a machine.')
      return
    }
    if (!description.trim()) {
      setDescError(STRINGS.pages.admin.maintenanceDescError)
      return
    }
    setDescError(null)
    setSubmitError(null)
    setSubmitting(true)
    try {
      await createMaintenance({
        machine_id: Number(machineId),
        kind,
        description: description.trim(),
        parts_used: partsUsed.trim() || null,
        cost: cost.trim() ? Number(cost).toFixed(2) : null,
      })
      await onCreated()
      toast.success(STRINGS.pages.admin.maintenanceScheduledToast)
      onClose()
    } catch (err) {
      setSubmitError(err)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {Boolean(submitError) && <ErrorMessage error={submitError} />}

      <FieldGroup>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="maint-machine">
              {STRINGS.pages.admin.allocationMachineLabel}
            </FieldLabel>
            <Select value={machineId} onValueChange={setMachineId} disabled={submitting}>
              <SelectTrigger id="maint-machine" className="h-10 w-full">
                <SelectValue placeholder="Select machine" />
              </SelectTrigger>
              <SelectContent>
                {machines.map((machine) => (
                  <SelectItem key={machine.id} value={String(machine.id)}>
                    {machine.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>

          <Field>
            <FieldLabel htmlFor="maint-kind">
              {STRINGS.pages.admin.maintenanceKindLabel}
            </FieldLabel>
            <Select
              value={kind}
              onValueChange={(value) => setKind(value as MaintenanceKind)}
              disabled={submitting}
            >
              <SelectTrigger id="maint-kind" className="h-10 w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="service">
                  {STRINGS.pages.admin.maintenanceKindService}
                </SelectItem>
                <SelectItem value="breakdown">
                  {STRINGS.pages.admin.maintenanceKindBreakdown}
                </SelectItem>
              </SelectContent>
            </Select>
          </Field>
        </div>

        <Field data-invalid={Boolean(descError)}>
          <FieldLabel htmlFor="maint-desc">
            {STRINGS.pages.admin.maintenanceDescLabel}
          </FieldLabel>
          <textarea
            id="maint-desc"
            rows={3}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value)
              if (descError) setDescError(null)
            }}
            disabled={submitting}
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          />
          {descError && <FieldError>{descError}</FieldError>}
        </Field>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="maint-parts">
              {STRINGS.pages.admin.maintenancePartsLabel}
            </FieldLabel>
            <Input
              id="maint-parts"
              value={partsUsed}
              onChange={(event) => setPartsUsed(event.target.value)}
              disabled={submitting}
              className="h-10"
            />
          </Field>
          <Field>
            <FieldLabel htmlFor="maint-cost">
              {STRINGS.pages.admin.maintenanceCostLabel}
            </FieldLabel>
            <Input
              id="maint-cost"
              type="number"
              inputMode="decimal"
              step="0.01"
              min="0"
              value={cost}
              onChange={(event) => setCost(event.target.value)}
              disabled={submitting}
              className="h-10 tabular-nums"
            />
          </Field>
        </div>
      </FieldGroup>

      <DialogFooter className="gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
          {STRINGS.common.cancel}
        </Button>
        <Button type="submit" disabled={submitting} className="gap-1.5">
          {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          <span>{STRINGS.pages.admin.maintenanceScheduleAction}</span>
        </Button>
      </DialogFooter>
    </form>
  )
}

function CompleteMaintenanceBody({
  record,
  onCompleted,
  onClose,
}: {
  record: MaintenanceRecord
  onCompleted: () => Promise<void>
  onClose: () => void
}) {
  const [partsUsed, setPartsUsed] = useState(record.parts_used ?? '')
  const [cost, setCost] = useState(record.cost ?? '')
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setSubmitError(null)
    setSubmitting(true)
    try {
      await updateMaintenance(record.id, {
        status: 'done',
        parts_used: partsUsed.trim() || null,
        cost: cost.trim() ? Number(cost).toFixed(2) : null,
      })
      await onCompleted()
      toast.success(STRINGS.pages.admin.maintenanceCompletedToast)
      onClose()
    } catch (err) {
      setSubmitError(err)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-4">
      {Boolean(submitError) && <ErrorMessage error={submitError} />}

      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="complete-parts">
            {STRINGS.pages.admin.maintenancePartsLabel}
          </FieldLabel>
          <Input
            id="complete-parts"
            value={partsUsed}
            onChange={(event) => setPartsUsed(event.target.value)}
            disabled={submitting}
            className="h-10"
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="complete-cost">
            {STRINGS.pages.admin.maintenanceCostLabel}
          </FieldLabel>
          <Input
            id="complete-cost"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            value={cost}
            onChange={(event) => setCost(event.target.value)}
            disabled={submitting}
            className="h-10 tabular-nums"
          />
        </Field>
      </FieldGroup>

      <DialogFooter className="gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
          {STRINGS.common.cancel}
        </Button>
        <Button type="submit" disabled={submitting} className="gap-1.5">
          {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          <span>{STRINGS.pages.admin.maintenanceCompleteAction}</span>
        </Button>
      </DialogFooter>
    </form>
  )
}

export function AdminMaintenance() {
  const [records, setRecords] = useState<MaintenanceRecord[]>([])
  const [machines, setMachines] = useState<Machine[]>([])
  const [machineTypes, setMachineTypes] = useState<MachineType[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [tab, setTab] = useState<'open' | 'done'>('open')

  const [scheduleOpen, setScheduleOpen] = useState(false)
  const [scheduleMachineId, setScheduleMachineId] = useState<number | undefined>(undefined)
  const [completingRecord, setCompletingRecord] = useState<MaintenanceRecord | null>(null)

  const refetchAll = useCallback(async () => {
    const [recordsRes, machinesRes, bookingsRes] = await Promise.all([
      listMaintenanceRecords({ limit: 100 }),
      listMachines({ limit: 100 }),
      listBookings({ limit: 100 }),
    ])
    setRecords(recordsRes.items)
    setMachines(machinesRes.items)
    setBookings(bookingsRes.items)
  }, [])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [recordsRes, machinesRes, typesRes, bookingsRes] = await Promise.all([
        listMaintenanceRecords({ limit: 100 }),
        listMachines({ limit: 100 }),
        listMachineTypes(),
        listBookings({ limit: 100 }),
      ])
      setRecords(recordsRes.items)
      setMachines(machinesRes.items)
      setMachineTypes(typesRes.items)
      setBookings(bookingsRes.items)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      listMaintenanceRecords({ limit: 100 }),
      listMachines({ limit: 100 }),
      listMachineTypes(),
      listBookings({ limit: 100 }),
    ])
      .then(([recordsRes, machinesRes, typesRes, bookingsRes]) => {
        if (!cancelled) {
          setRecords(recordsRes.items)
          setMachines(machinesRes.items)
          setMachineTypes(typesRes.items)
          setBookings(bookingsRes.items)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const typeMap = useMemo(
    () => new Map(machineTypes.map((type) => [type.id, type])),
    [machineTypes],
  )

  const serviceDueMachines = useMemo(() => {
    return machines.filter((machine) => {
      if (typeof machine.service_due === 'boolean') {
        return machine.service_due
      }
      const interval = typeMap.get(machine.machine_type_id)?.service_interval_hours
      if (interval === null || interval === undefined || interval <= 0) return false
      return Number(machine.engine_hours) - Number(machine.last_service_hours) >= interval
    })
  }, [machines, typeMap])

  const filteredRecords = useMemo(
    () => records.filter((record) => record.status === tab),
    [records, tab],
  )

  const getAffectedBookings = (machineId: number): Booking[] =>
    bookings.filter(
      (booking) =>
        ACTIVE_BOOKING_STATUSES.has(booking.status) &&
        booking.allocation?.machine_id === machineId,
    )

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {STRINGS.pages.admin.maintenanceTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.admin.maintenanceSubtitle}
          </p>
        </div>
        <Button
          type="button"
          onClick={() => {
            setScheduleMachineId(undefined)
            setScheduleOpen(true)
          }}
          className="h-10 gap-1.5 sm:w-auto"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>{STRINGS.pages.admin.maintenanceScheduleAction}</span>
        </Button>
      </div>

      {loading ? (
        <LoadingSpinner className="py-12" />
      ) : error ? (
        <ErrorMessage error={error} onRetry={() => void loadData()} />
      ) : (
        <>
          {/* Service-due machines */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base font-semibold">
                <AlertTriangle className="size-4 text-amber-600" aria-hidden="true" />
                <span>
                  {STRINGS.pages.admin.maintenanceServiceDueHeading} ({serviceDueMachines.length})
                </span>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {serviceDueMachines.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  {STRINGS.pages.admin.maintenanceNoServiceDue}
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {serviceDueMachines.map((machine) => (
                    <li
                      key={machine.id}
                      className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-foreground">{machine.name}</span>
                          <StatusBadge status={machine.status} />
                        </div>
                        <p className="text-xs text-muted-foreground tabular-nums">
                          {machine.engine_hours} hrs (last service {machine.last_service_hours} hrs)
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setScheduleMachineId(machine.id)
                          setScheduleOpen(true)
                        }}
                        className="h-8 self-start sm:self-auto"
                      >
                        {STRINGS.pages.admin.maintenanceScheduleAction}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Maintenance & breakdown records */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-foreground">
                {STRINGS.pages.admin.maintenanceRecordsHeading}
              </h2>
              <Tabs value={tab} onValueChange={(value) => setTab(value as 'open' | 'done')}>
                <TabsList>
                  <TabsTrigger value="open">{STRINGS.pages.admin.maintenanceTabOpen}</TabsTrigger>
                  <TabsTrigger value="done">{STRINGS.pages.admin.maintenanceTabDone}</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            {filteredRecords.length === 0 ? (
              <EmptyState
                icon={Wrench}
                title={STRINGS.pages.admin.maintenanceEmptyTitle}
                description={STRINGS.pages.admin.maintenanceEmptyDescription}
              />
            ) : (
              <div className="space-y-3">
                {filteredRecords.map((record) => {
                  const affected =
                    record.kind === 'breakdown' ? getAffectedBookings(record.machine_id) : []
                  return (
                    <Card key={record.id}>
                      <CardContent className="space-y-3 pt-4">
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-foreground">
                                {record.machine_name ?? `Machine #${record.machine_id}`}
                              </span>
                              <Badge
                                variant="outline"
                                className={
                                  record.kind === 'breakdown'
                                    ? 'border-destructive/30 bg-destructive/10 text-destructive'
                                    : 'border-border bg-secondary text-secondary-foreground'
                                }
                              >
                                {record.kind === 'breakdown'
                                  ? STRINGS.pages.admin.maintenanceKindBreakdown
                                  : STRINGS.pages.admin.maintenanceKindService}
                              </Badge>
                            </div>
                            <p className="text-sm text-foreground">{record.description}</p>
                            <p className="text-xs text-muted-foreground">
                              {formatDateTime(record.started_at)}
                              {record.cost ? ` · ${formatInr(record.cost)}` : ''}
                              {record.parts_used ? ` · ${record.parts_used}` : ''}
                            </p>
                          </div>

                          {record.status === 'open' && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => setCompletingRecord(record)}
                              className="h-9 shrink-0 gap-1.5"
                            >
                              <CheckCircle2 className="size-4" aria-hidden="true" />
                              <span>{STRINGS.pages.admin.maintenanceCompleteAction}</span>
                            </Button>
                          )}
                        </div>

                        {affected.length > 0 && (
                          <div className="space-y-1.5 rounded-md border border-amber-300/80 bg-amber-50 p-3 text-sm dark:border-amber-700/70 dark:bg-amber-950/50">
                            <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                              {STRINGS.pages.admin.maintenanceAffectedBookings} ({affected.length})
                            </p>
                            <ul className="space-y-1">
                              {affected.map((booking) => (
                                <li
                                  key={booking.id}
                                  className="flex items-center justify-between gap-2"
                                >
                                  <span className="text-amber-950 dark:text-amber-100">
                                    #{booking.id} · {booking.farmer_name ?? `Farmer #${booking.farmer_id}`}
                                  </span>
                                  <Link
                                    to={`/admin/allocation?booking=${booking.id}`}
                                    className="font-medium text-primary hover:underline"
                                  >
                                    {STRINGS.pages.admin.allocateAction}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  )
                })}
              </div>
            )}
          </div>
        </>
      )}

      <Dialog open={scheduleOpen} onOpenChange={setScheduleOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{STRINGS.pages.admin.maintenanceScheduleTitle}</DialogTitle>
            <DialogDescription>{STRINGS.pages.admin.maintenanceSubtitle}</DialogDescription>
          </DialogHeader>
          <ScheduleMaintenanceBody
            key={scheduleOpen ? (scheduleMachineId ?? 'new') : 'closed'}
            machines={machines}
            defaultMachineId={scheduleMachineId}
            onCreated={refetchAll}
            onClose={() => setScheduleOpen(false)}
          />
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(completingRecord)}
        onOpenChange={(open) => {
          if (!open) setCompletingRecord(null)
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{STRINGS.pages.admin.maintenanceCompleteTitle}</DialogTitle>
            <DialogDescription>{completingRecord?.machine_name}</DialogDescription>
          </DialogHeader>
          {completingRecord && (
            <CompleteMaintenanceBody
              key={completingRecord.id}
              record={completingRecord}
              onCompleted={refetchAll}
              onClose={() => setCompletingRecord(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
