import { useState } from 'react'
import { Navigate } from 'react-router-dom'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/features/auth/AuthProvider'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const loginSchema = z.object({
  email: z.string().email('Ingresa un email válido'),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres'),
})

type LoginFormData = z.infer<typeof loginSchema>

type AuthMode = 'login' | 'register'

function GoogleIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true" focusable="false">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  )
}

export default function LoginPage() {
  const { session, loading } = useAuth()
  const [mode, setMode] = useState<AuthMode>('login')
  const [authError, setAuthError] = useState<string | null>(null)
  const [confirmationSent, setConfirmationSent] = useState(false)

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormData>({
    resolver: zodResolver(loginSchema),
  })

  if (loading) {
    return null
  }

  if (session) {
    return <Navigate to="/" replace />
  }

  const onSubmit = async (data: LoginFormData) => {
    setAuthError(null)
    setConfirmationSent(false)

    if (mode === 'login') {
      const { error } = await supabase.auth.signInWithPassword(data)
      if (error) {
        setAuthError(error.message)
      }
    } else {
      const { data: signUpData, error } = await supabase.auth.signUp(data)
      if (error) {
        setAuthError(error.message)
      } else if (!signUpData.session) {
        setConfirmationSent(true)
      }
    }
  }

  const handleGoogleSignIn = async () => {
    setAuthError(null)
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: { redirectTo: window.location.origin },
      })
      if (error) {
        setAuthError(error.message)
      }
    } catch {
      setAuthError('No se pudo iniciar sesión con Google. Intenta de nuevo.')
    }
  }

  const toggleMode = () => {
    setAuthError(null)
    setConfirmationSent(false)
    setMode((prev) => (prev === 'login' ? 'register' : 'login'))
  }

  return (
    <div className="max-w-sm mx-auto min-h-screen bg-slate-900 text-white flex flex-col items-center justify-center px-6 py-12">
      <div className="w-full">
        {/* Encabezado */}
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-bold tracking-tight">CoinAI</h1>
          <p className="mt-2 text-sm text-slate-400">Control de gastos con inteligencia artificial</p>
        </div>

        {/* Botón Google */}
        <Button
          type="button"
          variant="outline"
          className="w-full gap-2 bg-white text-slate-900 hover:bg-slate-100 border-0 font-medium"
          onClick={handleGoogleSignIn}
          aria-label="Continuar con Google"
        >
          <GoogleIcon />
          Continuar con Google
        </Button>

        {/* Separador */}
        <div className="my-6 flex items-center gap-3">
          <div className="flex-1 h-px bg-slate-700" />
          <span className="text-xs text-slate-500 uppercase tracking-wide">o</span>
          <div className="flex-1 h-px bg-slate-700" />
        </div>

        {/* Formulario */}
        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <div>
            <Input
              type="email"
              placeholder="Email"
              autoComplete="email"
              aria-label="Email"
              aria-invalid={errors.email ? 'true' : 'false'}
              className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500 focus-visible:border-slate-500"
              {...register('email')}
            />
            {errors.email && (
              <p role="alert" className="mt-1.5 text-sm text-red-400">
                {errors.email.message}
              </p>
            )}
          </div>

          <div>
            <Input
              type="password"
              placeholder="Contraseña"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              aria-label="Contraseña"
              aria-invalid={errors.password ? 'true' : 'false'}
              className="bg-slate-800 border-slate-700 text-white placeholder:text-slate-500 focus-visible:border-slate-500"
              {...register('password')}
            />
            {errors.password && (
              <p role="alert" className="mt-1.5 text-sm text-red-400">
                {errors.password.message}
              </p>
            )}
          </div>

          {authError && (
            <p role="alert" className="text-sm text-red-400 text-center">
              {authError}
            </p>
          )}

          {confirmationSent && (
            <p role="status" className="text-sm text-sky-400 text-center">
              Revisa tu correo para confirmar tu cuenta antes de iniciar sesión.
            </p>
          )}

          <Button type="submit" className="w-full" disabled={isSubmitting}>
            {isSubmitting ? 'Cargando...' : mode === 'login' ? 'Entrar' : 'Registrarse'}
          </Button>
        </form>

        {/* Toggle modo */}
        <p className="mt-6 text-center text-sm text-slate-400">
          {mode === 'login' ? '¿No tienes cuenta?' : '¿Ya tienes cuenta?'}{' '}
          <button
            type="button"
            onClick={toggleMode}
            className="text-white underline underline-offset-2 hover:text-slate-300 transition-colors"
          >
            {mode === 'login' ? 'Regístrate' : 'Inicia sesión'}
          </button>
        </p>
      </div>
    </div>
  )
}
