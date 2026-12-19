import { ClipboardList } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function FarmerBookings() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.farmer.bookingsTitle}
      emptyTitle={STRINGS.pages.farmer.bookingsEmptyTitle}
      emptyDescription={STRINGS.pages.farmer.bookingsEmptyDescription}
      icon={ClipboardList}
    />
  )
}
