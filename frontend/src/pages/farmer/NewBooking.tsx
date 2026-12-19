import { CalendarPlus } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function FarmerNewBooking() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.farmer.bookTitle}
      emptyTitle={STRINGS.pages.farmer.bookEmptyTitle}
      emptyDescription={STRINGS.pages.farmer.bookEmptyDescription}
      icon={CalendarPlus}
    />
  )
}
