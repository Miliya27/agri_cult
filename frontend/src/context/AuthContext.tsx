import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { getMe, login as loginApi, register as registerApi } from '@/api/auth'
import { TOKEN_STORAGE_KEY } from '@/api/client'
import type {
  AuthUser,
  LoginRequest,
  RegisterRequest,
  RegisterResponse,
} from '@/types/api'

interface AuthContextValue {
  token: string | null
  user: AuthUser | null
  isLoading: boolean
  isAuthenticated: boolean
  login: (payload: LoginRequest) => Promise<AuthUser>
  register: (payload: RegisterRequest) => Promise<RegisterResponse>
  logout: () => void
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() =>
    localStorage.getItem(TOKEN_STORAGE_KEY),
  )
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(() =>
    Boolean(localStorage.getItem(TOKEN_STORAGE_KEY)),
  )
  // Avoid re-calling /auth/me right after login() already populated user.
  const hydratedTokenRef = useRef<string | null>(null)

  useEffect(() => {
    if (!token || hydratedTokenRef.current === token) {
      return
    }

    let cancelled = false

    getMe()
      .then((currentUser) => {
        if (!cancelled) {
          hydratedTokenRef.current = token
          setUser(currentUser)
        }
      })
      .catch(() => {
        if (!cancelled) {
          hydratedTokenRef.current = null
          localStorage.removeItem(TOKEN_STORAGE_KEY)
          setToken(null)
          setUser(null)
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoading(false)
        }
      })

    return () => {
      cancelled = true
    }
  }, [token])

  const login = useCallback(async (payload: LoginRequest): Promise<AuthUser> => {
    const response = await loginApi(payload)
    localStorage.setItem(TOKEN_STORAGE_KEY, response.access_token)
    hydratedTokenRef.current = response.access_token

    // POST /auth/login returns { id, name, role } only; hydrate farmer_id/operator_id via /auth/me.
    let resolvedUser: AuthUser = response.user
    try {
      resolvedUser = await getMe()
    } catch {
      resolvedUser = response.user
    }

    setToken(response.access_token)
    setUser(resolvedUser)
    setIsLoading(false)
    return resolvedUser
  }, [])

  const register = useCallback(
    async (payload: RegisterRequest): Promise<RegisterResponse> => {
      return registerApi(payload)
    },
    [],
  )

  const logout = useCallback(() => {
    hydratedTokenRef.current = null
    localStorage.removeItem(TOKEN_STORAGE_KEY)
    setToken(null)
    setUser(null)
    setIsLoading(false)
  }, [])

  const value = useMemo<AuthContextValue>(
    () => ({
      token,
      user,
      isLoading,
      isAuthenticated: Boolean(token && user),
      login,
      register,
      logout,
    }),
    [token, user, isLoading, login, register, logout],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}
