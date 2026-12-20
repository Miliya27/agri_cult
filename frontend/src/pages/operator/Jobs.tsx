import {
  Briefcase,
  ChevronRight,
  Clock,
  ExternalLink,
  MapPin,
  Tractor,
} from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { listVillages } from '@/api/auth'
import { listBookings } from '@/api/bookings'
import { isNetworkError } from '@/api/client'
import { listJobs } from '@/api/jobs'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { StatusBadge } from '@/components/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/card'
import {
  buildMapsUrl,
  formatDateTime,
  formatTime,
  getCropLabel,
  isToday,
} from '@/lib/format'
import { STRINGS } from '@/lib/strings'
import type { Booking, Job, Village } from '@/types/api'

function enrichOperatorJobs(
  jobs: Job[],
  bookings: Booking[],
  villages: Village[],
): Job[] {
  const bookingMap = new Map(bookings.map((booking) => [booking.id, booking]))
  const villageMap = new Map(villages.map((village) => [village.id, village]))

  return jobs.map((job) => {
    const booking = bookingMap.get(job.booking_id)
    const village =
      booking?.village_id !== undefined ? villageMap.get(booking.village_id) : undefined
    return {
      ...job,
      machine_name: job.machine_name ?? booking?.machine_type,
      village_name: job.village_name ?? booking?.village_name ?? village?.name,
      field_latitude: job.field_latitude ?? village?.latitude ?? null,
      field_longitude: job.field_longitude ?? village?.longitude ?? null,
      scheduled_start: job.scheduled_start ?? booking?.requested_start ?? null,
      field_area_acres: job.field_area_acres ?? booking?.estimated_quantity ?? null,
    }
  })
}

const STATUS_PRIORITY: Record<Job['status'], number> = {
  in_progress: 0,
  assigned: 1,
  disputed: 2,
  completed: 3,
  confirmed: 4,
}

function getJobTimestamp(job: Job): string | null {
  return job.scheduled_start ?? job.started_at ?? job.completed_at
}

function sortOperatorJobs(jobs: Job[]): Job[] {
  return [...jobs].sort((a, b) => {
    const aToday = isToday(getJobTimestamp(a)) ? 0 : 1
    const bToday = isToday(getJobTimestamp(b)) ? 0 : 1
    if (aToday !== bToday) return aToday - bToday

    const statusDiff = STATUS_PRIORITY[a.status] - STATUS_PRIORITY[b.status]
    if (statusDiff !== 0) return statusDiff

    const aTime = Date.parse(getJobTimestamp(a) ?? '')
    const bTime = Date.parse(getJobTimestamp(b) ?? '')
    if (!Number.isNaN(aTime) && !Number.isNaN(bTime)) {
      return aTime - bTime
    }
    return b.id - a.id
  })
}

interface JobCardProps {
  job: Job
  onOpen: (id: number) => void
}

function JobCard({ job, onOpen }: JobCardProps) {
  const timestamp = getJobTimestamp(job)
  const mapsUrl = buildMapsUrl(job.field_latitude, job.field_longitude, job.village_name)
  const displayAcres = job.field_area_acres ?? job.area_acres

  return (
    <Card className="overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              {STRINGS.pages.operator.jobIdPrefix}
              {job.id}
            </p>
            <h2 className="truncate text-lg font-semibold text-foreground">
              {job.farmer_name ?? `Booking #${job.booking_id}`}
            </h2>
          </div>
          <StatusBadge status={job.status} />
        </div>
      </CardHeader>

      <CardContent className="space-y-2.5 text-sm">
        <div className="flex items-start gap-2 text-foreground">
          <MapPin className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <span>
            {[job.village_name, job.field_name].filter(Boolean).join(' · ') || '—'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground">
          {displayAcres && (
            <span className="font-medium tabular-nums text-foreground">
              {displayAcres} {STRINGS.pages.operator.acresUnit}
            </span>
          )}
          {job.crop_type && <span>{getCropLabel(job.crop_type)}</span>}
        </div>

        {job.machine_name && (
          <div className="flex items-center gap-2 text-foreground">
            <Tractor className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span>{job.machine_name}</span>
          </div>
        )}

        {timestamp && (
          <div className="flex items-center gap-2 text-muted-foreground">
            <Clock className="size-4 shrink-0" aria-hidden="true" />
            <span>
              {isToday(timestamp) ? formatTime(timestamp) : formatDateTime(timestamp)}
            </span>
          </div>
        )}
      </CardContent>

      <CardFooter className="flex flex-col gap-2 border-t pt-3 sm:flex-row">
        {mapsUrl && (
          <Button
            asChild
            variant="outline"
            className="h-12 w-full gap-2 text-base sm:flex-1"
          >
            <a href={mapsUrl} target="_blank" rel="noopener noreferrer">
              <ExternalLink className="size-4" aria-hidden="true" />
              <span>{STRINGS.pages.operator.openInMaps}</span>
            </a>
          </Button>
        )}

        <Button
          type="button"
          onClick={() => onOpen(job.id)}
          className="h-12 w-full gap-1.5 text-base sm:flex-1"
        >
          <span>{STRINGS.pages.operator.openJobAction}</span>
          <ChevronRight className="size-4" aria-hidden="true" />
        </Button>
      </CardFooter>
    </Card>
  )
}

export function OperatorJobs() {
  const navigate = useNavigate()
  const [jobs, setJobs] = useState<Job[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<unknown>(null)

  const loadJobs = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [jobsRes, bookingsRes, villagesRes] = await Promise.all([
        listJobs({ limit: 100 }),
        listBookings({ limit: 100 }).catch(() => ({ items: [], total: 0 })),
        listVillages().catch(() => ({ items: [], total: 0 })),
      ])
      setJobs(enrichOperatorJobs(jobsRes.items, bookingsRes.items, villagesRes.items))
    } catch (err) {
      setError(err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      listJobs({ limit: 100 }),
      listBookings({ limit: 100 }).catch(() => ({ items: [], total: 0 })),
      listVillages().catch(() => ({ items: [], total: 0 })),
    ])
      .then(([jobsRes, bookingsRes, villagesRes]) => {
        if (!cancelled) {
          setJobs(enrichOperatorJobs(jobsRes.items, bookingsRes.items, villagesRes.items))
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

  const { todayJobs, otherJobs } = useMemo(() => {
    const sorted = sortOperatorJobs(jobs)
    const today: Job[] = []
    const other: Job[] = []
    for (const job of sorted) {
      if (isToday(getJobTimestamp(job))) {
        today.push(job)
      } else {
        other.push(job)
      }
    }
    return { todayJobs: today, otherJobs: other }
  }, [jobs])

  const openJob = (id: number) => navigate(`/operator/jobs/${id}`)

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {STRINGS.pages.operator.jobsTitle}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {STRINGS.pages.operator.jobsSubtitle}
        </p>
      </div>

      {loading ? (
        <LoadingSpinner className="py-16" />
      ) : error ? (
        <ErrorMessage
          error={error}
          message={
            isNetworkError(error) ? STRINGS.pages.operator.offlineLoadError : undefined
          }
          onRetry={() => void loadJobs()}
        />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={Briefcase}
          title={STRINGS.pages.operator.jobsEmptyTitle}
          description={STRINGS.pages.operator.jobsEmptyDescription}
        />
      ) : (
        <div className="space-y-6">
          {todayJobs.length > 0 && (
            <div className="space-y-3">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                {STRINGS.pages.operator.jobsTodayHeading} ({todayJobs.length})
              </h2>
              <div className="space-y-4">
                {todayJobs.map((job) => (
                  <JobCard key={job.id} job={job} onOpen={openJob} />
                ))}
              </div>
            </div>
          )}

          {otherJobs.length > 0 && (
            <div className="space-y-3">
              {todayJobs.length > 0 && (
                <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                  {STRINGS.pages.operator.jobsOtherHeading} ({otherJobs.length})
                </h2>
              )}
              <div className="space-y-4">
                {otherJobs.map((job) => (
                  <JobCard key={job.id} job={job} onOpen={openJob} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  )
}
