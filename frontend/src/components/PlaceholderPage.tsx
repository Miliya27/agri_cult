import type { LucideIcon } from 'lucide-react'
import { EmptyState } from '@/components/EmptyState'

interface PlaceholderPageProps {
  title: string
  emptyTitle: string
  emptyDescription: string
  icon?: LucideIcon
}

export function PlaceholderPage({
  title,
  emptyTitle,
  emptyDescription,
  icon,
}: PlaceholderPageProps) {
  return (
    <section className="space-y-5">
      <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
      <EmptyState
        title={emptyTitle}
        description={emptyDescription}
        icon={icon}
      />
    </section>
  )
}
