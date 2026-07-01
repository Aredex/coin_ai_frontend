import { jest } from '@jest/globals'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const signInWithOAuthMock = jest.fn()
const signInWithPasswordMock = jest.fn()
const signUpMock = jest.fn()
const useAuthMock = jest.fn()

jest.unstable_mockModule('@/lib/supabase', () => ({
  supabase: {
    auth: {
      signInWithOAuth: signInWithOAuthMock,
      signInWithPassword: signInWithPasswordMock,
      signUp: signUpMock,
    },
  },
}))

jest.unstable_mockModule('@/features/auth/AuthProvider', () => ({
  useAuth: useAuthMock,
}))

const { default: LoginPage } = await import('./LoginPage')

function renderLoginPage() {
  return render(
    <MemoryRouter initialEntries={['/login']}>
      <LoginPage />
    </MemoryRouter>,
  )
}

describe('LoginPage — manejo de error de OAuth con Google (T9.11/AUTH-08)', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    useAuthMock.mockReturnValue({ session: null, loading: false })
  })

  it('muestra un mensaje amigable en la UI cuando signInWithOAuth devuelve error', async () => {
    signInWithOAuthMock.mockResolvedValue({
      data: { provider: 'google', url: null },
      error: { message: 'Unsupported provider: provider is not enabled' },
    })

    renderLoginPage()

    fireEvent.click(screen.getByRole('button', { name: /continuar con google/i }))

    await waitFor(() => {
      expect(
        screen.getByText('Unsupported provider: provider is not enabled'),
      ).toBeInTheDocument()
    })
  })

  it('muestra un mensaje genérico si signInWithOAuth lanza una excepción', async () => {
    signInWithOAuthMock.mockRejectedValue(new Error('network down'))

    renderLoginPage()

    fireEvent.click(screen.getByRole('button', { name: /continuar con google/i }))

    await waitFor(() => {
      expect(
        screen.getByText('No se pudo iniciar sesión con Google. Intenta de nuevo.'),
      ).toBeInTheDocument()
    })
  })
})
