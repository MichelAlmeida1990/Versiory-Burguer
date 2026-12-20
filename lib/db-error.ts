// Erro de banco: detalhe completo vai para o log do servidor;
// o cliente recebe mensagem honesta, sem instrução interna de
// migration (ex.: "aplique supabase/PIX_CANAL_MESAS_V1.sql").
export function logDbError(context: string, error: unknown) {
  const e = (error || {}) as Record<string, unknown>;
  console.error(`[db] ${context}`, {
    code: e.code ?? null,
    message: e.message ?? String(error),
    details: e.details ?? null,
    hint: e.hint ?? null,
  });
}
