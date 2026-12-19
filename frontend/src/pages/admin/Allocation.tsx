import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Loader2,
  Play,
  Sparkles,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { confirmAllocation, suggestAllocation, suggestBatch } from '@/api/allocation'
import { listVillages } from '@/api/auth'
import { listBookings } from '@/api/bookings'
import {
  getApiErrorCode,
  getApiErrorMessage,
  getSlotConflictAlternatives,
} from '@/api/client'
import { listFarmers } from '@/api/farmers'
import { listFields } from '@/api/fields'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import {
  formatDateTime,
  formatInr,
  getIstDateKey,
  getIstTodayDateKey,
} from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import { cn } from '@/lib/utils'
import type {
  AllocationConfirmRequest,
  AllocationSuggestResponse,
  Booking,
  Farmer,
  Field as FieldRecord,
  Village,
} from '@/types/api'

type SelectedCandidate = { kind: 'primary' } | { kind: 'alternative'; index: number } | null

interface BatchRow {
  bookingId: number
  booking?: Booking
  status: 'suggested' | 'no_resource' | 'error'
  result?: AllocationSuggestResponse
  errorMessage?: string
}

function buildConfirmPayload(
  booking: Booking,
  result: AllocationSuggestResponse,
  candidate: SelectedCandidate,
): AllocationConfirmRequest | null {
  if (!candidate) return null

  if (candidate.kind === 'primary' && result.suggestion) {
    return {
      booking_id: booking.id,
      machine_id: result.suggestion.machine_id,
      operator_id: result.suggestion.operator_id,
      slot_start: result.suggestion.slot_start,
      slot_end: result.suggestion.slot_end,
    }
  }

  if (candidate.kind === 'alternative') {
    const alt = result.alternatives[candidate.index]
    if (!alt) return null
    return {
      booking_id: booking.id,
      machine_id: alt.machine_id,
      operator_id: alt.operator_id,
      slot_start: alt.slot_start ?? result.suggestion?.slot_start ?? booking.requested_start,
      slot_end: alt.slot_end ?? result.suggestion?.slot_end ?? booking.requested_start,
    }
  }

  return null
}

export function AdminAllocation() {
  const [searchParams, setSearchParams] = useSearchParams()
  const queryBookingId = Number(searchParams.get('booking'))

  const [bookings, setBookings] = useState<Booking[]>([])
  const [farmers, setFarmers] = useState<Farmer[]>([])
  const [fields, setFields] = useState<FieldRecord[]>([])
  const [villages, setVillages] = useState<Village[]>([])
  const [loadingList, setLoadingList] = useState(true)
  const [listError, setListError] = useState<unknown>(null)

  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [suggestionResult, setSuggestionResult] = useState<AllocationSuggestResponse | null>(
    null,
  )
  const [selectedCandidate, setSelectedCandidate] = useState<SelectedCandidate>(null)
  const [rejectedOpen, setRejectedOpen] = useState(false)

  const [suggestLoading, setSuggestLoading] = useState(false)
  const [suggestError, setSuggestError] = useState<unknown>(null)

  const [confirmLoading, setConfirmLoading] = useState(false)
  const [confirmError, setConfirmError] = useState<unknown>(null)
  const [conflictBanner, setConflictBanner] = useState<string | null>(null)

  // Batch state
  const [batchDate, setBatchDate] = useState(getIstTodayDateKey)
  const [batchLoading, setBatchLoading] = useState(false)
  const [batchRan, setBatchRan] = useState(false)
  const [batchError, setBatchError] = useState<unknown>(null)
  const [batchRows, setBatchRows] = useState<BatchRow[]>([])

  const applyLoadedBookings = useCallback(
    (items: Booking[]) => {
      // Keep exact server order as returned.
      setBookings(items)
      if (items.length === 0) {
        setSelectedId(null)
        return
      }
      if (Number.isInteger(queryBookingId) && items.some((item) => item.id === queryBookingId)) {
        setSelectedId(queryBookingId)
      } else {
        setSelectedId((prev) =>
          prev !== null && items.some((item) => item.id === prev) ? prev : items[0].id,
        )
      }
      setBatchDate((prev) => prev || getIstDateKey(items[0].requested_start))
    },
    [queryBookingId],
  )

  const fetchRequestedBookings = useCallback(async () => {
    setLoadingList(true)
    setListError(null)
    try {
      const [bookingsRes, farmersRes, fieldsRes, villagesRes] = await Promise.all([
        listBookings({ status: 'requested', limit: 100 }),
        listFarmers({ limit: 100 }),
        listFields({ limit: 100 }),
        listVillages(),
      ])
      setFarmers(farmersRes.items)
      setFields(fieldsRes.items)
      setVillages(villagesRes.items)
      applyLoadedBookings(bookingsRes.items)
    } catch (err) {
      setListError(err)
    } finally {
      setLoadingList(false)
    }
  }, [applyLoadedBookings])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      listBookings({ status: 'requested', limit: 100 }),
      listFarmers({ limit: 100 }),
      listFields({ limit: 100 }),
      listVillages(),
    ])
      .then(([bookingsRes, farmersRes, fieldsRes, villagesRes]) => {
        if (!cancelled) {
          setFarmers(farmersRes.items)
          setFields(fieldsRes.items)
          setVillages(villagesRes.items)
          applyLoadedBookings(bookingsRes.items)
          if (bookingsRes.items.length > 0) {
            setBatchDate(getIstDateKey(bookingsRes.items[0].requested_start))
          }
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setListError(err)
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false)
      })
    return () => {
      cancelled = true
    }
  }, [applyLoadedBookings])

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

  const bookingMap = useMemo(
    () => new Map(bookings.map((booking) => [booking.id, booking])),
    [bookings],
  )

  const getFarmerName = (booking: Booking): string =>
    booking.farmer_name ?? farmerNames.get(booking.farmer_id) ?? `Farmer #${booking.farmer_id}`

  const getFieldAndVillage = (booking: Booking): string => {
    const fieldName = booking.field_name ?? fieldNames.get(booking.field_id)
    const villageName =
      booking.village_name ??
      (booking.village_id !== undefined ? villageNames.get(booking.village_id) : undefined)
    return [fieldName, villageName].filter(Boolean).join(' · ') || `Field #${booking.field_id}`
  }

  const selectedBooking = useMemo(
    () => bookings.find((item) => item.id === selectedId) ?? null,
    [bookings, selectedId],
  )

  const selectBooking = (bookingId: number) => {
    setSelectedId(bookingId)
    setSuggestionResult(null)
    setSelectedCandidate(null)
    setRejectedOpen(false)
    setSuggestError(null)
    setConfirmError(null)
    setConflictBanner(null)
    setSearchParams({ booking: String(bookingId) }, { replace: true })
  }

  const handleRunAllocation = async () => {
    if (!selectedBooking) return
    setSuggestLoading(true)
    setSuggestError(null)
    setConfirmError(null)
    setConflictBanner(null)
    setRejectedOpen(false)
    try {
      const result = await suggestAllocation({ booking_id: selectedBooking.id })
      setSuggestionResult(result)
      if (result.allocation_status === 'suggested' && result.suggestion) {
        setSelectedCandidate({ kind: 'primary' })
      } else if (result.alternatives.length > 0) {
        setSelectedCandidate({ kind: 'alternative', index: 0 })
      } else {
        setSelectedCandidate(null)
      }
    } catch (err) {
      setSuggestError(err)
    } finally {
      setSuggestLoading(false)
    }
  }

  const handleConfirmAllocation = async () => {
    if (!selectedBooking || !suggestionResult) return
    const payload = buildConfirmPayload(selectedBooking, suggestionResult, selectedCandidate)
    if (!payload) return

    setConfirmLoading(true)
    setConfirmError(null)
    setConflictBanner(null)
    try {
      await confirmAllocation(payload)
      toast.success(STRINGS.pages.admin.allocationConfirmedToast)
      setSuggestionResult(null)
      setSelectedCandidate(null)
      setSearchParams({}, { replace: true })
      await fetchRequestedBookings()
    } catch (err) {
      if (getApiErrorCode(err) === 'SLOT_CONFLICT') {
        const freshAlternatives = getSlotConflictAlternatives(err)
        setConflictBanner(
          `${STRINGS.pages.admin.allocationConflictTitle} ${getApiErrorMessage(err)}`,
        )
        if (freshAlternatives) {
          setSuggestionResult((prev) =>
            prev
              ? { ...prev, suggestion: null, alternatives: freshAlternatives }
              : prev,
          )
          setSelectedCandidate(
            freshAlternatives.length > 0 ? { kind: 'alternative', index: 0 } : null,
          )
        }
      } else {
        setConfirmError(err)
      }
    } finally {
      setConfirmLoading(false)
    }
  }

  const handleBatchSuggest = async () => {
    if (!batchDate) return
    setBatchRan(true)
    setBatchError(null)
    setBatchLoading(true)
    try {
      const response = await suggestBatch({ date: batchDate })
      const rows: BatchRow[] = response.items.map((item) => ({
        bookingId: item.booking_id,
        booking: bookingMap.get(item.booking_id),
        status: item.allocation_status,
        result: item,
      }))
      setBatchRows(rows)
    } catch (err) {
      setBatchRows([])
      setBatchError(err)
    } finally {
      setBatchLoading(false)
    }
  }

  const canConfirm =
    Boolean(selectedBooking && suggestionResult && selectedCandidate) &&
    !suggestLoading &&
    !confirmLoading

  return (
    <section className="space-y-6">
      {/* Header + batch trigger */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {STRINGS.pages.admin.allocationTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.admin.allocationSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <label
              htmlFor="batch-date"
              className="block text-xs font-medium text-muted-foreground"
            >
              {STRINGS.pages.admin.allocationBatchDateLabel}
            </label>
            <Input
              id="batch-date"
              type="date"
              value={batchDate}
              onChange={(event) => setBatchDate(event.target.value)}
              className="h-9 w-40 text-sm"
            />
          </div>
          <Button
            type="button"
            variant="outline"
            disabled={batchLoading || !batchDate || loadingList}
            onClick={() => void handleBatchSuggest()}
            className="h-9 gap-1.5"
          >
            {batchLoading ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Sparkles className="size-4" aria-hidden="true" />
            )}
            <span>
              {batchLoading
                ? STRINGS.pages.admin.allocationBatchRunning
                : STRINGS.pages.admin.allocationBatchButton}
            </span>
          </Button>
        </div>
      </div>

      {/* Main split pane */}
      {loadingList ? (
        <LoadingSpinner className="py-16" />
      ) : listError ? (
        <ErrorMessage error={listError} onRetry={() => void fetchRequestedBookings()} />
      ) : bookings.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title={STRINGS.pages.admin.allocationEmptyTitle}
          description={STRINGS.pages.admin.allocationEmptyDescription}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Left queue (kept in exact server order) */}
          <Card className="lg:col-span-4">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">
                {STRINGS.pages.admin.allocationQueueTitle} ({bookings.length})
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {bookings.map((booking) => {
                const active = booking.id === selectedId
                return (
                  <button
                    key={booking.id}
                    type="button"
                    onClick={() => selectBooking(booking.id)}
                    aria-pressed={active}
                    className={cn(
                      'w-full rounded-lg border p-3 text-left transition-colors',
                      active
                        ? 'border-primary bg-accent/60 ring-1 ring-primary'
                        : 'border-border bg-card hover:bg-muted/50',
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-sm font-semibold text-foreground">
                        #{booking.id} · {booking.machine_type}
                      </span>
                      <Badge variant="secondary" className="shrink-0 text-[11px]">
                        {STRINGS.pages.admin.allocationPriorityPrefix} {booking.priority}
                      </Badge>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {getFarmerName(booking)}
                      {booking.village_id !== undefined && villageNames.get(booking.village_id)
                        ? ` · ${villageNames.get(booking.village_id)}`
                        : booking.village_name
                          ? ` · ${booking.village_name}`
                          : ''}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground">
                        {formatDateTime(booking.requested_start)}
                      </span>
                      <span className="font-medium tabular-nums text-foreground">
                        {formatInr(booking.estimated_cost)}
                      </span>
                    </div>
                  </button>
                )
              })}
            </CardContent>
          </Card>

          {/* Right allocation detail panel */}
          <div className="space-y-4 lg:col-span-8">
            {!selectedBooking ? (
              <EmptyState title={STRINGS.pages.admin.allocationNoSelection} />
            ) : (
              <Card>
                <CardHeader className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-lg">
                        #{selectedBooking.id} · {selectedBooking.machine_type}
                      </CardTitle>
                      <StatusBadge status={selectedBooking.status} />
                    </div>
                    <CardDescription>
                      {getFarmerName(selectedBooking)}
                      {' · '}
                      {getFieldAndVillage(selectedBooking)}
                    </CardDescription>
                  </div>

                  <Button
                    type="button"
                    disabled={suggestLoading || confirmLoading}
                    onClick={() => void handleRunAllocation()}
                    className="h-10 shrink-0 gap-1.5"
                  >
                    {suggestLoading ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Play className="size-4" aria-hidden="true" />
                    )}
                    <span>
                      {suggestLoading
                        ? STRINGS.pages.admin.allocationRunningButton
                        : STRINGS.pages.admin.allocationRunButton}
                    </span>
                  </Button>
                </CardHeader>

                <CardContent className="space-y-5">
                  {/* Booking metadata */}
                  <dl className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/40 p-4 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        {STRINGS.pages.admin.pendingColStart}
                      </dt>
                      <dd className="mt-0.5 font-medium text-foreground">
                        {formatDateTime(selectedBooking.requested_start)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        {STRINGS.pages.farmer.bookReviewQuantity}
                      </dt>
                      <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                        {selectedBooking.estimated_quantity}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        {STRINGS.pages.admin.pendingColEstimate}
                      </dt>
                      <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                        {formatInr(selectedBooking.estimated_cost)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        {STRINGS.pages.admin.allocationPriorityPrefix}
                      </dt>
                      <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                        Tier {selectedBooking.priority}
                      </dd>
                    </div>
                  </dl>

                  {selectedBooking.notes && (
                    <p className="text-sm text-muted-foreground">
                      <span className="font-medium text-foreground">
                        {STRINGS.pages.farmer.bookReviewNotes}:{' '}
                      </span>
                      {selectedBooking.notes}
                    </p>
                  )}

                  {Boolean(suggestError) && (
                    <ErrorMessage
                      error={suggestError}
                      onRetry={() => void handleRunAllocation()}
                    />
                  )}

                  {conflictBanner && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200"
                    >
                      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      <span>{conflictBanner}</span>
                    </div>
                  )}

                  {Boolean(confirmError) && <ErrorMessage error={confirmError} />}

                  {suggestLoading && <LoadingSpinner className="py-6" />}

                  {/* Suggestion output */}
                  {!suggestLoading && suggestionResult && (
                    <div className="space-y-5 border-t border-border pt-5">
                      {suggestionResult.allocation_status === 'no_resource' &&
                        !suggestionResult.suggestion && (
                          <div className="rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                            {STRINGS.pages.admin.allocationNoResource}
                          </div>
                        )}

                      {/* Primary suggestion */}
                      {suggestionResult.suggestion && (
                        <div className="space-y-2">
                          <h3 className="text-sm font-semibold text-foreground">
                            {STRINGS.pages.admin.allocationSuggestedTitle}
                          </h3>
                          <button
                            type="button"
                            onClick={() => setSelectedCandidate({ kind: 'primary' })}
                            aria-pressed={selectedCandidate?.kind === 'primary'}
                            className={cn(
                              'w-full rounded-lg border p-4 text-left transition-colors',
                              selectedCandidate?.kind === 'primary'
                                ? 'border-primary bg-accent/60 ring-1 ring-primary'
                                : 'border-border bg-card hover:bg-muted/40',
                            )}
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div className="space-y-0.5">
                                <p className="text-base font-semibold text-foreground">
                                  {suggestionResult.suggestion.machine_name}
                                </p>
                                <p className="text-sm text-muted-foreground">
                                  {STRINGS.pages.admin.allocationOperatorLabel}:{' '}
                                  <span className="font-medium text-foreground">
                                    {suggestionResult.suggestion.operator_name ??
                                      STRINGS.pages.farmer.bookingNoOperator}
                                  </span>
                                </p>
                              </div>
                              <Badge
                                variant="outline"
                                className="border-primary/40 bg-card font-semibold tabular-nums text-primary"
                              >
                                {STRINGS.pages.admin.allocationScoreLabel}:{' '}
                                {suggestionResult.suggestion.score.toFixed(1)}
                              </Badge>
                            </div>

                            <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
                              <span className="inline-flex items-center gap-1 text-foreground">
                                <CalendarClock className="size-3.5" aria-hidden="true" />
                                {formatDateTime(suggestionResult.suggestion.slot_start)} –{' '}
                                {formatDateTime(suggestionResult.suggestion.slot_end)}
                              </span>
                              <span>
                                {STRINGS.pages.admin.allocationBufferLabel}:{' '}
                                <strong className="font-medium text-foreground">
                                  {suggestionResult.suggestion.travel_buffer_minutes}{' '}
                                  {STRINGS.pages.admin.allocationMinutesSuffix}
                                </strong>
                              </span>
                            </div>

                            <p className="mt-2 text-sm text-foreground">
                              <span className="text-muted-foreground">
                                {STRINGS.pages.admin.allocationReasonLabel}:{' '}
                              </span>
                              {suggestionResult.suggestion.reason}
                            </p>
                          </button>
                        </div>
                      )}

                      {/* Alternatives */}
                      <div className="space-y-2">
                        <h3 className="text-sm font-semibold text-foreground">
                          {STRINGS.pages.admin.allocationAlternativesTitle} (
                          {suggestionResult.alternatives.length})
                        </h3>
                        {suggestionResult.alternatives.length === 0 ? (
                          <p className="text-sm text-muted-foreground">
                            {STRINGS.pages.admin.allocationNoAlternatives}
                          </p>
                        ) : (
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                            {suggestionResult.alternatives.map((alt, index) => {
                              const isSelected =
                                selectedCandidate?.kind === 'alternative' &&
                                selectedCandidate.index === index
                              return (
                                <button
                                  key={`${alt.machine_id}-${alt.operator_id ?? 'none'}-${index}`}
                                  type="button"
                                  onClick={() =>
                                    setSelectedCandidate({ kind: 'alternative', index })
                                  }
                                  aria-pressed={isSelected}
                                  className={cn(
                                    'rounded-lg border p-3.5 text-left transition-colors',
                                    isSelected
                                      ? 'border-primary bg-accent/60 ring-1 ring-primary'
                                      : 'border-border bg-card hover:bg-muted/40',
                                  )}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <span className="font-medium text-foreground">
                                      {alt.machine_name ?? `Machine #${alt.machine_id}`}
                                    </span>
                                    <Badge variant="secondary" className="tabular-nums text-xs">
                                      {alt.score.toFixed(1)}
                                    </Badge>
                                  </div>
                                  <p className="mt-1 text-xs text-muted-foreground">
                                    {STRINGS.pages.admin.allocationOperatorLabel}:{' '}
                                    {alt.operator_name ??
                                      (alt.operator_id
                                        ? `Operator #${alt.operator_id}`
                                        : STRINGS.pages.farmer.bookingNoOperator)}
                                  </p>
                                  <p className="mt-1.5 text-xs text-muted-foreground">
                                    {alt.reason}
                                  </p>
                                </button>
                              )
                            })}
                          </div>
                        )}
                      </div>

                      {/* Collapsible rejected resources */}
                      <div className="rounded-lg border border-border">
                        <button
                          type="button"
                          onClick={() => setRejectedOpen((prev) => !prev)}
                          aria-expanded={rejectedOpen}
                          className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left text-sm font-medium text-foreground hover:bg-muted/40"
                        >
                          <span>
                            {STRINGS.pages.admin.allocationRejectedTitle} (
                            {suggestionResult.rejected.length})
                          </span>
                          {rejectedOpen ? (
                            <ChevronUp className="size-4 text-muted-foreground" aria-hidden="true" />
                          ) : (
                            <ChevronDown className="size-4 text-muted-foreground" aria-hidden="true" />
                          )}
                        </button>
                        {rejectedOpen && (
                          <div className="border-t border-border px-4 py-3">
                            {suggestionResult.rejected.length === 0 ? (
                              <p className="text-sm text-muted-foreground">
                                {STRINGS.pages.admin.allocationNoRejected}
                              </p>
                            ) : (
                              <ul className="divide-y divide-border text-sm">
                                {suggestionResult.rejected.map((item, index) => (
                                  <li
                                    key={`${item.machine_id}-${index}`}
                                    className="flex flex-col gap-0.5 py-2 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                                  >
                                    <span className="font-medium text-foreground">
                                      {item.machine_name ?? `Machine #${item.machine_id}`}
                                    </span>
                                    <span className="text-muted-foreground">{item.reason}</span>
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Confirm button */}
                      <div className="flex justify-end pt-1">
                        <Button
                          type="button"
                          disabled={!canConfirm}
                          onClick={() => void handleConfirmAllocation()}
                          className="h-11 gap-2 px-6"
                        >
                          {confirmLoading ? (
                            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Check className="size-4" aria-hidden="true" />
                          )}
                          <span>
                            {confirmLoading
                              ? STRINGS.pages.admin.allocationConfirmingButton
                              : STRINGS.pages.admin.allocationConfirmButton}
                          </span>
                        </Button>
                      </div>
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </div>
      )}

      {/* Batch suggestion results table */}
      {batchRan && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base font-semibold">
              {STRINGS.pages.admin.allocationBatchResultsTitle} ({batchDate})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {batchLoading ? (
              <LoadingSpinner className="py-8" />
            ) : batchError ? (
              <ErrorMessage error={batchError} onRetry={() => void handleBatchSuggest()} />
            ) : batchRows.length === 0 ? (
              <EmptyState title={STRINGS.pages.admin.allocationBatchEmpty} className="py-8" />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{STRINGS.pages.admin.pendingColId}</TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColFarmer}</TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColMachineType}</TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColStatus}</TableHead>
                    <TableHead>{STRINGS.pages.admin.allocationMachineLabel}</TableHead>
                    <TableHead>{STRINGS.pages.admin.allocationOperatorLabel}</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.allocationScoreLabel}
                    </TableHead>
                    <TableHead>{STRINGS.pages.admin.allocationReasonLabel}</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.pendingColAction}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {batchRows.map((row) => {
                    const suggestion = row.result?.suggestion
                    return (
                      <TableRow key={row.bookingId}>
                        <TableCell className="tabular-nums text-muted-foreground">
                          #{row.bookingId}
                        </TableCell>
                        <TableCell className="font-medium">
                          {row.booking ? getFarmerName(row.booking) : '—'}
                        </TableCell>
                        <TableCell>{row.booking?.machine_type ?? '—'}</TableCell>
                        <TableCell>
                          <Badge
                            variant="outline"
                            className={cn(
                              row.status === 'suggested'
                                ? 'border-primary/30 bg-accent text-accent-foreground'
                                : 'border-destructive/30 bg-destructive/10 text-destructive',
                            )}
                          >
                            {row.status === 'suggested'
                              ? STRINGS.pages.admin.allocationBatchStatusSuggested
                              : row.status === 'no_resource'
                                ? STRINGS.pages.admin.allocationBatchStatusNoResource
                                : STRINGS.pages.admin.allocationBatchStatusError}
                          </Badge>
                        </TableCell>
                        <TableCell>{suggestion?.machine_name ?? '—'}</TableCell>
                        <TableCell>
                          {suggestion
                            ? (suggestion.operator_name ??
                              STRINGS.pages.farmer.bookingNoOperator)
                            : '—'}
                        </TableCell>
                        <TableCell className="text-right tabular-nums">
                          {suggestion ? suggestion.score.toFixed(1) : '—'}
                        </TableCell>
                        <TableCell className="max-w-xs truncate text-muted-foreground">
                          {row.errorMessage ?? suggestion?.reason ?? '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              selectBooking(row.bookingId)
                              if (row.result) {
                                setSuggestionResult(row.result)
                                setSelectedCandidate(
                                  row.result.suggestion
                                    ? { kind: 'primary' }
                                    : row.result.alternatives.length > 0
                                      ? { kind: 'alternative', index: 0 }
                                      : null,
                                )
                              }
                            }}
                            className="h-8"
                          >
                            {STRINGS.pages.admin.allocationBatchInspect}
                          </Button>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      )}
    </section>
  )
}
