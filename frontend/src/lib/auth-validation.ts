import { STRINGS } from '@/lib/strings'

export interface LoginFormErrors {
  phone?: string
  password?: string
}

export interface RegisterFormErrors {
  name?: string
  phone?: string
  password?: string
  villageId?: string
}

const TEN_DIGIT_PHONE_REGEX = /^\d{10}$/
const MIN_PASSWORD_LENGTH = 8

export function sanitizePhoneInput(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, 10)
}

export function validateLoginForm(phone: string, password: string): LoginFormErrors {
  const errors: LoginFormErrors = {}
  const trimmedPhone = phone.trim()

  if (!trimmedPhone) {
    errors.phone = STRINGS.validation.phoneRequired
  } else if (!TEN_DIGIT_PHONE_REGEX.test(trimmedPhone)) {
    errors.phone = STRINGS.validation.phoneInvalid
  }

  if (!password) {
    errors.password = STRINGS.validation.passwordRequired
  } else if (password.length < MIN_PASSWORD_LENGTH) {
    errors.password = STRINGS.validation.passwordMinLength
  }

  return errors
}

export function validateRegisterForm(
  name: string,
  phone: string,
  password: string,
  villageId: string,
): RegisterFormErrors {
  const errors: RegisterFormErrors = validateLoginForm(phone, password)

  if (!name.trim()) {
    errors.name = STRINGS.validation.nameRequired
  }

  if (!villageId || !Number.isInteger(Number(villageId)) || Number(villageId) <= 0) {
    errors.villageId = STRINGS.validation.villageRequired
  }

  return errors
}
