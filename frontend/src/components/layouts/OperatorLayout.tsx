import { LogOut } from 'lucide-react'
import { NavLink, Outlet } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useAuth } from '@/context/AuthContext'
import { STRINGS } from '@/lib/strings'

export function OperatorLayout() {
  const { user, logout } = useAuth()

  return (
    <div className="flex min-h-screen flex-col bg-background">
      <header className="sticky top-0 z-20 border-b border-border bg-card">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <NavLink
              to="/operator"
              end
              className="text-lg font-semibold tracking-tight text-foreground"
            >
              {STRINGS.brand.name}
            </NavLink>
            <span className="rounded-md bg-secondary px-2 py-0.5 text-xs font-medium text-secondary-foreground">
              {STRINGS.roles.operator}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {user && (
              <span className="hidden text-sm text-muted-foreground sm:inline">
                {user.name}
              </span>
            )}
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

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-6 sm:px-6">
        <Outlet />
      </main>
    </div>
  )
}
