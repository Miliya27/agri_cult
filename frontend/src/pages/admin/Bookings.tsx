import { ClipboardList, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { listVillages } from '@/api/auth'
import { listBookings, rejectBooking } from '@/api/bookings'
import { listFarmers } from '@/api/farmers'
import { listFields } from '@/api/fields'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { TablePagination } from '@/components/admin/TablePagination'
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
import { Field, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDateTime, formatInr, getIstDateKey } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type { Booking, BookingStatus, Farmer, Field as FieldRecord, Village } from '@/types/api'

const PAGE_SIZE = 10
const BOOKING_STATUSES: BookingStatus[] = [
  'requested',
  'allocated',
  'in_progress',
  'completed',
  'billed',
  'closed',
  'cancelled',
  'rejected',
]

function RejectBookingBody({
  booking,
  onRejected,
  onClose,
}: {
  booking: Booking
  onRejected: () => Promise<void>
  onClose: () => void
}) {
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<unknown>(null)
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const trimmed = reason.trim()
    if (!trimmed) {
      setReasonError(STRINGS.pages.admin.rejectReasonError)
      return
    }
    setReasonError(null)
    setSubmitError(null)
    setSubmitting(true)
    try {
      await rejectBooking(booking.id, { reason: trimmed })
      await onRejected()
      toast.success(STRINGS.pages.admin.rejectSuccessToast)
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

      <Field data-invalid={Boolean(reasonError)}>
        <FieldLabel htmlFor="reject-reason">
          {STRINGS.pages.admin.rejectReasonLabel}
        </FieldLabel>
        <textarea
          id="reject-reason"
          rows={3}
          placeholder={STRINGS.pages.admin.rejectReasonPlaceholder}
          value={reason}
          onChange={(event) => {
            setReason(event.target.value)
            if (reasonError) setReasonError(null)
          }}
          aria-invalid={Boolean(reasonError)}
          disabled={submitting}
          className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        />
        {reasonError && <FieldError>{reasonError}</FieldError>}
      </Field>

      <DialogFooter className="gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
          {STRINGS.common.cancel}
        </Button>
        <Button type="submit" variant="destructive" disabled={submitting} className="gap-1.5">
          {submitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          <span>
            {submitting
              ? STRINGS.pages.admin.rejectingAction
              : STRINGS.pages.admin.rejectConfirmAction}
          </span>
        </Button>
      </DialogFooter>
    </form>
  )
}

export function AdminBookings() {
  const [bookings, setBookings] = useState<Booking[]>([])
  const [farmers, setFarmers] = useState<Farmer[]>([])
  const [fields, setFields] = useState<FieldRecord[]>([])
  const [villages, setVillages] = useState<Village[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all')
  const [villageFilter, setVillageFilter] = useState('all')
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')
  const [page, setPage] = useState(1)

  const [rejectTarget, setRejectTarget] = useState<Booking | null>(null)

  const refetchBookings = useCallback(async () => {
    const response = await listBookings({ limit: 100 })
    setBookings(response.items)
  }, [])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [bookingsRes, farmersRes, fieldsRes, villagesRes] = await Promise.all([
        listBookings({ limit: 100 }),
        listFarmers({ limit: 100 }),
        listFields({ limit: 100 }),
        listVillages(),
      ])
      setBookings(bookingsRes.items)
      setFarmers(farmersRes.items)
      setFields(fieldsRes.items)
      setVillages(villagesRes.items)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      listBookings({ limit: 100 }),
      listFarmers({ limit: 100 }),
      listFields({ limit: 100 }),
      listVillages(),
    ])
      .then(([bookingsRes, farmersRes, fieldsRes, villagesRes]) => {
        if (!cancelled) {
          setBookings(bookingsRes.items)
          setFarmers(farmersRes.items)
          setFields(fieldsRes.items)
          setVillages(villagesRes.items)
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

  const farmerNames = useMemo(
    () => new Map(farmers.map((farmer) => [farmer.id, farmer.name])),
    [farmers],
  )

  const fieldNames = useMemo(
    () => new Map(fields.map((field) => [field.id, field.name])),
    [fields],
  )

  const villageNames = useMemo(
    () => new Map(villages.map((village) => [village.id, village.name])),
    [villages],
  )

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase()
    return bookings.filter((booking) => {
      if (statusFilter !== 'all' && booking.status !== statusFilter) return false
      if (villageFilter !== 'all' && String(booking.village_id ?? '') !== villageFilter) {
        return false
      }
      const dayKey = getIstDateKey(booking.requested_start)
      if (fromDate && dayKey < fromDate) return false
      if (toDate && dayKey > toDate) return false
      if (query) {
        const farmerName = booking.farmer_name ?? farmerNames.get(booking.farmer_id) ?? ''
        const fieldName = booking.field_name ?? fieldNames.get(booking.field_id) ?? ''
        const villageName =
          booking.village_name ??
          (booking.village_id !== undefined ? villageNames.get(booking.village_id) : undefined) ??
          ''
        const matchesId = String(booking.id).includes(query)
        const matchesFarmer = farmerName.toLowerCase().includes(query)
        const matchesField = fieldName.toLowerCase().includes(query)
        const matchesVillage = villageName.toLowerCase().includes(query)
        const matchesType = booking.machine_type.toLowerCase().includes(query)
        if (!matchesId && !matchesFarmer && !matchesField && !matchesVillage && !matchesType) {
          return false
        }
      }
      return true
    })
  }, [
    bookings,
    farmerNames,
    fieldNames,
    villageNames,
    search,
    statusFilter,
    villageFilter,
    fromDate,
    toDate,
  ])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  )

  const hasFilters =
    Boolean(search.trim()) ||
    statusFilter !== 'all' ||
    villageFilter !== 'all' ||
    Boolean(fromDate) ||
    Boolean(toDate)

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {STRINGS.pages.admin.bookingsTitle}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {STRINGS.pages.admin.bookingsSubtitle}
        </p>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-end gap-2">
        <Input
          type="search"
          placeholder={STRINGS.pages.admin.searchPlaceholderBookings}
          value={search}
          onChange={(event) => {
            setSearch(event.target.value)
            setPage(1)
          }}
          className="h-9 w-full sm:w-56"
        />

        <Select
          value={statusFilter}
          onValueChange={(value) => {
            setStatusFilter(value as 'all' | BookingStatus)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 w-40">
            <SelectValue placeholder={STRINGS.pages.admin.allStatuses} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{STRINGS.pages.admin.allStatuses}</SelectItem>
            {BOOKING_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>
                {STRINGS.statuses[status]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select
          value={villageFilter}
          onValueChange={(value) => {
            setVillageFilter(value)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 w-40">
            <SelectValue placeholder={STRINGS.pages.admin.allVillages} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{STRINGS.pages.admin.allVillages}</SelectItem>
            {villages.map((village) => (
              <SelectItem key={village.id} value={String(village.id)}>
                {village.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <div className="space-y-1">
          <label
            htmlFor="bookings-from"
            className="block text-[11px] font-medium text-muted-foreground"
          >
            {STRINGS.pages.admin.filterFromLabel}
          </label>
          <Input
            id="bookings-from"
            type="date"
            value={fromDate}
            max={toDate || undefined}
            onChange={(event) => {
              setFromDate(event.target.value)
              setPage(1)
            }}
            className="h-9 w-36 text-sm"
          />
        </div>

        <div className="space-y-1">
          <label
            htmlFor="bookings-to"
            className="block text-[11px] font-medium text-muted-foreground"
          >
            {STRINGS.pages.admin.filterToLabel}
          </label>
          <Input
            id="bookings-to"
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(event) => {
              setToDate(event.target.value)
              setPage(1)
            }}
            className="h-9 w-36 text-sm"
          />
        </div>

        {hasFilters && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              setSearch('')
              setStatusFilter('all')
              setVillageFilter('all')
              setFromDate('')
              setToDate('')
              setPage(1)
            }}
            className="h-9"
          >
            {STRINGS.pages.admin.clearFilters}
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <LoadingSpinner className="py-12" />
          ) : error ? (
            <ErrorMessage error={error} onRetry={() => void loadData()} />
          ) : paginated.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={STRINGS.pages.admin.bookingsEmptyTitle}
              description={STRINGS.pages.admin.bookingsEmptyDescription}
              className="py-10"
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{STRINGS.pages.admin.pendingColId}</TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColFarmer}</TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColMachineType}</TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColLocation}</TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColStart}</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.pendingColEstimate}
                    </TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColStatus}</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.pendingColAction}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginated.map((booking) => {
                    const farmerName =
                      booking.farmer_name ?? farmerNames.get(booking.farmer_id)
                    const fieldName =
                      booking.field_name ?? fieldNames.get(booking.field_id)
                    const villageName =
                      booking.village_name ??
                      (booking.village_id ? villageNames.get(booking.village_id) : undefined)
                    const canAllocate = booking.status === 'requested'
                    // Backend ALLOWED_TRANSITIONS only permits rejecting from 'requested'.
                    const canReject = booking.status === 'requested'

                    return (
                      <TableRow key={booking.id}>
                        <TableCell className="tabular-nums text-muted-foreground">
                          #{booking.id}
                        </TableCell>
                        <TableCell className="font-medium">
                          {farmerName ?? `Farmer #${booking.farmer_id}`}
                        </TableCell>
                        <TableCell>{booking.machine_type}</TableCell>
                        <TableCell className="text-muted-foreground">
                          {[fieldName, villageName].filter(Boolean).join(' · ') ||
                            `Field #${booking.field_id}`}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {formatDateTime(booking.requested_start)}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums">
                          {formatInr(booking.estimated_cost)}
                        </TableCell>
                        <TableCell>
                          <StatusBadge status={booking.status} />
                        </TableCell>
                        <TableCell className="text-right">
                          {canAllocate || canReject ? (
                            <div className="inline-flex items-center gap-1.5">
                              {canAllocate && (
                                <Button asChild variant="outline" size="sm" className="h-8">
                                  <Link to={`/admin/allocation?booking=${booking.id}`}>
                                    {STRINGS.pages.admin.allocateAction}
                                  </Link>
                                </Button>
                              )}
                              {canReject && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setRejectTarget(booking)}
                                  className="h-8 text-destructive hover:bg-destructive/10 hover:text-destructive"
                                >
                                  {STRINGS.pages.admin.rejectAction}
                                </Button>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs text-muted-foreground">—</span>
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>

              <TablePagination
                page={safePage}
                pageSize={PAGE_SIZE}
                total={filtered.length}
                onPageChange={setPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(rejectTarget)}
        onOpenChange={(open) => {
          if (!open) setRejectTarget(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{STRINGS.pages.admin.rejectDialogTitle}</DialogTitle>
            <DialogDescription>
              {rejectTarget
                ? `#${rejectTarget.id} · ${rejectTarget.machine_type} — ${STRINGS.pages.admin.rejectDialogDescription}`
                : STRINGS.pages.admin.rejectDialogDescription}
            </DialogDescription>
          </DialogHeader>
          {rejectTarget && (
            <RejectBookingBody
              key={rejectTarget.id}
              booking={rejectTarget}
              onRejected={refetchBookings}
              onClose={() => setRejectTarget(null)}
            />
          )}
        </DialogContent>
      </Dialog>
    </section>
  )
}
