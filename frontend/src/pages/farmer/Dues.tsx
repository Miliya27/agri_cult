import { CheckCircle2, Loader2, Receipt } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { listInvoices } from '@/api/billing'
import { listBookings } from '@/api/bookings'
import { confirmJob, listJobs } from '@/api/jobs'
import { listPayments } from '@/api/payments'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { useAuth } from '@/context/AuthContext'
import { formatDateTime, formatInr, sumDecimalStrings } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type { Booking, Invoice, Job, Payment } from '@/types/api'

export function FarmerDues() {
  const { user } = useAuth()

  const [invoices, setInvoices] = useState<Invoice[]>([])
  const [payments, setPayments] = useState<Payment[]>([])
  const [jobs, setJobs] = useState<Job[]>([])
  const [bookings, setBookings] = useState<Booking[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [confirmingJobId, setConfirmingJobId] = useState<number | null>(null)
  const [confirmError, setConfirmError] = useState<unknown>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [invoicesRes, paymentsRes, jobsRes, bookingsRes] = await Promise.all([
        listInvoices({ limit: 100 }),
        listPayments({ limit: 100 }),
        listJobs({ status: 'completed', limit: 50 }),
        listBookings({ limit: 100 }).catch(() => ({ items: [], total: 0 })),
      ])
      setInvoices(invoicesRes.items)
      setPayments(paymentsRes.items)
      setJobs(jobsRes.items)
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
      listInvoices({ limit: 100 }),
      listPayments({ limit: 100 }),
      listJobs({ status: 'completed', limit: 50 }),
      listBookings({ limit: 100 }).catch(() => ({ items: [], total: 0 })),
    ])
      .then(([invoicesRes, paymentsRes, jobsRes, bookingsRes]) => {
        if (!cancelled) {
          setInvoices(invoicesRes.items)
          setPayments(paymentsRes.items)
          setJobs(jobsRes.items)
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

  const bookingTypes = useMemo(
    () => new Map(bookings.map((booking) => [booking.id, booking.machine_type])),
    [bookings],
  )

  const outstandingBalance = useMemo(
    () =>
      sumDecimalStrings(
        invoices
          .filter((invoice) => invoice.status !== 'paid')
          .map((invoice) => invoice.balance),
      ),
    [invoices],
  )

  const userName = user?.name
  const jobsToConfirm = useMemo(() => {
    return jobs.filter((job) => {
      if (job.status !== 'completed') return false
      if (userName && job.farmer_name && job.farmer_name !== userName) return false
      return true
    })
  }, [jobs, userName])

  const sortedPayments = useMemo(
    () => [...payments].sort((a, b) => Date.parse(b.paid_at) - Date.parse(a.paid_at)),
    [payments],
  )

  const handleConfirmJob = async (jobId: number) => {
    setConfirmingJobId(jobId)
    setConfirmError(null)
    try {
      await confirmJob(jobId)
      toast.success(STRINGS.pages.farmer.duesConfirmSuccessToast)
      await loadData()
    } catch (err) {
      setConfirmError(err)
    } finally {
      setConfirmingJobId(null)
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {STRINGS.pages.farmer.duesTitle}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {STRINGS.pages.farmer.duesSubtitle}
        </p>
      </div>

      {loading ? (
        <LoadingSpinner className="py-16" />
      ) : error ? (
        <ErrorMessage error={error} onRetry={() => void loadData()} />
      ) : (
        <div className="space-y-5">
          {/* Outstanding summary */}
          <Card>
            <CardHeader className="pb-2">
              <CardDescription>{STRINGS.pages.farmer.duesTotalOutstanding}</CardDescription>
              <CardTitle className="text-3xl font-semibold tracking-tight tabular-nums">
                {formatInr(outstandingBalance)}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                {STRINGS.pages.farmer.duesNoGstNote}
              </p>
            </CardContent>
          </Card>

          {/* Completed jobs awaiting confirmation */}
          {jobsToConfirm.length > 0 && (
            <Card className="border-primary/40">
              <CardHeader className="pb-3">
                <CardTitle className="text-base font-semibold">
                  {STRINGS.pages.farmer.duesAwaitingConfirmHeading}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {Boolean(confirmError) && <ErrorMessage error={confirmError} />}
                {jobsToConfirm.map((job) => (
                  <div
                    key={job.id}
                    className="flex flex-col gap-3 rounded-lg border border-border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="space-y-0.5 text-sm">
                      <p className="font-semibold text-foreground">
                        {job.machine_name ?? `Job #${job.id}`}
                      </p>
                      <p className="text-muted-foreground">
                        {[job.field_name, job.village_name].filter(Boolean).join(' · ') ||
                          `Booking #${job.booking_id}`}
                      </p>
                    </div>
                    <Button
                      type="button"
                      disabled={confirmingJobId === job.id}
                      onClick={() => void handleConfirmJob(job.id)}
                      className="h-11 gap-2 sm:shrink-0"
                    >
                      {confirmingJobId === job.id ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="size-4" aria-hidden="true" />
                      )}
                      <span>
                        {confirmingJobId === job.id
                          ? STRINGS.pages.farmer.duesConfirmingWork
                          : `${STRINGS.pages.farmer.duesConfirmWorkPrefix} ${job.hours_worked ?? '0'} hours / ${job.area_acres ?? '0'} acres`}
                      </span>
                    </Button>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {/* Invoices */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">
                {STRINGS.pages.farmer.duesInvoicesHeading} ({invoices.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {invoices.length === 0 ? (
                <EmptyState
                  icon={Receipt}
                  title={STRINGS.pages.farmer.duesEmptyTitle}
                  description={STRINGS.pages.farmer.duesEmptyDescription}
                  className="py-8"
                />
              ) : (
                <ul className="space-y-3">
                  {invoices.map((invoice) => (
                    <li
                      key={invoice.id}
                      className="rounded-lg border border-border bg-card p-4 text-sm"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-foreground">
                            #{invoice.id} ·{' '}
                            {invoice.machine_type_name ??
                              (invoice.booking_id
                                ? (bookingTypes.get(invoice.booking_id) ??
                                  `Booking #${invoice.booking_id}`)
                                : invoice.tool_rental_id
                                  ? `Tool rental #${invoice.tool_rental_id}`
                                  : 'Invoice')}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {formatDateTime(invoice.issued_at)} · {invoice.quantity}{' '}
                            {invoice.unit} × {formatInr(invoice.rate)}
                          </p>
                        </div>
                        <StatusBadge status={invoice.status} />
                      </div>

                      <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-border pt-3 text-xs">
                        <div>
                          <dt className="text-muted-foreground">
                            {STRINGS.pages.farmer.duesTotalLabel}
                          </dt>
                          <dd className="mt-0.5 font-medium tabular-nums text-foreground">
                            {formatInr(invoice.total)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">
                            {STRINGS.pages.farmer.duesPaidLabel}
                          </dt>
                          <dd className="mt-0.5 font-medium tabular-nums text-primary">
                            {formatInr(invoice.paid)}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">
                            {STRINGS.pages.farmer.duesBalanceLabel}
                          </dt>
                          <dd className="mt-0.5 font-semibold tabular-nums text-foreground">
                            {formatInr(invoice.balance)}
                          </dd>
                        </div>
                      </dl>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          {/* Payment history */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">
                {STRINGS.pages.farmer.duesPaymentsHeading} ({sortedPayments.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {sortedPayments.length === 0 ? (
                <EmptyState
                  icon={Receipt}
                  title={STRINGS.pages.farmer.noPaymentsTitle}
                  description={STRINGS.pages.farmer.noPaymentsDescription}
                  className="py-8"
                />
              ) : (
                <ul className="divide-y divide-border">
                  {sortedPayments.map((payment) => (
                    <li
                      key={payment.id}
                      className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground">
                          {payment.method === 'upi'
                            ? STRINGS.pages.farmer.paymentMethodUpi
                            : STRINGS.pages.farmer.paymentMethodCash}
                          {payment.reference ? ` · ${payment.reference}` : ''}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Invoice #{payment.invoice_id} · {formatDateTime(payment.paid_at)}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                        {formatInr(payment.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </section>
  )
}
