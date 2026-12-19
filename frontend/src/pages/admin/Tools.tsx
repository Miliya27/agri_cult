import { Hammer } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function AdminTools() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.admin.toolsTitle}
      emptyTitle={STRINGS.pages.admin.toolsEmptyTitle}
      emptyDescription={STRINGS.pages.admin.toolsEmptyDescription}
      icon={Hammer}
    />
  )
}
