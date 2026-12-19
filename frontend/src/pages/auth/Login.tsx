import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { getApiErrorMessage } from '@/api/client'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/context/AuthContext'
import {
  sanitizePhoneInput,
  validateLoginForm,
  type LoginFormErrors,
} from '@/lib/auth-validation'
import { getRoleHomePath } from '@/lib/routes'
import { STRINGS } from '@/lib/strings'

interface LoginLocationState {
  registered?: boolean
  phone?: string
}

export function Login() {
  const { login, user, isAuthenticated, isLoading } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const locationState = (location.state as LoginLocationState | null) ?? null

  const [phone, setPhone] = useState(locationState?.phone ?? '')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [errors, setErrors] = useState<LoginFormErrors>({})
  const [apiError, setApiError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!isLoading && isAuthenticated && user) {
    return <Navigate to={getRoleHomePath(user.role)} replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setApiError(null)

    const validationErrors = validateLoginForm(phone, password)
    setErrors(validationErrors)
    if (Object.keys(validationErrors).length > 0) {
      return
    }

    setSubmitting(true)
    try {
      const signedInUser = await login({ phone: phone.trim(), password })
      navigate(getRoleHomePath(signedInUser.role), { replace: true })
    } catch (error) {
      setApiError(getApiErrorMessage(error, STRINGS.auth.loginFallbackError))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-background px-4 py-8 sm:px-6">
      <div className="mb-6 text-center">
        <p className="text-2xl font-semibold tracking-tight text-foreground">
          {STRINGS.brand.name}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">{STRINGS.brand.tagline}</p>
      </div>

      <Card className="w-full max-w-md">
        <CardHeader className="space-y-1">
          <CardTitle className="text-xl">{STRINGS.auth.loginTitle}</CardTitle>
          <CardDescription>{STRINGS.auth.loginSubtitle}</CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit} noValidate>
          <CardContent className="space-y-5">
            {locationState?.registered && (
              <div
                role="status"
                className="rounded-md border border-primary/30 bg-accent px-3.5 py-3 text-sm text-accent-foreground"
              >
                {STRINGS.auth.registeredSuccess}
              </div>
            )}

            {apiError && (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-sm text-destructive"
              >
                {apiError}
              </div>
            )}

            <FieldGroup>
              <Field data-invalid={Boolean(errors.phone)}>
                <FieldLabel htmlFor="login-phone">{STRINGS.auth.phoneLabel}</FieldLabel>
                <Input
                  id="login-phone"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel"
                  maxLength={10}
                  placeholder={STRINGS.auth.phonePlaceholder}
                  value={phone}
                  onChange={(event) => {
                    setPhone(sanitizePhoneInput(event.target.value))
                    if (errors.phone) {
                      setErrors((prev) => ({ ...prev, phone: undefined }))
                    }
                  }}
                  aria-invalid={Boolean(errors.phone)}
                  disabled={submitting}
                  className="h-11 text-base"
                />
                {errors.phone && <FieldError>{errors.phone}</FieldError>}
              </Field>

              <Field data-invalid={Boolean(errors.password)}>
                <FieldLabel htmlFor="login-password">{STRINGS.auth.passwordLabel}</FieldLabel>
                <div className="relative">
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder={STRINGS.auth.passwordPlaceholder}
                    value={password}
                    onChange={(event) => {
                      setPassword(event.target.value)
                      if (errors.password) {
                        setErrors((prev) => ({ ...prev, password: undefined }))
                      }
                    }}
                    aria-invalid={Boolean(errors.password)}
                    disabled={submitting}
                    className="h-11 pr-12 text-base"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? STRINGS.auth.hidePassword : STRINGS.auth.showPassword
                    }
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
                {errors.password && <FieldError>{errors.password}</FieldError>}
              </Field>
            </FieldGroup>

            <Button type="submit" disabled={submitting} className="h-11 w-full text-base">
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  {STRINGS.auth.signingInButton}
                </>
              ) : (
                STRINGS.auth.signInButton
              )}
            </Button>
          </CardContent>
        </form>

        <CardFooter className="justify-center border-t pt-4">
          <p className="text-sm text-muted-foreground">
            {STRINGS.auth.noAccountPrompt}{' '}
            <Link
              to="/register"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {STRINGS.auth.createAccountLink}
            </Link>
          </p>
        </CardFooter>
      </Card>
    </main>
  )
}
