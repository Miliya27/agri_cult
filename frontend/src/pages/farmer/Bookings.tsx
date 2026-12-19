import { CalendarPlus, ChevronRight, ClipboardList } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { listVillages } from '@/api/auth'
import { cancelBooking, listBookings } from '@/api/bookings'
import { listFields } from '@/api/fields'
import { confirmJob, listJobs } from '@/api/jobs'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { BookingDetailDrawer } from '@/components/farmer/BookingDetailDrawer'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { formatDateTime, formatInr } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import { cn } from '@/lib/utils'
import type { Booking, BookingStatus, Field, Job, Village } from '@/types/api'

type StatusFilter = 'all' | BookingStatus

const FILTER_OPTIONS: Array<{ value: StatusFilter; label: string }> = [
  { value: 'all', label: STRINGS.pages.farmer.bookingsFilterAll },
  { value: 'requested', label: STRINGS.statuses.requested },
  { value: 'allocated', label: STRINGS.statuses.allocated },
  { value: 'in_progress', label: STRINGS.statuses.in_progress },
  { value: 'completed', label: STRINGS.statuses.completed },
  { value: 'billed', label: STRINGS.statuses.billed },
  { value: 'closed', label: STRINGS.statuses.closed },
  { value: 'cancelled', label: STRINGS.statuses.cancelled },
  { value: 'rejected', label: STRINGS.statuses.rejected },
]

export function FarmerBookings() {
  const { user } = useAuth()
  const farmerId = user?.farmer_id ?? undefined

  const [bookings, setBookings] = useState<Booking[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [fields, setFields] = useState<Field[]>([])
  const [villages, setVillages] = useState<Village[]>([])
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const refetchBookings = useCallback(async () => {
    const [bookingsRes, jobsRes, fieldsRes, villagesRes] = await Promise.all([
      listBookings({ limit: 100 }),
      listJobs({ limit: 100 }),
      listFields({ limit: 100 }),
      listVillages(),
    ])
    setBookings(bookingsRes.items)
    setJobs(jobsRes.items)
    setFields(fieldsRes.items)
    setVillages(villagesRes.items)
  }, [])

  const loadBookings = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      await refetchBookings()
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [refetchBookings])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      listBookings({ limit: 100 }),
      listJobs({ limit: 100 }),
      listFields({ limit: 100 }),
      listVillages(),
    ])
      .then(([bookingsRes, jobsRes, fieldsRes, villagesRes]) => {
        if (!cancelled) {
          setBookings(bookingsRes.items)
          setJobs(jobsRes.items)
          setFields(fieldsRes.items)
          setVillages(villagesRes.items)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err)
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
  }, [])

  const fieldNames = useMemo(
    () => new Map(fields.map((field) => [field.id, field.name])),
    [fields],
  )

  const villageNames = useMemo(
    () => new Map(villages.map((village) => [village.id, village.name])),
    [villages],
  )

  const getFieldLabel = useCallback(
    (booking: Booking): string => {
      const fieldName = booking.field_name ?? fieldNames.get(booking.field_id)
      const villageName =
        booking.village_name ??
        (booking.village_id !== undefined ? villageNames.get(booking.village_id) : undefined)
      return [fieldName, villageName].filter(Boolean).join(' · ') || `Field #${booking.field_id}`
    },
    [fieldNames, villageNames],
  )

  const scopedBookings = useMemo(() => {
    if (farmerId === undefined) return bookings
    return bookings.filter((booking) => booking.farmer_id === farmerId)
  }, [bookings, farmerId])

  const filteredBookings = useMemo(() => {
    if (statusFilter === 'all') return scopedBookings
    return scopedBookings.filter((booking) => booking.status === statusFilter)
  }, [scopedBookings, statusFilter])

  const selectedBooking = useMemo(
    () => scopedBookings.find((item) => item.id === selectedId) ?? null,
    [scopedBookings, selectedId],
  )

  const handleCancelBooking = async (bookingId: number) => {
    await cancelBooking(bookingId)
    await refetchBookings()
    toast.success(STRINGS.pages.farmer.bookingCancelSuccessToast)
  }

  const handleConfirmJob = async (jobId: number) => {
    await confirmJob(jobId)
    await refetchBookings()
    toast.success(STRINGS.pages.farmer.duesConfirmSuccessToast)
  }

  const selectedJob = useMemo(
    () =>
      selectedBooking
        ? (jobs.find((job) => job.booking_id === selectedBooking.id) ?? null)
        : null,
    [jobs, selectedBooking],
  )

  return (
    <section className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {STRINGS.pages.farmer.bookingsTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.farmer.bookingsSubtitle}
          </p>
        </div>

        <Button asChild className="h-11 gap-2 sm:w-auto">
          <Link to="/farmer/book">
            <CalendarPlus className="size-4" aria-hidden="true" />
            <span>{STRINGS.pages.farmer.bookMachineAction}</span>
          </Link>
        </Button>
      </div>

      {/* Status filter pills */}
      <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {FILTER_OPTIONS.map((option) => {
          const active = statusFilter === option.value
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => setStatusFilter(option.value)}
              aria-pressed={active}
              className={cn(
                'h-9 shrink-0 rounded-full border px-3.5 text-sm font-medium whitespace-nowrap transition-colors',
                active
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground',
              )}
            >
              {option.label}
            </button>
          )
        })}
      </div>

      {loading ? (
        <LoadingSpinner className="py-16" />
      ) : error ? (
        <ErrorMessage error={error} onRetry={() => void loadBookings()} />
      ) : filteredBookings.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={
            statusFilter === 'all'
              ? STRINGS.pages.farmer.bookingsEmptyTitle
              : STRINGS.pages.farmer.bookingsFilteredEmptyTitle
          }
          description={
            statusFilter === 'all'
              ? STRINGS.pages.farmer.bookingsEmptyDescription
              : STRINGS.pages.farmer.bookingsFilteredEmptyDescription
          }
          action={
            statusFilter === 'all' ? (
              <Button asChild className="h-10 gap-1.5">
                <Link to="/farmer/book">
                  <CalendarPlus className="size-4" aria-hidden="true" />
                  <span>{STRINGS.pages.farmer.bookMachineAction}</span>
                </Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="space-y-3">
          {filteredBookings.map((booking) => (
            <li key={booking.id}>
              <button
                type="button"
                onClick={() => setSelectedId(booking.id)}
                className="flex w-full items-center justify-between gap-4 rounded-lg border border-border bg-card p-4 text-left transition-colors hover:bg-muted/40"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {booking.machine_type}
                    </span>
                    <StatusBadge status={booking.status} />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {STRINGS.pages.farmer.bookingIdPrefix}
                    {booking.id}
                    {' · '}
                    {getFieldLabel(booking)}
                  </p>
                  <p className="text-sm text-foreground">
                    {formatDateTime(booking.requested_start)}
                  </p>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <span className="text-sm font-semibold tabular-nums text-foreground">
                    {formatInr(booking.estimated_cost)}
                  </span>
                  <ChevronRight className="size-4 text-muted-foreground" aria-hidden="true" />
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}

      <BookingDetailDrawer
        booking={selectedBooking}
        fieldLabel={selectedBooking ? getFieldLabel(selectedBooking) : undefined}
        completedJob={selectedJob}
        onClose={() => setSelectedId(null)}
        onCancelBooking={handleCancelBooking}
        onConfirmJob={handleConfirmJob}
      />
    </section>
  )
}
