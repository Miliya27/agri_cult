import { Briefcase } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function OperatorJobs() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.operator.jobsTitle}
      emptyTitle={STRINGS.pages.operator.jobsEmptyTitle}
      emptyDescription={STRINGS.pages.operator.jobsEmptyDescription}
      icon={Briefcase}
    />
  )
}
