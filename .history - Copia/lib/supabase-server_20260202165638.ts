import { createClient as createSupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://localhost';
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || 'test-service-role';
// NOTE: During tests we provide sensible defaults so the client can be constructed
// without failing. In production, ensure both env vars are set to real values.

// Cliente Supabase para uso no servidor (API routes) - arquivo separado
export const supabaseAdmin = createSupabaseClient(
  supabaseUrl,
  serviceRoleKey,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  }
);
