import { CalendarDays } from 'lucide-react'
import { PlaceholderPage } from '@/components/PlaceholderPage'
import { STRINGS } from '@/lib/strings'

export function AdminSchedule() {
  return (
    <PlaceholderPage
      title={STRINGS.pages.admin.scheduleTitle}
      emptyTitle={STRINGS.pages.admin.scheduleEmptyTitle}
      emptyDescription={STRINGS.pages.admin.scheduleEmptyDescription}
      icon={CalendarDays}
    />
  )
}
