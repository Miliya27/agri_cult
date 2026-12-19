import { ClipboardList } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function AdminBookings() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.admin.bookingsTitle}
      emptyTitle={STRINGS.pages.admin.bookingsEmptyTitle}
      emptyDescription={STRINGS.pages.admin.bookingsEmptyDescription}
      icon={ClipboardList}
    />
  )
}
