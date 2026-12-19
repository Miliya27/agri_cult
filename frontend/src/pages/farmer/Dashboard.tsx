import { Home } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function FarmerDashboard() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.farmer.homeTitle}
      emptyTitle={STRINGS.pages.farmer.homeEmptyTitle}
      emptyDescription={STRINGS.pages.farmer.homeEmptyDescription}
      icon={Home}
    />
  )
}
