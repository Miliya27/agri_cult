import { Tractor } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function AdminMachines() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.admin.machinesTitle}
      emptyTitle={STRINGS.pages.admin.machinesEmptyTitle}
      emptyDescription={STRINGS.pages.admin.machinesEmptyDescription}
      icon={Tractor}
    />
  )
}
