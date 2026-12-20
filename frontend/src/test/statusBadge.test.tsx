import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StatusBadge } from '@/components/StatusBadge'
import { getStatusStyle, STATUS_STYLES, type AppStatus } from '@/lib/status'

describe('StatusBadge mapping', () => {
  it('renders every defined status with its expected label', () => {
    const statuses = Object.keys(STATUS_STYLES) as AppStatus[]
    for (const status of statuses) {
      const { unmount } = render(<StatusBadge status={status} />)
      expect(screen.getByText(STATUS_STYLES[status].label)).toBeInTheDocument()
      unmount()
    }
  })

  it('falls back gracefully for unknown statuses', () => {
    const style = getStatusStyle('custom_state')
    expect(style.label).toBe('custom state')
  })
})
