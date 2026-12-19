import { AlertCircle } from 'lucide-react'
import { getApiErrorCode, getApiErrorMessage } from '@/api/client'
import { Button } from '@/components/ui/button'
import { STRINGS } from '@/lib/strings'
import { cn } from '@/lib/utils'

interface ErrorMessageProps {
  message?: string
  error?: unknown
  code?: string
  onRetry?: () => void
  className?: string
}

export function ErrorMessage({
  message,
  error,
  code,
  onRetry,
  className,
}: ErrorMessageProps) {
  const resolvedMessage = message ?? getApiErrorMessage(error)
  const resolvedCode = code ?? (error ? getApiErrorCode(error) : undefined)

  return (
    <div
      role="alert"
      className={cn(
        'flex flex-col gap-3 rounded-lg border border-destructive/30 bg-destructive/10 px-4 py-3 text-sm text-destructive sm:flex-row sm:items-center sm:justify-between',
        className,
      )}
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
        <div className="space-y-0.5">
          <p className="font-medium">{resolvedMessage}</p>
          {resolvedCode && (
            <p className="text-xs opacity-80">
              {STRINGS.common.errorPrefix}: {resolvedCode}
            </p>
          )}
        </div>
      </div>
      {onRetry && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onRetry}
          className="h-9 shrink-0 border-destructive/30 bg-card text-foreground hover:bg-muted"
        >
          {STRINGS.common.retry}
        </Button>
      )}
    </div>
  )
}
