import { Receipt } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function AdminBilling() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.admin.billingTitle}
      emptyTitle={STRINGS.pages.admin.billingEmptyTitle}
      emptyDescription={STRINGS.pages.admin.billingEmptyDescription}
      icon={Receipt}
    />
  )
}
