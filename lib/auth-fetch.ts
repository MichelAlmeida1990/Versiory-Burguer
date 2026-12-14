import { supabaseAdmin as supabase } from "./supabase-admin";

/**
 * Devolve o header Authorization com o token da sessão atual
 * (mesmo cliente anon usado pelas páginas admin/cozinha/entregas).
 * Sem sessão, devolve objeto vazio — a API responde 401.
 */
export async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  return session?.access_token
    ? { Authorization: `Bearer ${session.access_token}` }
    : {};
}
