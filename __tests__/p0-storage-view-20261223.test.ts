import { readFileSync } from "fs";
import { describe, expect, it } from "vitest";

const read = (p: string) => readFileSync(p, "utf8");

describe("P0 storage/view 2026-12-23", () => {
  const sql = read("supabase/P0_STORAGE_VIEW_20261223.sql");

  it("bucket images com limite de tamanho e mime sem SVG", () => {
    expect(sql).toContain("file_size_limit = 5242880");
    expect(sql).toContain("'image/jpeg','image/png','image/webp','image/gif'");
    expect(sql).not.toContain("image/svg");
  });

  it("escrita no storage so admin autenticado; leitura publica", () => {
    expect(sql).toContain('"images_public_read"');
    expect(sql).toContain('"images_admin_write"');
    expect(sql).toContain("user_profiles.role::text = 'admin'");
    expect(sql).toContain('drop policy if exists "Permitir upload de imagens"');
    expect(sql).toContain('drop policy if exists "Permitir exclusão de imagens"');
    expect(sql).not.toMatch(/for (insert|delete|all)\s*\n\s*to anon/);
  });

  it("view de clientes security_invoker e sem grant anon/authenticated", () => {
    expect(sql).toContain("security_invoker = true");
    expect(sql).toContain(
      "revoke all on public.customer_with_default_address"
    );
    expect(sql).toContain("from public, anon, authenticated");
  });

  it("STORAGE_POLICIES antigo nao reabre anon", () => {
    const s = read("supabase/STORAGE_POLICIES.sql");
    expect(s).toContain("SUPERSEDED");
    expect(s).not.toContain("CREATE POLICY");
  });
});
