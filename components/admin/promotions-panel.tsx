"use client";

import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { getAdminAuthHeaders } from "@/lib/auth-fetch";
import { supabaseAdmin as supabase } from "@/lib/supabase-admin";
import { formatCurrency } from "@/lib/utils";

// Promoções: cupons com regra, frete grátis configurável, destaques
// ("mais pedidos") e selos dos produtos. Cupons/config via API admin
// (service-role); featured/tags direto na tabela products (admin RLS).

const TAG_OPTIONS = [
  { id: "vegetariano", label: "Vegetariano" },
  { id: "vegano", label: "Vegano" },
  { id: "sem-gluten", label: "Sem glúten" },
  { id: "sem-lactose", label: "Sem lactose" },
  { id: "picante", label: "Picante" },
];

export function PromotionsPanel() {
  const [coupons, setCoupons] = useState<any[]>([]);
  const [freeShippingMin, setFreeShippingMin] = useState<string>("");
  const [products, setProducts] = useState<any[]>([]);
  const [form, setForm] = useState({
    code: "", discount_type: "percent", discount_value: "",
    min_subtotal: "", max_uses_per_phone: "", expires_at: "",
  });

  const load = useCallback(async () => {
    const headers = await getAdminAuthHeaders();
    const [cRes, sRes] = await Promise.all([
      fetch("/api/admin/coupons", { headers }),
      fetch("/api/admin/settings", { headers }),
    ]);
    if (cRes.ok) setCoupons((await cRes.json()).coupons || []);
    else toast.error("Cupons indisponíveis — aplique supabase/CONVERSAO_V1.sql");
    if (sRes.ok) {
      const s = await sRes.json();
      setFreeShippingMin(s.free_shipping_min ?? "");
    }
    const { data } = await supabase
      .from("products").select("id, name, price, featured, tags").order("name");
    setProducts(data || []);
  }, []);

  useEffect(() => { load(); }, [load]);

  const createCoupon = async () => {
    const headers = { "Content-Type": "application/json", ...(await getAdminAuthHeaders()) };
    const res = await fetch("/api/admin/coupons", {
      method: "POST", headers,
      body: JSON.stringify({
        ...form,
        discount_value: Number(form.discount_value),
        min_subtotal: Number(form.min_subtotal) || 0,
        max_uses_per_phone: form.max_uses_per_phone || null,
        expires_at: form.expires_at || null,
      }),
    });
    const data = await res.json();
    if (!res.ok) { toast.error(data.error || "Erro ao criar cupom"); return; }
    toast.success("Cupom criado!");
    setForm({ code: "", discount_type: "percent", discount_value: "", min_subtotal: "", max_uses_per_phone: "", expires_at: "" });
    load();
  };

  const toggleCoupon = async (coupon: any) => {
    const headers = { "Content-Type": "application/json", ...(await getAdminAuthHeaders()) };
    await fetch("/api/admin/coupons", {
      method: "PATCH", headers,
      body: JSON.stringify({ ...coupon, active: !coupon.active }),
    });
    load();
  };

  const deleteCoupon = async (id: string) => {
    const headers = await getAdminAuthHeaders();
    await fetch(`/api/admin/coupons?id=${id}`, { method: "DELETE", headers });
    load();
  };

  const saveFreeShipping = async () => {
    const headers = { "Content-Type": "application/json", ...(await getAdminAuthHeaders()) };
    const res = await fetch("/api/admin/settings", {
      method: "PUT", headers,
      body: JSON.stringify({ free_shipping_min: freeShippingMin === "" ? null : Number(freeShippingMin) }),
    });
    if (res.ok) toast.success("Frete grátis atualizado!");
    else toast.error("Erro ao salvar (migration aplicada?)");
  };

  const updateProduct = async (product: any, patch: any) => {
    const { error } = await supabase.from("products").update(patch).eq("id", product.id);
    if (error) { toast.error("Erro ao atualizar produto (migration aplicada?)"); return; }
    setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, ...patch } : p)));
  };

  const inputCls = "bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-white w-full";
  return (
    <div className="space-y-8">
      <section className="bg-gray-900 border border-gray-800 rounded-lg p-4 md:p-6">
        <h3 className="text-lg font-bold mb-3">Frete grátis</h3>
        <p className="text-sm text-gray-400 mb-3">
          Pedidos de entrega a partir deste valor não pagam taxa. Vazio = desligado.
        </p>
        <div className="flex gap-2 max-w-sm">
          <input type="number" min="0" step="0.01" value={freeShippingMin}
            onChange={(e) => setFreeShippingMin(e.target.value)}
            placeholder="Ex.: 60.00" className={inputCls} />
          <button onClick={saveFreeShipping}
            className="bg-red-600 hover:bg-red-700 text-white px-4 rounded-lg font-bold min-h-[44px]">
            Salvar
          </button>
        </div>
      </section>

      <section className="bg-gray-900 border border-gray-800 rounded-lg p-4 md:p-6">
        <h3 className="text-lg font-bold mb-3">Cupons</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3 mb-4">
          <input placeholder="Código (ex.: BEMVINDO10)" value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} className={inputCls} />
          <select value={form.discount_type}
            onChange={(e) => setForm({ ...form, discount_type: e.target.value })} className={inputCls}>
            <option value="percent">Percentual (%)</option>
            <option value="fixed">Valor fixo (R$)</option>
          </select>
          <input type="number" min="0" step="0.01" placeholder="Desconto" value={form.discount_value}
            onChange={(e) => setForm({ ...form, discount_value: e.target.value })} className={inputCls} />
          <input type="number" min="0" step="0.01" placeholder="Pedido mínimo (R$)" value={form.min_subtotal}
            onChange={(e) => setForm({ ...form, min_subtotal: e.target.value })} className={inputCls} />
          <input type="number" min="1" placeholder="Usos por telefone (vazio = livre)" value={form.max_uses_per_phone}
            onChange={(e) => setForm({ ...form, max_uses_per_phone: e.target.value })} className={inputCls} />
          <input type="datetime-local" value={form.expires_at}
            onChange={(e) => setForm({ ...form, expires_at: e.target.value })} className={inputCls} />
        </div>
        <button onClick={createCoupon}
          className="bg-red-600 hover:bg-red-700 text-white px-5 rounded-lg font-bold min-h-[44px]">
          Criar cupom
        </button>
        <div className="mt-5 space-y-2">
          {coupons.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center gap-3 border border-gray-800 rounded-lg px-3 py-2">
              <span className="font-mono font-bold">{c.code}</span>
              <span className="text-sm text-gray-300">
                {c.discount_type === "percent" ? `${c.discount_value}%` : formatCurrency(c.discount_value)}
                {c.min_subtotal > 0 && ` · mín. ${formatCurrency(c.min_subtotal)}`}
                {c.max_uses_per_phone && ` · ${c.max_uses_per_phone}x/telefone`}
                {c.expires_at && ` · até ${new Date(c.expires_at).toLocaleDateString("pt-BR")}`}
              </span>
              <span className={`text-xs font-bold ${c.active ? "text-green-400" : "text-gray-500"}`}>
                {c.active ? "ATIVO" : "INATIVO"}
              </span>
              <span className="ml-auto flex gap-2">
                <button onClick={() => toggleCoupon(c)} className="text-sm underline min-h-[44px] px-2">
                  {c.active ? "Desativar" : "Ativar"}
                </button>
                <button onClick={() => deleteCoupon(c.id)} className="text-sm text-red-400 underline min-h-[44px] px-2">
                  Excluir
                </button>
              </span>
            </div>
          ))}
          {coupons.length === 0 && <p className="text-sm text-gray-500">Nenhum cupom criado.</p>}
        </div>
      </section>

      <section className="bg-gray-900 border border-gray-800 rounded-lg p-4 md:p-6">
        <h3 className="text-lg font-bold mb-1">Destaques e selos</h3>
        <p className="text-sm text-gray-400 mb-4">
          Destaque entra em &quot;Mais pedidos&quot; quando ainda não há vendas suficientes.
        </p>
        <div className="space-y-2">
          {products.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 border border-gray-800 rounded-lg px-3 py-2">
              <span className="font-medium min-w-40">{p.name}</span>
              <label className="inline-flex items-center gap-1.5 text-sm min-h-[44px]">
                <input type="checkbox" checked={!!p.featured}
                  onChange={(e) => updateProduct(p, { featured: e.target.checked })} />
                Destaque
              </label>
              {TAG_OPTIONS.map((tag) => (
                <label key={tag.id} className="inline-flex items-center gap-1.5 text-sm min-h-[44px]">
                  <input type="checkbox" checked={(p.tags || []).includes(tag.id)}
                    onChange={(e) => {
                      const tags = e.target.checked
                        ? [...(p.tags || []), tag.id]
                        : (p.tags || []).filter((t: string) => t !== tag.id);
                      updateProduct(p, { tags });
                    }} />
                  {tag.label}
                </label>
              ))}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
