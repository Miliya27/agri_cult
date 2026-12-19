import {
  Briefcase,
  CalendarDays,
  ClipboardList,
  GitBranch,
  HardHat,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Tractor,
  Users,
  Wrench,
  X,
  Hammer,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Outlet } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { STRINGS } from '@/lib/strings'
import { cn } from '@/lib/utils'

interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  end?: boolean
}

const ADMIN_NAV: NavItem[] = [
  { to: '/admin', label: STRINGS.nav.admin.dashboard, icon: LayoutDashboard, end: true },
  { to: '/admin/bookings', label: STRINGS.nav.admin.bookings, icon: ClipboardList },
  { to: '/admin/allocation', label: STRINGS.nav.admin.allocation, icon: GitBranch },
  { to: '/admin/schedule', label: STRINGS.nav.admin.schedule, icon: CalendarDays },
  { to: '/admin/jobs', label: STRINGS.nav.admin.jobs, icon: Briefcase },
  { to: '/admin/billing', label: STRINGS.nav.admin.billing, icon: Receipt },
  { to: '/admin/farmers', label: STRINGS.nav.admin.farmers, icon: Users },
  { to: '/admin/machines', label: STRINGS.nav.admin.machines, icon: Tractor },
  { to: '/admin/operators', label: STRINGS.nav.admin.operators, icon: HardHat },
  { to: '/admin/maintenance', label: STRINGS.nav.admin.maintenance, icon: Wrench },
  { to: '/admin/tools', label: STRINGS.nav.admin.tools, icon: Hammer },
]

interface SidebarContentProps {
  onNavigate?: () => void
}

function SidebarContent({ onNavigate }: SidebarContentProps) {
  const { user, logout } = useAuth()

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex h-14 items-center justify-between border-b border-sidebar-border px-4">
        <div className="flex items-center gap-2">
          <NavLink
            to="/admin"
            end
            onClick={onNavigate}
            className="text-lg font-semibold tracking-tight text-foreground"
          >
            {STRINGS.brand.name}
          </NavLink>
          <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
            {STRINGS.roles.admin}
          </span>
        </div>
        {onNavigate && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onNavigate}
            aria-label={STRINGS.common.closeMenu}
            className="size-9 md:hidden"
          >
            <X className="size-5" aria-hidden="true" />
          </Button>
        )}
      </div>

      <nav aria-label={STRINGS.common.mainNav} className="flex-1 space-y-1 overflow-y-auto p-3">
        {ADMIN_NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex h-10 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-sidebar-accent text-sidebar-accent-foreground'
                  : 'text-muted-foreground hover:bg-muted hover:text-foreground',
              )
            }
          >
            <Icon className="size-4 shrink-0" aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>

      <div className="border-t border-sidebar-border p-3">
        {user && (
          <p className="mb-2 truncate px-1 text-xs text-muted-foreground">
            {user.name}
          </p>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={logout}
          className="h-9 w-full justify-start gap-2"
        >
          <LogOut className="size-4" aria-hidden="true" />
          <span>{STRINGS.common.signOut}</span>
        </Button>
      </div>
    </div>
  )
}

export function AdminLayout() {
  const [drawerOpen, setDrawerOpen] = useState(false)

  useEffect(() => {
    if (!drawerOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDrawerOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [drawerOpen])

  return (
    <div className="flex min-h-screen bg-background">
      {/* Desktop sidebar */}
      <aside className="hidden md:fixed md:inset-y-0 md:left-0 md:flex md:w-60 md:flex-col md:border-r md:border-sidebar-border">
        <SidebarContent />
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 flex md:hidden"
          role="dialog"
          aria-modal="true"
          aria-label={STRINGS.common.mainNav}
        >
          <div
            className="fixed inset-0 bg-black/40"
            onClick={() => setDrawerOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-50 flex w-64 max-w-[80vw] flex-col border-r border-sidebar-border">
            <SidebarContent onNavigate={() => setDrawerOpen(false)} />
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col md:pl-60">
        {/* Mobile top bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-border bg-card px-4 md:hidden">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => setDrawerOpen(true)}
            aria-label={STRINGS.common.openMenu}
            className="size-10"
          >
            <Menu className="size-5" aria-hidden="true" />
          </Button>
          <span className="text-lg font-semibold tracking-tight text-foreground">
            {STRINGS.brand.name}
          </span>
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
