import axios from 'axios'
import { supabase } from './supabase'

export const api = axios.create({
  baseURL: (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:3000',
})

api.interceptors.request.use(async (config) => {
  try {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (token) {
      config.headers.Authorization = `Bearer ${token}`
    }
  } catch {
    // Session unavailable — proceed without Authorization header
  }
  return config
})

let redirectingTo401 = false

api.interceptors.response.use(
  (response) => response,
  async (error: unknown) => {
    if (!redirectingTo401 && axios.isAxiosError(error) && error.response?.status === 401) {
      redirectingTo401 = true
      await supabase.auth.signOut()
      window.location.href = '/login'
    }

    return Promise.reject(error)
  },
)
