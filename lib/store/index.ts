import type { Store } from '../types'
import { localStore } from './local'
import { supabaseStore } from './supabase'

export const usingSupabase = !!(process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) && process.env.STORE !== 'local'

export const store: Store = usingSupabase ? supabaseStore : localStore
