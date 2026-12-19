import {
  CalendarPlus,
  ClipboardList,
  Home,
  LogOut,
  MapPin,
  Receipt,
  User,
  type LucideIcon,
} from 'lucide-react'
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

const FARMER_NAV: NavItem[] = [
  { to: '/farmer', label: STRINGS.nav.farmer.home, icon: Home, end: true },
  { to: '/farmer/fields', label: STRINGS.nav.farmer.fields, icon: MapPin },
  { to: '/farmer/book', label: STRINGS.nav.farmer.book, icon: CalendarPlus },
  { to: '/farmer/bookings', label: STRINGS.nav.farmer.bookings, icon: ClipboardList },
  { to: '/farmer/dues', label: STRINGS.nav.farmer.dues, icon: Receipt },
]

const FARMER_DESKTOP_EXTRA_NAV: NavItem = {
  to: '/farmer/equipment',
  label: STRINGS.nav.farmer.equipment,
  icon: MapPin,
}

export function FarmerLayout() {
  const { user, logout } = useAuth()
  const desktopNav = [
    FARMER_NAV[0],
    FARMER_NAV[1],
    FARMER_DESKTOP_EXTRA_NAV,
    ...FARMER_NAV.slice(2),
  ]

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-20 border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <NavLink
              to="/farmer"
              end
              className="text-lg font-semibold tracking-tight text-foreground"
            >
              {STRINGS.brand.name}
            </NavLink>

            <nav aria-label={STRINGS.common.mainNav} className="hidden items-center gap-1 md:flex">
              {desktopNav.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                      isActive
                        ? 'bg-accent text-accent-foreground'
                        : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <NavLink
              to="/farmer/profile"
              aria-label={STRINGS.nav.farmer.profile}
              className={({ isActive }) =>
                cn(
                  'inline-flex h-9 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-accent text-accent-foreground'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                )
              }
            >
              <User className="size-4" aria-hidden="true" />
              <span className="hidden sm:inline">
                {user?.name ?? STRINGS.nav.farmer.profile}
              </span>
            </NavLink>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={logout}
              className="h-9 gap-1.5"
            >
              <LogOut className="size-4" aria-hidden="true" />
              <span>{STRINGS.common.signOut}</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-6 pb-24 sm:px-6 md:pb-10">
        <Outlet />
      </main>

      <nav
        aria-label={STRINGS.common.mainNav}
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card md:hidden"
      >
        <div className="grid grid-cols-5">
          {FARMER_NAV.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                cn(
                  'flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] font-medium transition-colors',
                  isActive
                    ? 'text-primary'
                    : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              <Icon className="size-5" aria-hidden="true" />
              <span>{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  )
}
