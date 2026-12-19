import { Check, CheckCircle2, Circle, Loader2, X, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { ErrorMessage } from '@/components/ErrorMessage'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { formatDateTime, formatInr } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import { cn } from '@/lib/utils'
import type { Booking, BookingStatus, Job } from '@/types/api'

const LIFECYCLE_STEPS: BookingStatus[] = [
  'requested',
  'allocated',
  'in_progress',
  'completed',
  'billed',
  'closed',
]

const ALLOCATED_OR_LATER = new Set<BookingStatus>([
  'allocated',
  'in_progress',
  'completed',
  'billed',
  'closed',
])

interface TimelineStep {
  status: BookingStatus
  label: string
  state: 'done' | 'current' | 'upcoming' | 'terminal'
}

function buildTimeline(status: BookingStatus): TimelineStep[] {
  if (status === 'cancelled' || status === 'rejected') {
    return [
      { status: 'requested', label: STRINGS.statuses.requested, state: 'done' },
      { status, label: STRINGS.statuses[status], state: 'terminal' },
    ]
  }

  const currentIndex = LIFECYCLE_STEPS.indexOf(status)
  return LIFECYCLE_STEPS.map((stepStatus, index) => ({
    status: stepStatus,
    label: STRINGS.statuses[stepStatus],
    state:
      index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'upcoming',
  }))
}

interface BookingDetailDrawerProps {
  booking: Booking | null
  fieldLabel?: string
  completedJob?: Job | null
  onClose: () => void
  onCancelBooking: (bookingId: number) => Promise<void>
  onConfirmJob?: (jobId: number) => Promise<void>
}

export function BookingDetailDrawer({
  booking,
  fieldLabel,
  completedJob,
  onClose,
  onCancelBooking,
  onConfirmJob,
}: BookingDetailDrawerProps) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [cancelError, setCancelError] = useState<unknown>(null)
  const [confirmingJob, setConfirmingJob] = useState(false)
  const [confirmJobError, setConfirmJobError] = useState<unknown>(null)

  useEffect(() => {
    if (!booking) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !confirmOpen && !cancelling) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [booking, confirmOpen, cancelling, onClose])

  if (!booking) return null

  const canCancel = booking.status === 'requested' || booking.status === 'allocated'
  const showAllocation = ALLOCATED_OR_LATER.has(booking.status)
  const timeline = buildTimeline(booking.status)

  const handleConfirmCancel = async () => {
    setCancelling(true)
    setCancelError(null)
    try {
      await onCancelBooking(booking.id)
      setConfirmOpen(false)
    } catch (err) {
      setCancelError(err)
    } finally {
      setCancelling(false)
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex justify-end"
        role="dialog"
        aria-modal="true"
        aria-label={STRINGS.pages.farmer.bookingDetailTitle}
      >
        <div
          className="fixed inset-0 bg-black/40"
          onClick={() => {
            if (!cancelling) onClose()
          }}
          aria-hidden="true"
        />

        <aside className="relative z-50 flex h-full w-full max-w-md flex-col border-l border-border bg-card text-card-foreground">
          <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">
                {STRINGS.pages.farmer.bookingIdPrefix}
                {booking.id}
              </p>
              <h2 className="truncate text-lg font-semibold text-foreground">
                {booking.machine_type}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={booking.status} />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={onClose}
                aria-label={STRINGS.pages.farmer.bookingCloseDrawer}
                className="size-9"
              >
                <X className="size-5" aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div className="flex-1 space-y-6 overflow-y-auto px-5 py-5">
            {/* Key details */}
            <dl className="divide-y divide-border text-sm">
              <div className="flex items-center justify-between gap-4 py-2.5 first:pt-0">
                <dt className="text-muted-foreground">
                  {STRINGS.pages.farmer.bookReviewField}
                </dt>
                <dd className="text-right font-medium text-foreground">
                  {fieldLabel ||
                    [booking.field_name, booking.village_name].filter(Boolean).join(' · ') ||
                    `Field #${booking.field_id}`}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">
                  {STRINGS.pages.farmer.bookReviewStart}
                </dt>
                <dd className="font-medium text-foreground">
                  {formatDateTime(booking.requested_start)}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">
                  {STRINGS.pages.farmer.bookReviewQuantity}
                </dt>
                <dd className="font-medium tabular-nums text-foreground">
                  {booking.estimated_quantity}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-muted-foreground">
                  {STRINGS.pages.farmer.bookReviewEstimatedCost}
                </dt>
                <dd className="font-semibold tabular-nums text-foreground">
                  {formatInr(booking.estimated_cost)}
                </dd>
              </div>
              {booking.notes && (
                <div className="flex flex-col gap-1 py-2.5">
                  <dt className="text-muted-foreground">
                    {STRINGS.pages.farmer.bookReviewNotes}
                  </dt>
                  <dd className="font-medium text-foreground">{booking.notes}</dd>
                </div>
              )}
              {booking.rejection_reason && (
                <div className="flex flex-col gap-1 py-2.5">
                  <dt className="text-destructive">
                    {STRINGS.pages.farmer.bookingRejectionReason}
                  </dt>
                  <dd className="font-medium text-destructive">{booking.rejection_reason}</dd>
                </div>
              )}
            </dl>

            {/* Allocated resource */}
            {showAllocation && (
              <div className="space-y-2 rounded-lg border border-border bg-muted/40 p-4">
                <h3 className="text-sm font-semibold text-foreground">
                  {STRINGS.pages.farmer.bookingAllocationTitle}
                </h3>
                {booking.allocation ? (
                  <dl className="space-y-1.5 text-sm">
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-muted-foreground">
                        {STRINGS.pages.farmer.bookingAllocatedMachine}
                      </dt>
                      <dd className="font-medium text-foreground">
                        {booking.allocation.machine_name}
                      </dd>
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <dt className="text-muted-foreground">
                        {STRINGS.pages.farmer.bookingAllocatedOperator}
                      </dt>
                      <dd className="font-medium text-foreground">
                        {booking.allocation.operator_name ??
                          STRINGS.pages.farmer.bookingNoOperator}
                      </dd>
                    </div>
                    {booking.allocation.slot_start && booking.allocation.slot_end && (
                      <div className="flex flex-col gap-0.5 pt-1">
                        <dt className="text-xs text-muted-foreground">
                          {STRINGS.pages.farmer.bookingSlotLabel}
                        </dt>
                        <dd className="text-xs font-medium text-foreground">
                          {formatDateTime(booking.allocation.slot_start)} –{' '}
                          {formatDateTime(booking.allocation.slot_end)}
                        </dd>
                      </div>
                    )}
                  </dl>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {STRINGS.pages.farmer.bookingNotAllocatedYet}
                  </p>
                )}
              </div>
            )}

            {/* Status timeline */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-foreground">
                {STRINGS.pages.farmer.bookingTimelineTitle}
              </h3>
              <ol className="space-y-3">
                {timeline.map((step, index) => {
                  const isLast = index === timeline.length - 1
                  return (
                    <li key={step.status} className="relative flex items-start gap-3">
                      {!isLast && (
                        <span
                          aria-hidden="true"
                          className={cn(
                            'absolute top-6 left-[11px] h-5 w-px',
                            step.state === 'done' ? 'bg-primary' : 'bg-border',
                          )}
                        />
                      )}
                      <span
                        className={cn(
                          'flex size-6 shrink-0 items-center justify-center rounded-full border',
                          step.state === 'done' &&
                            'border-primary bg-primary text-primary-foreground',
                          step.state === 'current' &&
                            'border-primary bg-accent text-primary',
                          step.state === 'terminal' &&
                            'border-destructive bg-destructive/10 text-destructive',
                          step.state === 'upcoming' &&
                            'border-border bg-card text-muted-foreground',
                        )}
                      >
                        {step.state === 'done' ? (
                          <Check className="size-3.5" aria-hidden="true" />
                        ) : step.state === 'terminal' ? (
                          <XCircle className="size-3.5" aria-hidden="true" />
                        ) : (
                          <Circle className="size-2.5 fill-current" aria-hidden="true" />
                        )}
                      </span>
                      <span
                        className={cn(
                          'pt-0.5 text-sm',
                          step.state === 'current' || step.state === 'done'
                            ? 'font-medium text-foreground'
                            : step.state === 'terminal'
                              ? 'font-medium text-destructive'
                              : 'text-muted-foreground',
                        )}
                      >
                        {step.label}
                      </span>
                    </li>
                  )
                })}
              </ol>
            </div>
          </div>

          {completedJob && completedJob.status === 'completed' && onConfirmJob && (
            <div className="space-y-2 border-t border-border p-4">
              {Boolean(confirmJobError) && <ErrorMessage error={confirmJobError} />}
              <Button
                type="button"
                disabled={confirmingJob}
                onClick={() => {
                  setConfirmingJob(true)
                  setConfirmJobError(null)
                  onConfirmJob(completedJob.id)
                    .catch((err: unknown) => setConfirmJobError(err))
                    .finally(() => setConfirmingJob(false))
                }}
                className="h-11 w-full gap-2"
              >
                {confirmingJob ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-4" aria-hidden="true" />
                )}
                <span>
                  {confirmingJob
                    ? STRINGS.pages.farmer.duesConfirmingWork
                    : `${STRINGS.pages.farmer.duesConfirmWorkPrefix} ${completedJob.hours_worked ?? '0'} hours / ${completedJob.area_acres ?? '0'} acres`}
                </span>
              </Button>
            </div>
          )}

          {canCancel && (
            <div className="border-t border-border p-4">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setCancelError(null)
                  setConfirmOpen(true)
                }}
                className="h-11 w-full border-destructive/30 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                {STRINGS.pages.farmer.bookingCancelAction}
              </Button>
            </div>
          )}
        </aside>
      </div>

      <Dialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (!open && !cancelling) {
            setConfirmOpen(false)
            setCancelError(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{STRINGS.pages.farmer.bookingCancelConfirmTitle}</DialogTitle>
            <DialogDescription>
              {STRINGS.pages.farmer.bookingIdPrefix}
              {booking.id} · {booking.machine_type} —{' '}
              {STRINGS.pages.farmer.bookingCancelConfirmDescription}
            </DialogDescription>
          </DialogHeader>

          {Boolean(cancelError) && <ErrorMessage error={cancelError} />}

          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setConfirmOpen(false)}
              disabled={cancelling}
              className="h-10"
            >
              {STRINGS.common.cancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => void handleConfirmCancel()}
              disabled={cancelling}
              className="h-10 gap-1.5"
            >
              {cancelling ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>{STRINGS.pages.farmer.bookingCancellingAction}</span>
                </>
              ) : (
                <span>{STRINGS.pages.farmer.bookingCancelAction}</span>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
