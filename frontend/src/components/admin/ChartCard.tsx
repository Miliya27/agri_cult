import type { ReactNode } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { ErrorMessage } from '@/components/ErrorMessage'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'

interface ChartCardProps {
  id: string
  title: string
  description?: string
  loading: boolean
  error: unknown
  isEmpty: boolean
  emptyTitle: string
  onRetry: () => void
  children: ReactNode
}

export function ChartCard({
  id,
  title,
  description,
  loading,
  error,
  isEmpty,
  emptyTitle,
  onRetry,
  children,
}: ChartCardProps) {
  const headingId = `${id}-title`

  return (
    <Card role="region" aria-labelledby={headingId}>
      <CardHeader className="pb-2">
        <CardTitle id={headingId} className="text-base font-semibold">
          {title}
        </CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>

      <CardContent>
        {loading ? (
          <LoadingSpinner className="h-64" />
        ) : error ? (
          <div className="flex h-64 items-center">
            <ErrorMessage error={error} onRetry={onRetry} className="w-full" />
          </div>
        ) : isEmpty ? (
          <EmptyState title={emptyTitle} className="h-64 py-6" />
        ) : (
          <div className="h-64 w-full" aria-label={title}>
            {children}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
