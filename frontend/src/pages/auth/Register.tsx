import { Eye, EyeOff, Loader2 } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { listVillages } from '@/api/auth'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useAuth } from '@/context/AuthContext'
import {
  sanitizePhoneInput,
  validateRegisterForm,
  type RegisterFormErrors,
} from '@/lib/auth-validation'
import { getRoleHomePath } from '@/lib/routes'
import { STRINGS } from '@/lib/strings'
import type { Village } from '@/types/api'

export function Register() {
  const { register, user, isAuthenticated, isLoading } = useAuth()
  const navigate = useNavigate()

  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [villageId, setVillageId] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  const [villages, setVillages] = useState<Village[]>([])
  const [villagesLoading, setVillagesLoading] = useState(true)
  const [villagesError, setVillagesError] = useState<string | null>(null)

  const [errors, setErrors] = useState<RegisterFormErrors>({})
  const [apiError, setApiError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const loadVillages = useCallback(async () => {
    setVillagesLoading(true)
    setVillagesError(null)
    try {
      const response = await listVillages()
      setVillages(response.items)
    } catch (error) {
      setVillagesError(getApiErrorMessage(error, STRINGS.auth.villageLoadError))
    } finally {
      setVillagesLoading(false)
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    listVillages()
      .then((response) => {
        if (!cancelled) {
          setVillages(response.items)
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          setVillagesError(getApiErrorMessage(error, STRINGS.auth.villageLoadError))
        }
      })
      .finally(() => {
        if (!cancelled) {
          setVillagesLoading(false)
        }
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (!isLoading && isAuthenticated && user) {
    return <Navigate to={getRoleHomePath(user.role)} replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setApiError(null)

    const validationErrors = validateRegisterForm(name, phone, password, villageId)
    setErrors(validationErrors)
    if (Object.keys(validationErrors).length > 0) {
      return
    }

    setSubmitting(true)
    try {
      const trimmedPhone = phone.trim()
      await register({
        name: name.trim(),
        phone: trimmedPhone,
        password,
        village_id: Number(villageId),
      })
      toast.success(STRINGS.auth.registeredSuccess)
      navigate('/login', {
        replace: true,
        state: { registered: true, phone: trimmedPhone },
      })
    } catch (error) {
      setApiError(getApiErrorMessage(error, STRINGS.auth.registerFallbackError))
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
          <CardTitle className="text-xl">{STRINGS.auth.registerTitle}</CardTitle>
          <CardDescription>{STRINGS.auth.registerSubtitle}</CardDescription>
        </CardHeader>

        <form onSubmit={handleSubmit} noValidate>
          <CardContent className="space-y-5">
            {apiError && (
              <div
                role="alert"
                className="rounded-md border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-sm text-destructive"
              >
                {apiError}
              </div>
            )}

            <FieldGroup>
              <Field data-invalid={Boolean(errors.name)}>
                <FieldLabel htmlFor="register-name">{STRINGS.auth.nameLabel}</FieldLabel>
                <Input
                  id="register-name"
                  type="text"
                  autoComplete="name"
                  placeholder={STRINGS.auth.namePlaceholder}
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value)
                    if (errors.name) {
                      setErrors((prev) => ({ ...prev, name: undefined }))
                    }
                  }}
                  aria-invalid={Boolean(errors.name)}
                  disabled={submitting}
                  className="h-11 text-base"
                />
                {errors.name && <FieldError>{errors.name}</FieldError>}
              </Field>

              <Field data-invalid={Boolean(errors.phone)}>
                <FieldLabel htmlFor="register-phone">{STRINGS.auth.phoneLabel}</FieldLabel>
                <Input
                  id="register-phone"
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

              <Field data-invalid={Boolean(errors.villageId)}>
                <FieldLabel htmlFor="register-village">{STRINGS.auth.villageLabel}</FieldLabel>
                {villagesError ? (
                  <div className="space-y-2 rounded-md border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-sm text-destructive">
                    <p>{villagesError}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void loadVillages()}
                    >
                      {STRINGS.common.retry}
                    </Button>
                  </div>
                ) : (
                  <Select
                    value={villageId}
                    onValueChange={(value) => {
                      setVillageId(value)
                      if (errors.villageId) {
                        setErrors((prev) => ({ ...prev, villageId: undefined }))
                      }
                    }}
                    disabled={submitting || villagesLoading}
                  >
                    <SelectTrigger
                      id="register-village"
                      aria-invalid={Boolean(errors.villageId)}
                      className="h-11 w-full text-base"
                    >
                      <SelectValue
                        placeholder={
                          villagesLoading
                            ? STRINGS.auth.villageLoading
                            : STRINGS.auth.villagePlaceholder
                        }
                      />
                    </SelectTrigger>
                    <SelectContent>
                      {villages.map((village) => (
                        <SelectItem key={village.id} value={String(village.id)}>
                          {village.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
                {errors.villageId && <FieldError>{errors.villageId}</FieldError>}
              </Field>

              <Field data-invalid={Boolean(errors.password)}>
                <FieldLabel htmlFor="register-password">{STRINGS.auth.passwordLabel}</FieldLabel>
                <div className="relative">
                  <Input
                    id="register-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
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

            <Button
              type="submit"
              disabled={submitting || villagesLoading}
              className="h-11 w-full text-base"
            >
              {submitting ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  {STRINGS.auth.registeringButton}
                </>
              ) : (
                STRINGS.auth.registerButton
              )}
            </Button>
          </CardContent>
        </form>

        <CardFooter className="justify-center border-t pt-4">
          <p className="text-sm text-muted-foreground">
            {STRINGS.auth.hasAccountPrompt}{' '}
            <Link
              to="/login"
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              {STRINGS.auth.backToLoginLink}
            </Link>
          </p>
        </CardFooter>
      </Card>
    </main>
  )
}
