import { Briefcase } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function AdminJobs() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.admin.jobsTitle}
      emptyTitle={STRINGS.pages.admin.jobsEmptyTitle}
      emptyDescription={STRINGS.pages.admin.jobsEmptyDescription}
      icon={Briefcase}
    />
  )
}
