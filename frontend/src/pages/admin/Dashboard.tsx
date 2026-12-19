import { ArrowRight } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  getAnalyticsSummary,
  getDuesByVillage,
  getRevenueByMachine,
  getUtilisation,
} from '@/api/analytics'
import { listInvoices } from '@/api/billing'
import { listBookings } from '@/api/bookings'
import { ChartCard } from '@/components/admin/ChartCard'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatDate, formatDateTime, formatInr, sumDecimalStrings } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type {
  AnalyticsDateRangeParams,
  AnalyticsSummary,
  Booking,
  DuesByVillageItem,
  Invoice,
  RevenueByMachineItem,
  UtilisationItem,
} from '@/types/api'

interface AsyncState<T> {
  data: T
  loading: boolean
  error: unknown
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function daysAgoInputValue(days: number): string {
  const date = new Date()
  date.setDate(date.getDate() - days)
  return toDateInputValue(date)
}

function formatCompactInr(value: number): string {
  if (!Number.isFinite(value)) return '₹0'
  if (Math.abs(value) >= 100000) return `₹${(value / 100000).toFixed(1)}L`
  if (Math.abs(value) >= 1000) return `₹${(value / 1000).toFixed(0)}k`
  return `₹${value.toFixed(0)}`
}

function formatTooltipInr(value: unknown): string {
  const numeric = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numeric) ? formatInr(numeric.toFixed(2)) : '₹0.00'
}

function formatTooltipPercent(value: unknown): string {
  const numeric = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(numeric) ? `${numeric.toFixed(1)}%` : '0.0%'
}

function buildDateParams(fromDate: string, toDate: string): AnalyticsDateRangeParams {
  return {
    ...(fromDate ? { from: `${fromDate}T00:00:00Z` } : {}),
    ...(toDate ? { to: `${toDate}T23:59:59Z` } : {}),
  }
}

export function AdminDashboard() {
  const [fromDate, setFromDate] = useState('')
  const [toDate, setToDate] = useState('')

  const dateParams = useMemo(
    () => buildDateParams(fromDate, toDate),
    [fromDate, toDate],
  )

  const [summaryState, setSummaryState] = useState<AsyncState<AnalyticsSummary | null>>({
    data: null,
    loading: true,
    error: null,
  })
  const [revenueState, setRevenueState] = useState<AsyncState<RevenueByMachineItem[]>>({
    data: [],
    loading: true,
    error: null,
  })
  const [utilisationState, setUtilisationState] = useState<AsyncState<UtilisationItem[]>>({
    data: [],
    loading: true,
    error: null,
  })
  const [duesState, setDuesState] = useState<AsyncState<DuesByVillageItem[]>>({
    data: [],
    loading: true,
    error: null,
  })
  const [invoicesState, setInvoicesState] = useState<AsyncState<Invoice[]>>({
    data: [],
    loading: true,
    error: null,
  })
  const [pendingState, setPendingState] = useState<AsyncState<Booking[]>>({
    data: [],
    loading: true,
    error: null,
  })

  const fetchSummary = useCallback(async () => {
    setSummaryState((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const data = await getAnalyticsSummary(dateParams)
      setSummaryState({ data, loading: false, error: null })
    } catch (error) {
      setSummaryState({ data: null, loading: false, error })
    }
  }, [dateParams])

  const fetchRevenue = useCallback(async () => {
    setRevenueState((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const response = await getRevenueByMachine(dateParams)
      setRevenueState({ data: response.items, loading: false, error: null })
    } catch (error) {
      setRevenueState({ data: [], loading: false, error })
    }
  }, [dateParams])

  const fetchUtilisation = useCallback(async () => {
    setUtilisationState((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const response = await getUtilisation(dateParams)
      setUtilisationState({ data: response.items, loading: false, error: null })
    } catch (error) {
      setUtilisationState({ data: [], loading: false, error })
    }
  }, [dateParams])

  const fetchDues = useCallback(async () => {
    setDuesState((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const response = await getDuesByVillage(dateParams)
      setDuesState({ data: response.items, loading: false, error: null })
    } catch (error) {
      setDuesState({ data: [], loading: false, error })
    }
  }, [dateParams])

  const fetchInvoices = useCallback(async () => {
    setInvoicesState((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const response = await listInvoices({ limit: 100 })
      setInvoicesState({ data: response.items, loading: false, error: null })
    } catch (error) {
      setInvoicesState({ data: [], loading: false, error })
    }
  }, [])

  const fetchPending = useCallback(async () => {
    setPendingState((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const response = await listBookings({ status: 'requested', limit: 20 })
      setPendingState({ data: response.items, loading: false, error: null })
    } catch (error) {
      setPendingState({ data: [], loading: false, error })
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    getAnalyticsSummary(dateParams)
      .then((data) => {
        if (!cancelled) setSummaryState({ data, loading: false, error: null })
      })
      .catch((error: unknown) => {
        if (!cancelled) setSummaryState({ data: null, loading: false, error })
      })

    getRevenueByMachine(dateParams)
      .then((res) => {
        if (!cancelled) setRevenueState({ data: res.items, loading: false, error: null })
      })
      .catch((error: unknown) => {
        if (!cancelled) setRevenueState({ data: [], loading: false, error })
      })

    getUtilisation(dateParams)
      .then((res) => {
        if (!cancelled) setUtilisationState({ data: res.items, loading: false, error: null })
      })
      .catch((error: unknown) => {
        if (!cancelled) setUtilisationState({ data: [], loading: false, error })
      })

    getDuesByVillage(dateParams)
      .then((res) => {
        if (!cancelled) setDuesState({ data: res.items, loading: false, error: null })
      })
      .catch((error: unknown) => {
        if (!cancelled) setDuesState({ data: [], loading: false, error })
      })

    return () => {
      cancelled = true
    }
  }, [dateParams])

  useEffect(() => {
    let cancelled = false

    listInvoices({ limit: 100 })
      .then((res) => {
        if (!cancelled) setInvoicesState({ data: res.items, loading: false, error: null })
      })
      .catch((error: unknown) => {
        if (!cancelled) setInvoicesState({ data: [], loading: false, error })
      })

    listBookings({ status: 'requested', limit: 20 })
      .then((res) => {
        if (!cancelled) setPendingState({ data: res.items, loading: false, error: null })
      })
      .catch((error: unknown) => {
        if (!cancelled) setPendingState({ data: [], loading: false, error })
      })

    return () => {
      cancelled = true
    }
  }, [])

  const revenueChartData = useMemo(
    () =>
      revenueState.data.map((item) => ({
        name: item.machine_name,
        revenue: Number(item.revenue),
      })),
    [revenueState.data],
  )

  const utilisationChartData = useMemo(
    () =>
      utilisationState.data.map((item) => ({
        name: item.machine_name,
        percent: Number(item.utilisation_percent),
      })),
    [utilisationState.data],
  )

  const duesChartData = useMemo(
    () =>
      [...duesState.data]
        .map((item) => ({
          name: item.village_name,
          dues: Number(item.outstanding_total),
        }))
        .sort((a, b) => b.dues - a.dues),
    [duesState.data],
  )

  // Group invoices by UTC day within the selected date range (no dedicated trend endpoint in contract).
  const trendChartData = useMemo(() => {
    const grouped = new Map<string, string[]>()
    for (const invoice of invoicesState.data) {
      const dayKey = invoice.issued_at.slice(0, 10)
      if (fromDate && dayKey < fromDate) continue
      if (toDate && dayKey > toDate) continue
      const existing = grouped.get(dayKey) ?? []
      existing.push(invoice.total)
      grouped.set(dayKey, existing)
    }

    return [...grouped.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, totals]) => ({
        date: formatDate(`${day}T00:00:00Z`),
        revenue: Number(sumDecimalStrings(totals)),
      }))
  }, [invoicesState.data, fromDate, toDate])

  const applyPreset = (days: number | null) => {
    if (days === null) {
      setFromDate('')
      setToDate('')
      return
    }
    setFromDate(daysAgoInputValue(days))
    setToDate(toDateInputValue(new Date()))
  }

  return (
    <section className="space-y-6">
      {/* Header & date range filter */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {STRINGS.pages.admin.dashboardTitle}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {STRINGS.pages.admin.dashboardSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <div className="space-y-1">
            <label
              htmlFor="analytics-from"
              className="block text-xs font-medium text-muted-foreground"
            >
              {STRINGS.pages.admin.filterFromLabel}
            </label>
            <Input
              id="analytics-from"
              type="date"
              value={fromDate}
              max={toDate || undefined}
              onChange={(event) => setFromDate(event.target.value)}
              className="h-9 w-36 text-sm"
            />
          </div>

          <div className="space-y-1">
            <label
              htmlFor="analytics-to"
              className="block text-xs font-medium text-muted-foreground"
            >
              {STRINGS.pages.admin.filterToLabel}
            </label>
            <Input
              id="analytics-to"
              type="date"
              value={toDate}
              min={fromDate || undefined}
              onChange={(event) => setToDate(event.target.value)}
              className="h-9 w-36 text-sm"
            />
          </div>

          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => applyPreset(7)}
              className="h-9"
            >
              {STRINGS.pages.admin.filterPreset7d}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => applyPreset(30)}
              className="h-9"
            >
              {STRINGS.pages.admin.filterPreset30d}
            </Button>
            <Button
              type="button"
              variant={!fromDate && !toDate ? 'default' : 'outline'}
              size="sm"
              onClick={() => applyPreset(null)}
              className="h-9"
            >
              {STRINGS.pages.admin.filterPresetAll}
            </Button>
          </div>
        </div>
      </div>

      {/* KPI cards */}
      {summaryState.loading ? (
        <LoadingSpinner className="py-8" />
      ) : summaryState.error ? (
        <ErrorMessage error={summaryState.error} onRetry={() => void fetchSummary()} />
      ) : summaryState.data ? (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="pb-1">
              <CardDescription>{STRINGS.pages.admin.kpiRevenue}</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {formatInr(summaryState.data.revenue_total)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-1">
              <CardDescription>{STRINGS.pages.admin.kpiOutstandingDues}</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {formatInr(summaryState.data.outstanding_total)}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-1">
              <CardDescription>{STRINGS.pages.admin.kpiJobsCompleted}</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {summaryState.data.jobs_completed}
              </p>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-1">
              <CardDescription>{STRINGS.pages.admin.kpiPendingBookings}</CardDescription>
            </CardHeader>
            <CardContent>
              <p className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {summaryState.data.bookings_pending}
              </p>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {/* Charts grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <ChartCard
          id="chart-revenue-by-machine"
          title={STRINGS.pages.admin.chartRevenueByMachineTitle}
          loading={revenueState.loading}
          error={revenueState.error}
          isEmpty={revenueChartData.length === 0}
          emptyTitle={STRINGS.pages.admin.chartRevenueByMachineEmpty}
          onRetry={() => void fetchRevenue()}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={revenueChartData}
              margin={{ top: 8, right: 12, left: 4, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={{ stroke: 'var(--border)' }}
              />
              <YAxis
                tickFormatter={formatCompactInr}
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={false}
                width={56}
              />
              <Tooltip
                formatter={(value) => [
                  formatTooltipInr(value),
                  STRINGS.pages.admin.kpiRevenue,
                ]}
                contentStyle={{
                  backgroundColor: 'var(--popover)',
                  borderColor: 'var(--border)',
                  borderRadius: '0.5rem',
                  fontSize: '0.875rem',
                }}
              />
              <Bar dataKey="revenue" fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          id="chart-utilisation"
          title={STRINGS.pages.admin.chartUtilisationTitle}
          loading={utilisationState.loading}
          error={utilisationState.error}
          isEmpty={utilisationChartData.length === 0}
          emptyTitle={STRINGS.pages.admin.chartUtilisationEmpty}
          onRetry={() => void fetchUtilisation()}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={utilisationChartData}
              layout="vertical"
              margin={{ top: 8, right: 20, left: 8, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" horizontal={false} />
              <XAxis
                type="number"
                domain={[0, 100]}
                tickFormatter={(value: number) => `${value}%`}
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={{ stroke: 'var(--border)' }}
              />
              <YAxis
                type="category"
                dataKey="name"
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={false}
                width={116}
              />
              <Tooltip
                formatter={(value) => [
                  formatTooltipPercent(value),
                  STRINGS.pages.admin.chartUtilisationTitle,
                ]}
                contentStyle={{
                  backgroundColor: 'var(--popover)',
                  borderColor: 'var(--border)',
                  borderRadius: '0.5rem',
                  fontSize: '0.875rem',
                }}
              />
              <Bar dataKey="percent" fill="var(--chart-1)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          id="chart-revenue-trend"
          title={STRINGS.pages.admin.chartRevenueTrendTitle}
          description={STRINGS.pages.admin.chartRevenueTrendDescription}
          loading={invoicesState.loading}
          error={invoicesState.error}
          isEmpty={trendChartData.length === 0}
          emptyTitle={STRINGS.pages.admin.chartRevenueTrendEmpty}
          onRetry={() => void fetchInvoices()}
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={trendChartData}
              margin={{ top: 8, right: 16, left: 4, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={{ stroke: 'var(--border)' }}
              />
              <YAxis
                tickFormatter={formatCompactInr}
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={false}
                width={56}
              />
              <Tooltip
                formatter={(value) => [
                  formatTooltipInr(value),
                  STRINGS.pages.admin.kpiRevenue,
                ]}
                contentStyle={{
                  backgroundColor: 'var(--popover)',
                  borderColor: 'var(--border)',
                  borderRadius: '0.5rem',
                  fontSize: '0.875rem',
                }}
              />
              <Line
                type="monotone"
                dataKey="revenue"
                stroke="var(--chart-1)"
                strokeWidth={2}
                dot={{ r: 3, fill: 'var(--chart-1)' }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard
          id="chart-dues-by-village"
          title={STRINGS.pages.admin.chartDuesByVillageTitle}
          description={STRINGS.pages.admin.chartDuesByVillageDescription}
          loading={duesState.loading}
          error={duesState.error}
          isEmpty={duesChartData.length === 0}
          emptyTitle={STRINGS.pages.admin.chartDuesByVillageEmpty}
          onRetry={() => void fetchDues()}
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={duesChartData}
              margin={{ top: 8, right: 12, left: 4, bottom: 8 }}
            >
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis
                dataKey="name"
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={{ stroke: 'var(--border)' }}
              />
              <YAxis
                tickFormatter={formatCompactInr}
                tick={{ fontSize: 12, fill: 'var(--muted-foreground)' }}
                tickLine={false}
                axisLine={false}
                width={56}
              />
              <Tooltip
                formatter={(value) => [
                  formatTooltipInr(value),
                  STRINGS.pages.admin.kpiOutstandingDues,
                ]}
                contentStyle={{
                  backgroundColor: 'var(--popover)',
                  borderColor: 'var(--border)',
                  borderRadius: '0.5rem',
                  fontSize: '0.875rem',
                }}
              />
              <Bar dataKey="dues" fill="var(--chart-4)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Pending bookings table */}
      <Card role="region" aria-labelledby="pending-bookings-heading">
        <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3">
          <CardTitle id="pending-bookings-heading" className="text-base font-semibold">
            {STRINGS.pages.admin.pendingBookingsTitle}
          </CardTitle>
          <Link
            to="/admin/allocation"
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            <span>{STRINGS.nav.admin.allocation}</span>
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </CardHeader>

        <CardContent>
          {pendingState.loading ? (
            <LoadingSpinner className="py-10" />
          ) : pendingState.error ? (
            <ErrorMessage error={pendingState.error} onRetry={() => void fetchPending()} />
          ) : pendingState.data.length === 0 ? (
            <EmptyState
              title={STRINGS.pages.admin.pendingBookingsEmptyTitle}
              description={STRINGS.pages.admin.pendingBookingsEmptyDescription}
              className="py-8"
            />
          ) : (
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
                {pendingState.data.map((booking) => (
                  <TableRow key={booking.id}>
                    <TableCell className="tabular-nums text-muted-foreground">
                      #{booking.id}
                    </TableCell>
                    <TableCell className="font-medium">
                      {booking.farmer_name ?? `Farmer #${booking.farmer_id}`}
                    </TableCell>
                    <TableCell>{booking.machine_type}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {[booking.field_name, booking.village_name].filter(Boolean).join(' · ') ||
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
                      <Button asChild variant="outline" size="sm" className="h-8">
                        <Link to={`/admin/allocation?bookingId=${booking.id}`}>
                          {STRINGS.pages.admin.allocateAction}
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
