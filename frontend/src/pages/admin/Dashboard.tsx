import { LayoutDashboard } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function AdminDashboard() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.admin.dashboardTitle}
      emptyTitle={STRINGS.pages.admin.dashboardEmptyTitle}
      emptyDescription={STRINGS.pages.admin.dashboardEmptyDescription}
      icon={LayoutDashboard}
    />
  )
}
