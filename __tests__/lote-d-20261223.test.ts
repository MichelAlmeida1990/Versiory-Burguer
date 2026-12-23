import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { sanitizeIncidentText } from "../lib/incident-log";

const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");

describe("Lote D: CSP e headers", () => {
  const config = read("next.config.js");
  it("sem unsafe-eval/https generico e com ViaCEP/Nominatim liberados", () => {
    expect(config).not.toContain("'unsafe-eval' 'unsafe-inline'");
    expect(config).not.toContain("script-src 'self' 'unsafe-eval'");
    expect(config).toContain("https://viacep.com.br");
    expect(config).toContain("https://nominatim.openstreetmap.org");
    expect(config).toContain("frame-ancestors 'none'");
    expect(config).toContain("object-src 'none'");
  });
  it("headers de seguranca presentes", () => {
    for (const h of ["X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy", "Permissions-Policy"]) {
      expect(config).toContain(h);
    }
    expect(config).toContain("dangerouslyAllowSVG: false");
  });
});

describe("Lote D: Next, deps e Leaflet npm", () => {
  const pkg = JSON.parse(read("package.json"));
  it("Next 14.2.35 e deps mortas removidas", () => {
    expect(pkg.dependencies.next).toBe("14.2.35");
    for (const dead of ["jspdf", "critters", "date-fns", "zod", "react-hook-form", "@hookform/resolvers", "@supabase/auth-helpers-nextjs"]) {
      expect(pkg.dependencies[dead]).toBeUndefined();
    }
    expect(pkg.dependencies.leaflet).toBe("1.9.4");
  });
  it("mapa sem CDN unpkg", () => {
    const map = read("components/maps/address-map.tsx");
    expect(map).not.toContain("unpkg.com");
    expect(map).toContain('import("leaflet")');
    expect(map).toContain("leaflet/dist/leaflet.css");
  });
});

describe("Lote D: CI, scheduler, backup, log", () => {
  it("workflows existem e exigem secret", () => {
    expect(read("docs/github-workflows/ci.yml")).toContain("npm run test:run");
    expect(read("docs/github-workflows/expire-orders.yml")).toContain("EATS_CRON_SECRET");
    expect(read("docs/github-workflows/expire-orders.yml")).toContain("*/10 * * * *");
    expect(read("docs/github-workflows/backup.yml")).toContain("SUPABASE_DB_URL");
    expect(read(".github/dependabot.yml")).toContain("package-ecosystem: npm");
  });
  it("log proprio fechado p/ anon e sanitiza PII/segredo", () => {
    const sql = read("supabase/LOTE_D_20261223.sql");
    expect(sql).toContain("enable row level security");
    expect(sql).toContain("revoke all on table public.incidents from public, anon, authenticated");
    const clean = sanitizeIncidentText("erro joao@exemplo.com Bearer abc123 tel 5511999998888");
    expect(clean).not.toContain("joao@exemplo.com");
    expect(clean).not.toContain("abc123");
    expect(clean).not.toContain("5511999998888");
    expect(read("app/api/admin/incidents/route.ts")).toContain("requireAdmin");
  });
});
