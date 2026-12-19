import { GitBranch } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function AdminAllocation() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.admin.allocationTitle}
      emptyTitle={STRINGS.pages.admin.allocationEmptyTitle}
      emptyDescription={STRINGS.pages.admin.allocationEmptyDescription}
      icon={GitBranch}
    />
  )
}
