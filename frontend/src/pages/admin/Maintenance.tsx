import { Wrench } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function AdminMaintenance() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.admin.maintenanceTitle}
      emptyTitle={STRINGS.pages.admin.maintenanceEmptyTitle}
      emptyDescription={STRINGS.pages.admin.maintenanceEmptyDescription}
      icon={Wrench}
    />
  )
}
