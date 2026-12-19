import { CalendarDays, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { getSchedule, releaseAllocation } from '@/api/allocation'
import { listVillages } from '@/api/auth'
import { listMachines, listMachineTypes } from '@/api/machines'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { formatDateTime, getIstTodayDateKey } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import { cn } from '@/lib/utils'
import type { Machine, MachineType, ScheduleItem, Village } from '@/types/api'

type ViewMode = 'day' | 'week'

const DAY_START_HOUR = 6
const DAY_END_HOUR = 22
const DAY_HOURS = Array.from(
  { length: DAY_END_HOUR - DAY_START_HOUR },
  (_, index) => DAY_START_HOUR + index,
)

const HATCHED_STYLE = {
  backgroundImage:
    'repeating-linear-gradient(45deg, transparent, transparent 6px, rgba(120, 120, 120, 0.16) 6px, rgba(120, 120, 120, 0.16) 12px)',
} as const

function addDays(dateStr: string, delta: number): string {
  const date = new Date(`${dateStr}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + delta)
  return date.toISOString().slice(0, 10)
}

function getWindowRange(dateStr: string, mode: ViewMode): {
  startMs: number
  endMs: number
  fromIso: string
  toIso: string
  weekDays: string[]
} {
  if (mode === 'day') {
    const startHour = String(DAY_START_HOUR).padStart(2, '0')
    const endHour = String(DAY_END_HOUR).padStart(2, '0')
    return {
      startMs: Date.parse(`${dateStr}T${startHour}:00:00+05:30`),
      endMs: Date.parse(`${dateStr}T${endHour}:00:00+05:30`),
      fromIso: new Date(`${dateStr}T00:00:00+05:30`).toISOString(),
      toIso: new Date(`${dateStr}T23:59:59+05:30`).toISOString(),
      weekDays: [dateStr],
    }
  }

  const weekDays = Array.from({ length: 7 }, (_, index) => addDays(dateStr, index))
  return {
    startMs: Date.parse(`${weekDays[0]}T00:00:00+05:30`),
    endMs: Date.parse(`${weekDays[6]}T23:59:59+05:30`),
    fromIso: new Date(`${weekDays[0]}T00:00:00+05:30`).toISOString(),
    toIso: new Date(`${weekDays[6]}T23:59:59+05:30`).toISOString(),
    weekDays,
  }
}

function getBarColorClass(item: ScheduleItem): string {
  if (item.status === 'released' || item.booking_status === 'cancelled') {
    return 'border-border bg-secondary text-secondary-foreground'
  }
  if (item.booking_status === 'in_progress') {
    return 'border-amber-400 bg-amber-100 text-amber-950 dark:border-amber-600 dark:bg-amber-950 dark:text-amber-100'
  }
  if (
    item.booking_status === 'completed' ||
    item.booking_status === 'billed' ||
    item.booking_status === 'closed'
  ) {
    return 'border-primary bg-primary text-primary-foreground'
  }
  return 'border-primary/40 bg-accent text-accent-foreground'
}

export function AdminSchedule() {
  const [viewMode, setViewMode] = useState<ViewMode>('day')
  const [selectedDate, setSelectedDate] = useState(getIstTodayDateKey)

  const [machines, setMachines] = useState<Machine[]>([])
  const [machineTypes, setMachineTypes] = useState<MachineType[]>([])
  const [villages, setVillages] = useState<Village[]>([])
  const [items, setItems] = useState<ScheduleItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [activeSlot, setActiveSlot] = useState<ScheduleItem | null>(null)
  const [releasing, setReleasing] = useState(false)
  const [releaseError, setReleaseError] = useState<unknown>(null)

  const windowRange = useMemo(
    () => getWindowRange(selectedDate, viewMode),
    [selectedDate, viewMode],
  )

  const loadSchedule = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [machinesRes, typesRes, villagesRes, scheduleRes] = await Promise.all([
        listMachines({ limit: 100 }),
        listMachineTypes(),
        listVillages(),
        getSchedule({ from: windowRange.fromIso, to: windowRange.toIso }),
      ])
      setMachines(machinesRes.items)
      setMachineTypes(typesRes.items)
      setVillages(villagesRes.items)
      setItems(scheduleRes.items)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [windowRange.fromIso, windowRange.toIso])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      listMachines({ limit: 100 }),
      listMachineTypes(),
      listVillages(),
      getSchedule({ from: windowRange.fromIso, to: windowRange.toIso }),
    ])
      .then(([machinesRes, typesRes, villagesRes, scheduleRes]) => {
        if (!cancelled) {
          setMachines(machinesRes.items)
          setMachineTypes(typesRes.items)
          setVillages(villagesRes.items)
          setItems(scheduleRes.items)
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
  }, [windowRange.fromIso, windowRange.toIso])

  const typeNames = useMemo(
    () => new Map(machineTypes.map((type) => [type.id, type.name])),
    [machineTypes],
  )

  const villageNames = useMemo(
    () => new Map(villages.map((village) => [village.id, village.name])),
    [villages],
  )

  const handleReleaseSlot = async () => {
    if (!activeSlot) return
    setReleasing(true)
    setReleaseError(null)
    try {
      await releaseAllocation(activeSlot.allocation_id)
      toast.success(STRINGS.pages.admin.scheduleReleasedToast)
      setActiveSlot(null)
      await loadSchedule()
    } catch (err) {
      setReleaseError(err)
    } finally {
      setReleasing(false)
    }
  }

  const totalSpanMs = Math.max(1, windowRange.endMs - windowRange.startMs)
  const columnCount = viewMode === 'day' ? DAY_HOURS.length : 7

  const shiftDate = (direction: -1 | 1) => {
    setSelectedDate((prev) => addDays(prev, direction * (viewMode === 'day' ? 1 : 7)))
  }

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {STRINGS.pages.admin.scheduleTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.admin.scheduleSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-md border border-border bg-card p-0.5">
            <Button
              type="button"
              variant={viewMode === 'day' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('day')}
              className="h-8"
            >
              {STRINGS.pages.admin.scheduleViewDay}
            </Button>
            <Button
              type="button"
              variant={viewMode === 'week' ? 'default' : 'ghost'}
              size="sm"
              onClick={() => setViewMode('week')}
              className="h-8"
            >
              {STRINGS.pages.admin.scheduleViewWeek}
            </Button>
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => shiftDate(-1)}
              aria-label={STRINGS.pages.admin.previousPage}
              className="size-9"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
            </Button>
            <Input
              type="date"
              value={selectedDate}
              onChange={(event) => setSelectedDate(event.target.value)}
              className="h-9 w-36 text-sm"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => shiftDate(1)}
              aria-label={STRINGS.pages.admin.nextPage}
              className="size-9"
            >
              <ChevronRight className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedDate(getIstTodayDateKey())}
              className="h-9"
            >
              {STRINGS.pages.admin.scheduleToday}
            </Button>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-xs border border-primary/40 bg-accent" />
          {STRINGS.statuses.allocated}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-xs border border-amber-400 bg-amber-100" />
          {STRINGS.statuses.in_progress}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-xs border border-primary bg-primary" />
          {STRINGS.statuses.completed} / {STRINGS.statuses.closed}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            className="size-3 rounded-xs border border-border bg-muted"
            style={HATCHED_STYLE}
          />
          {STRINGS.pages.admin.scheduleMaintenanceLabel} / {STRINGS.pages.admin.scheduleBrokenLabel}
        </span>
      </div>

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <LoadingSpinner className="py-12" />
          ) : error ? (
            <ErrorMessage error={error} onRetry={() => void loadSchedule()} />
          ) : machines.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title={STRINGS.pages.admin.scheduleEmptyMachines}
              className="py-10"
            />
          ) : (
            <div className="overflow-x-auto">
              <div className={cn(viewMode === 'day' ? 'min-w-[920px]' : 'min-w-[820px]')}>
                {/* Time header row */}
                <div
                  className="grid border-b border-border pb-2 text-xs font-medium text-muted-foreground"
                  style={{ gridTemplateColumns: `200px minmax(0, 1fr)` }}
                >
                  <div className="pr-3">{STRINGS.pages.admin.scheduleMachineHeader}</div>
                  <div
                    className="grid"
                    style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))` }}
                  >
                    {viewMode === 'day'
                      ? DAY_HOURS.map((hour) => (
                          <div key={hour} className="border-l border-border/60 pl-1 tabular-nums">
                            {String(hour).padStart(2, '0')}:00
                          </div>
                        ))
                      : windowRange.weekDays.map((day) => {
                          const d = new Date(`${day}T00:00:00+05:30`)
                          return (
                            <div key={day} className="border-l border-border/60 pl-1.5">
                              {d.toLocaleDateString('en-IN', {
                                timeZone: 'Asia/Kolkata',
                                weekday: 'short',
                                day: 'numeric',
                                month: 'short',
                              })}
                            </div>
                          )
                        })}
                  </div>
                </div>

                {/* One row per machine */}
                <div className="divide-y divide-border">
                  {machines.map((machine) => {
                    const machineItems = items.filter((item) => item.machine_id === machine.id)
                    const isOutOfService =
                      machine.status === 'maintenance' || machine.status === 'broken'

                    return (
                      <div
                        key={machine.id}
                        className="grid min-h-14 items-center"
                        style={{ gridTemplateColumns: `200px minmax(0, 1fr)` }}
                      >
                        <div className="py-2 pr-3">
                          <p className="truncate text-sm font-medium text-foreground">
                            {machine.name}
                          </p>
                          <p className="truncate text-xs text-muted-foreground">
                            {[
                              machine.home_village_name ??
                                villageNames.get(machine.home_village_id),
                              machine.machine_type_name ??
                                typeNames.get(machine.machine_type_id),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>

                        <div
                          className="relative grid h-12"
                          style={{
                            gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`,
                          }}
                        >
                          {/* Background gridlines */}
                          {Array.from({ length: columnCount }).map((_, idx) => (
                            <div key={idx} className="border-l border-border/50" />
                          ))}

                          {/* Hatched maintenance / breakdown block */}
                          {isOutOfService && (
                            <div
                              style={HATCHED_STYLE}
                              className="absolute inset-y-1 inset-x-0.5 flex items-center rounded border border-border bg-muted/60 px-2 text-xs font-medium text-muted-foreground"
                            >
                              {machine.status === 'broken'
                                ? STRINGS.pages.admin.scheduleBrokenLabel
                                : STRINGS.pages.admin.scheduleMaintenanceLabel}
                            </div>
                          )}

                          {/* Allocation bars */}
                          {!isOutOfService &&
                            machineItems.map((slot) => {
                              const startMs = Math.max(
                                windowRange.startMs,
                                Date.parse(slot.slot_start),
                              )
                              const endMs = Math.min(
                                windowRange.endMs,
                                Date.parse(slot.slot_end),
                              )
                              if (endMs <= startMs) return null
                              const leftPct =
                                ((startMs - windowRange.startMs) / totalSpanMs) * 100
                              const widthPct = Math.max(
                                3,
                                ((endMs - startMs) / totalSpanMs) * 100,
                              )

                              return (
                                <button
                                  key={slot.allocation_id}
                                  type="button"
                                  onClick={() => {
                                    setReleaseError(null)
                                    setActiveSlot(slot)
                                  }}
                                  style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                  className={cn(
                                    'absolute inset-y-1.5 flex items-center overflow-hidden rounded border px-2 text-left text-xs font-medium transition-opacity hover:opacity-90',
                                    getBarColorClass(slot),
                                  )}
                                >
                                  <span className="truncate">
                                    #{slot.booking_id}
                                    {slot.village_name ? ` · ${slot.village_name}` : ''}
                                  </span>
                                </button>
                              )
                            })}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(activeSlot)}
        onOpenChange={(open) => {
          if (!open && !releasing) {
            setActiveSlot(null)
            setReleaseError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>
              {STRINGS.pages.admin.scheduleDetailTitle}{' '}
              {activeSlot ? `#${activeSlot.booking_id}` : ''}
            </DialogTitle>
            <DialogDescription>{activeSlot?.machine_name}</DialogDescription>
          </DialogHeader>
          {activeSlot && (
            <div className="space-y-4">
              {Boolean(releaseError) && <ErrorMessage error={releaseError} />}
              <dl className="divide-y divide-border text-sm">
                {activeSlot.farmer_name && (
                  <div className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-muted-foreground">
                      {STRINGS.pages.admin.pendingColFarmer}
                    </dt>
                    <dd className="font-medium text-foreground">{activeSlot.farmer_name}</dd>
                  </div>
                )}
                <div className="flex items-center justify-between gap-3 py-2">
                  <dt className="text-muted-foreground">
                    {STRINGS.pages.admin.allocationOperatorLabel}
                  </dt>
                  <dd className="font-medium text-foreground">
                    {activeSlot.operator_name ?? STRINGS.pages.farmer.bookingNoOperator}
                  </dd>
                </div>
                {activeSlot.village_name && (
                  <div className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-muted-foreground">
                      {STRINGS.auth.villageLabel}
                    </dt>
                    <dd className="font-medium text-foreground">{activeSlot.village_name}</dd>
                  </div>
                )}
                <div className="flex flex-col gap-0.5 py-2">
                  <dt className="text-muted-foreground">
                    {STRINGS.pages.admin.allocationSlotLabel}
                  </dt>
                  <dd className="font-medium text-foreground">
                    {formatDateTime(activeSlot.slot_start)} –{' '}
                    {formatDateTime(activeSlot.slot_end)}
                  </dd>
                </div>
                {activeSlot.travel_buffer_minutes !== undefined && (
                  <div className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-muted-foreground">
                      {STRINGS.pages.admin.scheduleBufferPrefix}
                    </dt>
                    <dd className="font-medium tabular-nums text-foreground">
                      {activeSlot.travel_buffer_minutes}{' '}
                      {STRINGS.pages.admin.allocationMinutesSuffix}
                    </dd>
                  </div>
                )}
                {activeSlot.booking_status && (
                  <div className="flex items-center justify-between gap-3 py-2">
                    <dt className="text-muted-foreground">
                      {STRINGS.pages.admin.pendingColStatus}
                    </dt>
                    <dd>
                      <StatusBadge status={activeSlot.booking_status} />
                    </dd>
                  </div>
                )}
              </dl>

              {activeSlot.booking_status === 'allocated' &&
                activeSlot.status !== 'released' && (
                  <DialogFooter>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={releasing}
                      onClick={() => void handleReleaseSlot()}
                      className="w-full gap-1.5 border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
                    >
                      {releasing && (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      )}
                      <span>
                        {releasing
                          ? STRINGS.pages.admin.scheduleReleasingAction
                          : STRINGS.pages.admin.scheduleReleaseAction}
                      </span>
                    </Button>
                  </DialogFooter>
                )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
