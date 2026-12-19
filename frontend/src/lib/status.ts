import { STRINGS } from '@/lib/strings'
import type { BookingStatus, InvoiceStatus, JobStatus, MachineStatus } from '@/types/api'

export type AppStatus = BookingStatus | JobStatus | InvoiceStatus | MachineStatus

export interface StatusStyle {
  label: string
  className: string
}

const NEUTRAL =
  'border-border bg-secondary text-secondary-foreground'
const GREEN_SOFT =
  'border-primary/25 bg-accent text-accent-foreground'
const GREEN_SOLID =
  'border-primary bg-primary text-primary-foreground'
const AMBER =
  'border-amber-300/80 bg-amber-50 text-amber-900 dark:border-amber-700/70 dark:bg-amber-950/60 dark:text-amber-200'
const RED =
  'border-destructive/30 bg-destructive/10 text-destructive'

export const STATUS_STYLES: Record<AppStatus, StatusStyle> = {
  // Booking statuses
  requested: { label: STRINGS.statuses.requested, className: AMBER },
  allocated: { label: STRINGS.statuses.allocated, className: GREEN_SOFT },
  cancelled: { label: STRINGS.statuses.cancelled, className: NEUTRAL },
  rejected: { label: STRINGS.statuses.rejected, className: RED },

  // Job statuses (plus shared in_progress, completed, confirmed)
  assigned: { label: STRINGS.statuses.assigned, className: NEUTRAL },
  in_progress: { label: STRINGS.statuses.in_progress, className: AMBER },
  completed: { label: STRINGS.statuses.completed, className: GREEN_SOFT },
  confirmed: { label: STRINGS.statuses.confirmed, className: GREEN_SOLID },
  disputed: { label: STRINGS.statuses.disputed, className: RED },

  // Invoice statuses
  unpaid: { label: STRINGS.statuses.unpaid, className: RED },
  partial: { label: STRINGS.statuses.partial, className: AMBER },
  paid: { label: STRINGS.statuses.paid, className: GREEN_SOLID },

  // Machine statuses
  available: { label: STRINGS.statuses.available, className: GREEN_SOFT },
  maintenance: { label: STRINGS.statuses.maintenance, className: AMBER },
  broken: { label: STRINGS.statuses.broken, className: RED },
  retired: { label: STRINGS.statuses.retired, className: NEUTRAL },
}

export function getStatusStyle(status: AppStatus): StatusStyle {
  return STATUS_STYLES[status]
}
