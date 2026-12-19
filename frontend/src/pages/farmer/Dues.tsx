import { Receipt } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function FarmerDues() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.farmer.duesTitle}
      emptyTitle={STRINGS.pages.farmer.duesEmptyTitle}
      emptyDescription={STRINGS.pages.farmer.duesEmptyDescription}
      icon={Receipt}
    />
  )
}
