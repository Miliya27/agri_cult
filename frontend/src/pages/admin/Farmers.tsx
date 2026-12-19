import { Users } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function AdminFarmers() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.admin.farmersTitle}
      emptyTitle={STRINGS.pages.admin.farmersEmptyTitle}
      emptyDescription={STRINGS.pages.admin.farmersEmptyDescription}
      icon={Users}
    />
  )
}
