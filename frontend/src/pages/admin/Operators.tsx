import { HardHat } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function AdminOperators() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.admin.operatorsTitle}
      emptyTitle={STRINGS.pages.admin.operatorsEmptyTitle}
      emptyDescription={STRINGS.pages.admin.operatorsEmptyDescription}
      icon={HardHat}
    />
  )
}
