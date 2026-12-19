import { Badge } from '@/components/ui/badge'
import { getStatusStyle, type AppStatus } from '@/lib/status'
import { cn } from '@/lib/utils'

interface StatusBadgeProps {
  status: AppStatus
  className?: string
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const { label, className: statusClassName } = getStatusStyle(status)

  return (
    <Badge
      variant="outline"
      className={cn('font-medium whitespace-nowrap', statusClassName, className)}
    >
      {label}
    </Badge>
  )
}
