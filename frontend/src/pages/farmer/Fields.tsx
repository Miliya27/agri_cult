import { MapPin } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function FarmerFields() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.farmer.fieldsTitle}
      emptyTitle={STRINGS.pages.farmer.fieldsEmptyTitle}
      emptyDescription={STRINGS.pages.farmer.fieldsEmptyDescription}
      icon={MapPin}
    />
  )
}
