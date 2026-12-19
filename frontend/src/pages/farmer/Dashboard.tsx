import { ArrowRight, CalendarPlus, ClipboardList, Receipt } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { listInvoices } from '@/api/billing'
import { listBookings } from '@/api/bookings'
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
import {
  formatDate,
  formatDateTime,
  formatInr,
  getGreetingPrefix,
  sumDecimalStrings,
} from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type { Booking, Invoice, Payment } from '@/types/api'

const UPCOMING_STATUSES = new Set(['requested', 'allocated', 'in_progress'])

interface HomeData {
  invoices: Invoice[]
  bookings: Booking[]
  payments: Payment[]
}

function getGreetingText(name?: string): string {
  const period = getGreetingPrefix()
  const prefix =
    period === 'morning'
      ? STRINGS.pages.farmer.greetingMorning
      : period === 'afternoon'
        ? STRINGS.pages.farmer.greetingAfternoon
        : STRINGS.pages.farmer.greetingEvening
  return name ? `${prefix}, ${name}` : prefix
}

export function FarmerDashboard() {
  const { user } = useAuth()
  const farmerId = user?.farmer_id ?? undefined

  const [data, setData] = useState<HomeData>({
    invoices: [],
    bookings: [],
    payments: [],
  })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const fetchHomeData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [invoicesRes, bookingsRes, paymentsRes] = await Promise.all([
        listInvoices({ farmer_id: farmerId, limit: 100 }),
        listBookings({ limit: 100 }),
        listPayments({ farmer_id: farmerId, limit: 50 }),
      ])
      setData({
        invoices: invoicesRes.items,
        bookings: bookingsRes.items,
        payments: paymentsRes.items,
      })
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [farmerId])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      listInvoices({ farmer_id: farmerId, limit: 100 }),
      listBookings({ limit: 100 }),
      listPayments({ farmer_id: farmerId, limit: 50 }),
    ])
      .then(([invoicesRes, bookingsRes, paymentsRes]) => {
        if (!cancelled) {
          setData({
            invoices: invoicesRes.items,
            bookings: bookingsRes.items,
            payments: paymentsRes.items,
          })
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
  }, [farmerId])

  const openInvoices = useMemo(
    () => data.invoices.filter((invoice) => invoice.status !== 'paid'),
    [data.invoices],
  )

  const outstandingTotal = useMemo(
    () => sumDecimalStrings(openInvoices.map((invoice) => invoice.balance)),
    [openInvoices],
  )

  const nextBooking = useMemo(() => {
    return data.bookings
      .filter((booking) => {
        if (!UPCOMING_STATUSES.has(booking.status)) return false
        if (farmerId !== undefined && booking.farmer_id !== farmerId) return false
        return true
      })
      .sort((a, b) => Date.parse(a.requested_start) - Date.parse(b.requested_start))[0]
  }, [data.bookings, farmerId])

  const recentPayments = useMemo(() => {
    return [...data.payments]
      .sort((a, b) => Date.parse(b.paid_at) - Date.parse(a.paid_at))
      .slice(0, 3)
  }, [data.payments])

  return (
    <section className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {getGreetingText(user?.name)}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.farmer.homeSubtitle}
          </p>
        </div>

        <Button asChild className="h-11 gap-2 sm:w-auto">
          <Link to="/farmer/book">
            <CalendarPlus className="size-4" aria-hidden="true" />
            <span>{STRINGS.pages.farmer.bookMachineAction}</span>
          </Link>
        </Button>
      </div>

      {loading ? (
        <LoadingSpinner className="py-16" />
      ) : error ? (
        <ErrorMessage error={error} onRetry={() => void fetchHomeData()} />
      ) : (
        <div className="space-y-5">
          {/* Outstanding dues summary */}
          <Card>
            <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-3">
              <div>
                <CardDescription>{STRINGS.pages.farmer.outstandingDuesLabel}</CardDescription>
                <CardTitle className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
                  {formatInr(outstandingTotal)}
                </CardTitle>
              </div>
              <div className="flex size-10 shrink-0 items-center justify-center rounded-md bg-accent text-accent-foreground">
                <Receipt className="size-5" aria-hidden="true" />
              </div>
            </CardHeader>
            <CardContent className="flex items-center justify-between gap-3 pt-0">
              <p className="text-sm text-muted-foreground">
                {openInvoices.length === 0
                  ? STRINGS.pages.farmer.allSettled
                  : `${openInvoices.length} ${
                      openInvoices.length === 1
                        ? STRINGS.pages.farmer.unpaidInvoiceSingle
                        : STRINGS.pages.farmer.unpaidInvoicePlural
                    }`}
              </p>
              <Link
                to="/farmer/dues"
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                <span>{STRINGS.pages.farmer.viewDuesLink}</span>
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </CardContent>
          </Card>

          {/* Next upcoming booking */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="text-base font-medium">
                {STRINGS.pages.farmer.nextBookingTitle}
              </CardTitle>
              <Link
                to="/farmer/bookings"
                className="text-sm font-medium text-primary hover:underline"
              >
                {STRINGS.pages.farmer.viewBookingsLink}
              </Link>
            </CardHeader>
            <CardContent>
              {nextBooking ? (
                <div className="flex flex-col gap-3 rounded-md border border-border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">
                        {nextBooking.machine_type}
                      </span>
                      <StatusBadge status={nextBooking.status} />
                    </div>
                    <p className="text-sm text-muted-foreground">
                      {[nextBooking.field_name, nextBooking.village_name]
                        .filter(Boolean)
                        .join(' · ') || `Field #${nextBooking.field_id}`}
                    </p>
                    <p className="text-sm text-foreground">
                      {formatDateTime(nextBooking.requested_start)}
                    </p>
                  </div>

                  <div className="text-left sm:text-right">
                    <p className="text-xs text-muted-foreground">
                      {STRINGS.pages.farmer.estimatedCostLabel}
                    </p>
                    <p className="text-base font-semibold tabular-nums text-foreground">
                      {formatInr(nextBooking.estimated_cost)}
                    </p>
                  </div>
                </div>
              ) : (
                <EmptyState
                  icon={ClipboardList}
                  title={STRINGS.pages.farmer.noUpcomingBookingTitle}
                  description={STRINGS.pages.farmer.noUpcomingBookingDescription}
                  className="py-8"
                />
              )}
            </CardContent>
          </Card>

          {/* Last 3 payments */}
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-2 pb-3">
              <CardTitle className="text-base font-medium">
                {STRINGS.pages.farmer.recentPaymentsTitle}
              </CardTitle>
              <Link
                to="/farmer/dues"
                className="text-sm font-medium text-primary hover:underline"
              >
                {STRINGS.pages.farmer.viewDuesLink}
              </Link>
            </CardHeader>
            <CardContent>
              {recentPayments.length > 0 ? (
                <ul className="divide-y divide-border">
                  {recentPayments.map((payment) => (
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
                          {formatDate(payment.paid_at)}
                        </p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                        {formatInr(payment.amount)}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <EmptyState
                  icon={Receipt}
                  title={STRINGS.pages.farmer.noPaymentsTitle}
                  description={STRINGS.pages.farmer.noPaymentsDescription}
                  className="py-8"
                />
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </section>
  )
}
