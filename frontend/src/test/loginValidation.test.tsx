import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { validateLoginForm } from '@/lib/auth-validation'
import { STRINGS } from '@/lib/strings'
import { Login } from '@/pages/auth/Login'

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    user: null,
    token: null,
    isAuthenticated: false,
    isLoading: false,
  }),
}))

describe('Login form validation', () => {
  it('validates phone and password rules', () => {
    expect(validateLoginForm('', '')).toEqual({
      phone: STRINGS.validation.phoneRequired,
      password: STRINGS.validation.passwordRequired,
    })

    expect(validateLoginForm('12345', 'short')).toEqual({
      phone: STRINGS.validation.phoneInvalid,
      password: STRINGS.validation.passwordMinLength,
    })

    expect(validateLoginForm('9876543210', 'Passw0rd!')).toEqual({})
  })

  it('shows inline validation errors on submit without valid credentials', async () => {
    const user = userEvent.setup()
    render(
      <MemoryRouter>
        <Login />
      </MemoryRouter>,
    )

    await user.click(screen.getByRole('button', { name: STRINGS.auth.signInButton }))
    expect(await screen.findByText(STRINGS.validation.phoneRequired)).toBeInTheDocument()
    expect(screen.getByText(STRINGS.validation.passwordRequired)).toBeInTheDocument()

    await user.type(screen.getByLabelText(STRINGS.auth.phoneLabel), '98765')
    await user.type(screen.getByLabelText(STRINGS.auth.passwordLabel), '1234')
    await user.click(screen.getByRole('button', { name: STRINGS.auth.signInButton }))

    expect(await screen.findByText(STRINGS.validation.phoneInvalid)).toBeInTheDocument()
    expect(screen.getByText(STRINGS.validation.passwordMinLength)).toBeInTheDocument()
  })
})
