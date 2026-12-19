import { Briefcase, Eye, X } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { listJobs } from '@/api/jobs'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { TablePagination } from '@/components/admin/TablePagination'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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
import { formatDateTime, formatInr } from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type { Job, JobStatus } from '@/types/api'

const PAGE_SIZE = 10
const JOB_STATUSES: JobStatus[] = [
  'assigned',
  'in_progress',
  'completed',
  'confirmed',
  'disputed',
]

function JobDetailDrawer({ job, onClose }: { job: Job | null; onClose: () => void }) {
  useEffect(() => {
    if (!job) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [job, onClose])

  if (!job) return null

  const photos = job.photos ?? []
  const fuelLogs = job.fuel_logs ?? []

  return (
    <div
      className="fixed inset-0 z-40 flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={STRINGS.pages.admin.jobsDetailTitle}
    >
      <div className="fixed inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <aside className="relative z-50 flex h-full w-full max-w-md flex-col border-l border-border bg-card text-card-foreground">
        <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">Job #{job.id}</p>
            <h2 className="truncate text-lg font-semibold text-foreground">
              {job.farmer_name ?? `Booking #${job.booking_id}`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <StatusBadge status={job.status} />
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={onClose}
              aria-label={STRINGS.common.closeMenu}
              className="size-9"
            >
              <X className="size-5" aria-hidden="true" />
            </Button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-sm">
          {/* Summary */}
          <dl className="divide-y divide-border">
            <div className="flex items-center justify-between gap-3 py-2 first:pt-0">
              <dt className="text-muted-foreground">
                {STRINGS.pages.admin.allocationMachineLabel}
              </dt>
              <dd className="font-medium text-foreground">{job.machine_name ?? '—'}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="text-muted-foreground">
                {STRINGS.pages.admin.allocationOperatorLabel}
              </dt>
              <dd className="font-medium text-foreground">
                {job.operator_name ?? STRINGS.pages.farmer.bookingNoOperator}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="text-muted-foreground">
                {STRINGS.pages.admin.jobsMetersLabel}
              </dt>
              <dd className="font-medium tabular-nums text-foreground">
                {job.start_meter ?? '—'} → {job.end_meter ?? '—'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3 py-2">
              <dt className="text-muted-foreground">
                {STRINGS.pages.admin.jobsHoursLabel} / {STRINGS.pages.admin.jobsAcresLabel}
              </dt>
              <dd className="font-medium tabular-nums text-foreground">
                {job.hours_worked ?? '—'} hrs · {job.area_acres ?? '—'} acres
              </dd>
            </div>
            <div className="flex flex-col gap-0.5 py-2">
              <dt className="text-muted-foreground">
                {STRINGS.pages.admin.jobsConfirmationLabel}
              </dt>
              <dd className="font-medium text-foreground">
                {job.farmer_confirmed_at
                  ? formatDateTime(job.farmer_confirmed_at)
                  : STRINGS.pages.admin.jobsAwaitingConfirmation}
              </dd>
            </div>
            {job.notes && (
              <div className="flex flex-col gap-0.5 py-2">
                <dt className="text-muted-foreground">
                  {STRINGS.pages.farmer.bookReviewNotes}
                </dt>
                <dd className="text-foreground">{job.notes}</dd>
              </div>
            )}
          </dl>

          {/* Photos */}
          <section className="space-y-2">
            <h3 className="font-semibold text-foreground">
              {STRINGS.pages.admin.jobsPhotoLabel}
            </h3>
            {photos.length === 0 ? (
              <p className="text-muted-foreground">{STRINGS.pages.admin.jobsNoPhoto}</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {photos.map((photo) => (
                  <a
                    key={photo.id}
                    href={photo.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="overflow-hidden rounded-md border border-border"
                  >
                    <img
                      src={photo.url}
                      alt={`Job ${job.id} ${photo.kind}`}
                      className="h-32 w-full object-cover"
                    />
                  </a>
                ))}
              </div>
            )}
          </section>

          {/* Fuel logs */}
          <section className="space-y-2">
            <h3 className="font-semibold text-foreground">
              {STRINGS.pages.admin.jobsFuelLabel} ({fuelLogs.length})
            </h3>
            {fuelLogs.length === 0 ? (
              <p className="text-muted-foreground">{STRINGS.pages.admin.jobsNoFuel}</p>
            ) : (
              <ul className="divide-y divide-border rounded-md border border-border">
                {fuelLogs.map((entry) => (
                  <li
                    key={entry.id}
                    className="flex items-center justify-between gap-2 px-3 py-2"
                  >
                    <div>
                      <p className="font-medium tabular-nums text-foreground">
                        {entry.litres} L
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatDateTime(entry.logged_at)}
                      </p>
                    </div>
                    <span className="tabular-nums text-muted-foreground">
                      {entry.cost ? formatInr(entry.cost) : '—'}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </aside>
    </div>
  )
}

export function AdminJobs() {
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | JobStatus>('all')
  const [page, setPage] = useState(1)
  const [selectedJob, setSelectedJob] = useState<Job | null>(null)

  const loadJobs = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const response = await listJobs({ limit: 200 })
      setJobs(response.items)
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    listJobs({ limit: 200 })
      .then((response) => {
        if (!cancelled) setJobs(response.items)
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

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return jobs
    return jobs.filter((job) => job.status === statusFilter)
  }, [jobs, statusFilter])

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  const safePage = Math.min(page, totalPages)
  const paginated = useMemo(
    () => filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE),
    [filtered, safePage],
  )

  return (
    <section className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {STRINGS.pages.admin.jobsTitle}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {STRINGS.pages.admin.jobsSubtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={statusFilter}
          onValueChange={(value) => {
            setStatusFilter(value as 'all' | JobStatus)
            setPage(1)
          }}
        >
          <SelectTrigger className="h-9 w-44">
            <SelectValue placeholder={STRINGS.pages.admin.allStatuses} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{STRINGS.pages.admin.allStatuses}</SelectItem>
            {JOB_STATUSES.map((status) => (
              <SelectItem key={status} value={status}>
                {STRINGS.statuses[status]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <Card>
        <CardContent className="pt-4">
          {loading ? (
            <LoadingSpinner className="py-12" />
          ) : error ? (
            <ErrorMessage error={error} onRetry={() => void loadJobs()} />
          ) : paginated.length === 0 ? (
            <EmptyState
              icon={Briefcase}
              title={STRINGS.pages.admin.jobsEmptyTitle}
              description={STRINGS.pages.admin.jobsEmptyDescription}
              className="py-10"
            />
          ) : (
            <>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>{STRINGS.pages.admin.pendingColId}</TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColFarmer}</TableHead>
                    <TableHead>{STRINGS.pages.admin.allocationMachineLabel}</TableHead>
                    <TableHead>{STRINGS.pages.admin.allocationOperatorLabel}</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.jobsHoursLabel}
                    </TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.jobsAcresLabel}
                    </TableHead>
                    <TableHead>{STRINGS.pages.admin.pendingColStatus}</TableHead>
                    <TableHead className="text-right">
                      {STRINGS.pages.admin.pendingColAction}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {paginated.map((job) => (
                    <TableRow key={job.id}>
                      <TableCell className="tabular-nums text-muted-foreground">
                        #{job.id}
                      </TableCell>
                      <TableCell className="font-medium">
                        {job.farmer_name ?? `Booking #${job.booking_id}`}
                      </TableCell>
                      <TableCell>{job.machine_name ?? '—'}</TableCell>
                      <TableCell className="text-muted-foreground">
                        {job.operator_name ?? STRINGS.pages.farmer.bookingNoOperator}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {job.hours_worked ?? '—'}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {job.area_acres ?? '—'}
                      </TableCell>
                      <TableCell>
                        <StatusBadge status={job.status} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedJob(job)}
                          className="h-8 gap-1"
                        >
                          <Eye className="size-3.5" aria-hidden="true" />
                          <span>{STRINGS.pages.admin.farmerViewDetails}</span>
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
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

      <JobDetailDrawer job={selectedJob} onClose={() => setSelectedJob(null)} />
    </section>
  )
}
