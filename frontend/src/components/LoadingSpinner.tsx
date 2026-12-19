import { Loader2 } from 'lucide-react'
import { STRINGS } from '@/lib/strings'
import { cn } from '@/lib/utils'

interface LoadingSpinnerProps {
  label?: string
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const SIZE_CLASSES = {
  sm: 'size-4',
  md: 'size-5',
  lg: 'size-7',
} as const

export function LoadingSpinner({
  label = STRINGS.common.loading,
  size = 'md',
  className,
}: LoadingSpinnerProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        'flex items-center justify-center gap-2 text-sm text-muted-foreground',
        className,
      )}
    >
      <Loader2
        className={cn('animate-spin text-primary', SIZE_CLASSES[size])}
        aria-hidden="true"
      />
      {label && <span>{label}</span>}
    </div>
  )
}
