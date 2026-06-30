import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

if (!supabaseUrl) {
  throw new Error(
    'Missing environment variable: VITE_SUPABASE_URL. ' +
      'Add it to frontend/.env.local before starting the app.',
  )
}

if (!supabaseAnonKey) {
  throw new Error(
    'Missing environment variable: VITE_SUPABASE_ANON_KEY. ' +
      'Add it to frontend/.env.local before starting the app.',
  )
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey)
