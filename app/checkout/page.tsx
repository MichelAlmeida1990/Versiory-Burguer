"use client";

import { useState, useEffect } from "react";
import { Header } from "@/components/layout/header";
import { useCartStore } from "@/store/cart-store";
import { formatCurrency } from "@/lib/utils";
import { saveOrderToken } from "@/lib/order-tokens";
import { saveLastOrder } from "@/lib/last-order";
import { useRouter } from "next/navigation";
import { ShoppingBag } from "lucide-react";
import toast from "react-hot-toast";
import { DeliveryToggle } from "@/components/cart/delivery-toggle";
import { FreeShippingBar } from "@/components/cart/free-shipping-bar";
import { useStoreSettings } from "@/lib/store-settings";
import { pixDiscountCents } from "@/lib/order-pricing";

export default function CheckoutPage() {
  const router = useRouter();
  const { items, getTotal, clearCart, deliveryType: cartDeliveryType,
    setDeliveryType: setCartDeliveryType, coupon: appliedCoupon } = useCartStore();
  const { freeShippingMin } = useStoreSettings();
  const [cepLoading, setCepLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [mounted, setMounted] = useState(false);
  const [deliveryFee] = useState(5.0);
  const [formData, setFormData] = useState({
    name: "",
    phone: "",
    email: "",
    address: "",
    complement: "",
    neighborhood: "",
    city: "",
    zipCode: "",
    paymentMethod: "pix" as "card" | "pix" | "cash",
    deliveryType: cartDeliveryType as any,
  });

  useEffect(() => { setMounted(true); }, []);

  const subtotal = mounted ? getTotal() : 0;
  const freeShipping = formData.deliveryType === "delivery" && !!freeShippingMin && subtotal >= freeShippingMin;
  const effectiveFee = formData.deliveryType === "delivery" && !freeShipping ? deliveryFee : 0;
  const couponDiscount = appliedCoupon ? Math.min(appliedCoupon.discount, subtotal) : 0;
  const total = subtotal + effectiveFee - couponDiscount;

  // CEP com autopreenchimento (ViaCEP)
  const handleCepBlur = async () => {
    const cep = formData.zipCode.replace(/\D/g, "");
    if (cep.length !== 8) return;
    setCepLoading(true);
    try {
      const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
      const data = await res.json();
      if (data.erro) { toast.error("CEP não encontrado"); return; }
      setFormData((prev) => ({
        ...prev,
        address: data.logradouro || prev.address,
        neighborhood: data.bairro || prev.neighborhood,
        city: data.localidade || prev.city,
        complement: prev.complement || data.complemento || "",
      }));
    } catch {
      toast.error("Não foi possível buscar o CEP");
    } finally { setCepLoading(false); }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError(null);

    if (items.length === 0) {
      toast.error("Seu carrinho está vazio!");
      return;
    }

    // Validar campos obrigatórios
    if (!formData.name || !formData.phone) {
      toast.error("Preencha nome e telefone");
      return;
    }

    // Email é obrigatório para identificar pedidos do cliente
    if (!formData.email || !formData.email.trim()) {
      toast.error("O email é obrigatório para acompanhar seus pedidos");
      return;
    }

    if (formData.deliveryType === "delivery" && !formData.address) {
      toast.error("Preencha o endereço de entrega");
      return;
    }

    // Desabilitar o botão de submit para evitar múltiplos envios
    const submitButton = e.currentTarget.querySelector('button[type="submit"]') as HTMLButtonElement;
    if (submitButton) {
      submitButton.disabled = true;
      submitButton.textContent = "Processando...";
    }

    try {
      // Idempotência estável por tentativa: duplo clique/retry reaproveita
      // o mesmo pedido e a mesma cobrança, sem baixar estoque de novo.
      const storageKey = "versiory-eats-checkout-key";
      let checkoutIdempotencyKey = sessionStorage.getItem(storageKey);
      if (!checkoutIdempotencyKey) {
        checkoutIdempotencyKey = `checkout:${crypto.randomUUID()}`;
        sessionStorage.setItem(storageKey, checkoutIdempotencyKey);
      }
      let response: Response | null = null;
      let result: any = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        response = await fetch("/api/orders", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...formData,
            items: items.map(item => ({
              product_id: item.product.id,
              quantity: item.quantity,
              options: (item.selectedOptions || []).map(opt => ({
                option_id: opt.option_id,
                option_value_id: opt.option_value_id,
              })),
              observation: item.observations || null,
            })),
            total: formData.paymentMethod === "pix" ? (Math.round(total * 100) - pixDiscountCents(Math.round(total * 100))) / 100 : total,
            couponCode: appliedCoupon?.code || null,
            checkoutIdempotencyKey,
          }),
        });
        result = await response.json();
        if (result?.code !== "checkout_attempt_terminal") break;
        // Tentativa anterior expirou/cancelou e já restaurou estoque e
        // cupom: descarta a chave e tenta uma única vez com chave nova.
        sessionStorage.removeItem(storageKey);
        if (attempt === 1) break;
        checkoutIdempotencyKey = `checkout:${crypto.randomUUID()}`;
        sessionStorage.setItem(storageKey, checkoutIdempotencyKey);
      }
      if (!response) throw new Error("Erro ao criar pedido");

      if (!response.ok || result.error) {
        throw new Error(result.error || "Erro ao criar pedido");
      }

      if (!result || !result.id) {
        throw new Error("Resposta inválida do servidor");
      }

      // Guardar o token de acesso ao pedido (devolvido pela API nova em
      // result.order.access_token). Sem ele, o acompanhamento do pedido
      // não funciona depois que o RLS for aplicado. Se a API ainda for
      // a antiga (sem token na resposta), segue sem ele.
      try {
        const accessToken = result.order?.access_token;
        if (typeof accessToken === "string" && accessToken.length > 0) {
          saveOrderToken(result.id, accessToken);
        }
      } catch {
        // Não bloquear o fluxo se o armazenamento falhar.
      }

      // Peça de novo: guarda o pedido neste aparelho (preços são
      // revalidados no servidor no próximo checkout).
      try {
        saveLastOrder({
          orderId: result.id,
          token: result.order?.access_token || null,
          phone: formData.phone || null,
          total: typeof result.order?.total === "number" ? result.order.total : null,
          savedAt: Date.now(),
          items: items.map((item: any) => ({
            product_id: item.product.id,
            name: item.product.name,
            quantity: item.quantity,
            options: (item.selectedOptions || []).map((opt: any) => ({
              option_id: opt.option_id,
              option_value_id: opt.option_value_id,
            })),
          })),
        });
      } catch {}

      // Salvar informações do cliente no localStorage para filtrar pedidos depois
      // Usar uma chave única baseada em nome+telefone+email para evitar conflitos
      if (typeof window !== 'undefined' && formData.email) {
        const clientKey = `${formData.name}_${formData.phone}_${formData.email}`.toLowerCase().replace(/\s+/g, '_');
        localStorage.setItem('lastOrderEmail', formData.email);
        localStorage.setItem('lastOrderClientKey', clientKey);
        localStorage.setItem('lastOrderName', formData.name);
        localStorage.setItem('lastOrderPhone', formData.phone);
      }

      sessionStorage.removeItem("versiory-eats-checkout-key");
      clearCart();

      // Mostrar mensagem de sucesso
      toast.success(
        formData.paymentMethod === "pix"
          ? "Pedido criado — pague o Pix para a loja preparar"
          : "Pedido realizado com sucesso!"
      );

      // Aguardar um pouco antes de redirecionar para garantir que o toast apareça
      await new Promise(resolve => setTimeout(resolve, 500));

      // Redirecionar usando window.location para garantir que funcione
      window.location.href = `/pedidos/${result.id}?novo=1`;
    } catch (error: any) {
      console.error("Erro ao criar pedido:", error);
      // Erro persistente na tela (toast some sozinho e o cliente acha
      // que nada aconteceu — ex.: Pix desligado barrando o checkout).
      const message =
        error.message || "Erro ao finalizar pedido. Tente novamente.";
      setCheckoutError(
        formData.paymentMethod === "pix"
          ? `${message} Se o Pix estiver indisponível, escolha Cartão ou Dinheiro na entrega para concluir.`
          : message
      );
      toast.error(message);

      // Reabilitar o botão em caso de erro
      if (submitButton) {
        submitButton.disabled = false;
        submitButton.textContent = "Confirmar Pedido";
      }
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 text-gray-900">
      <Header />
      <div className="container mx-auto px-4 py-6 md:py-8">
        <h1 className="text-3xl md:text-4xl font-bold mb-6 md:mb-8">Finalizar Pedido</h1>

        <form onSubmit={handleSubmit} className="grid lg:grid-cols-3 gap-6 md:gap-8">
          {/* Formulário */}
          <div className="lg:col-span-2 space-y-6">
            {/* Tipo de Entrega */}
            <div className="bg-white border border-gray-100 shadow-sm rounded-lg p-4 md:p-6">
              <h2 className="text-xl md:text-2xl font-bold mb-3 md:mb-4">
                Tipo de Entrega
              </h2>
              <div onClickCapture={() => setTimeout(() => {
                const t = useCartStore.getState().deliveryType;
                setFormData((prev) => ({ ...prev, deliveryType: t }));
              }, 0)}>
                <DeliveryToggle className="max-w-md" />
              </div>
            </div>

            {/* Dados Pessoais */}
            <div className="bg-white border border-gray-100 shadow-sm rounded-lg p-4 md:p-6">
              <h2 className="text-xl md:text-2xl font-bold mb-3 md:mb-4">Dados Pessoais</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 md:gap-4">
                <div>
                  <label className="block text-sm font-medium mb-2">
                    Nome Completo *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 focus:outline-none focus:border-red-600"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium mb-2">
                    Telefone *
                  </label>
                  <input
                    type="tel"
                    required
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData({ ...formData, phone: e.target.value })
                    }
                    placeholder="(00) 00000-0000"
                    className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 focus:outline-none focus:border-red-600"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block text-sm font-medium mb-2">
                    E-mail *
                  </label>
                  <input
                    type="email"
                    required
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                    className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 focus:outline-none focus:border-red-600"
                    placeholder="seu@email.com"
                  />
                  <p className="text-xs text-gray-500 mt-1">
                    Obrigatório para acompanhar seus pedidos
                  </p>
                </div>
              </div>
            </div>

            {/* Endereço (se delivery) */}
            {formData.deliveryType === "delivery" && (
              <div className="bg-white border border-gray-100 shadow-sm rounded-lg p-4 md:p-6">
                <h2 className="text-xl md:text-2xl font-bold mb-3 md:mb-4">Endereço de Entrega</h2>
                <div className="space-y-3 md:space-y-4">
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      CEP *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.zipCode}
                      inputMode="numeric"
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, "").slice(0, 8);
                        const masked = digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
                        setFormData({ ...formData, zipCode: masked });
                    }}
                      onBlur={handleCepBlur}
                      placeholder="00000-000"
                      className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 focus:outline-none focus:border-red-600"
                    />
                    {cepLoading && <p className="text-xs text-gray-500 mt-1">Buscando endereço...</p>}
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Endereço *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.address}
                      onChange={(e) =>
                        setFormData({ ...formData, address: e.target.value })
                      }
                      placeholder="Rua, Avenida, etc"
                      className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 focus:outline-none focus:border-red-600"
                    />
                  </div>
                  <div className="grid md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-medium mb-2">
                        Complemento
                      </label>
                      <input
                        type="text"
                        value={formData.complement}
                        onChange={(e) =>
                          setFormData({ ...formData, complement: e.target.value })
                        }
                        placeholder="Apto, Bloco, etc"
                        className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 focus:outline-none focus:border-red-600"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-medium mb-2">
                        Bairro *
                      </label>
                      <input
                        type="text"
                        required
                        value={formData.neighborhood}
                        onChange={(e) =>
                          setFormData({ ...formData, neighborhood: e.target.value })
                        }
                        className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 focus:outline-none focus:border-red-600"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-2">
                      Cidade *
                    </label>
                    <input
                      type="text"
                      required
                      value={formData.city}
                      onChange={(e) =>
                        setFormData({ ...formData, city: e.target.value })
                      }
                      className="w-full bg-white border border-gray-300 rounded-lg px-4 py-2.5 focus:outline-none focus:border-red-600"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Método de Pagamento */}
            <div className="bg-white border border-gray-100 shadow-sm rounded-lg p-4 md:p-6">
              <h2 className="text-xl md:text-2xl font-bold mb-3 md:mb-4">Método de Pagamento</h2>
              <div className="space-y-2 md:space-y-3">
                <label className="flex items-center p-4 bg-gray-50 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-100">
                  <input
                    type="radio"
                    value="pix"
                    checked={formData.paymentMethod === "pix"}
                    onChange={(e) => {
                      setCheckoutError(null);
                      setFormData({ ...formData, paymentMethod: e.target.value as "pix" });
                    }}
                    className="mr-3"
                  />
                  <span className="font-medium">PIX online (5% de desconto) — QR Code na próxima tela</span>
                </label>
                <label className="flex items-center p-4 bg-gray-50 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-100">
                  <input
                    type="radio"
                    value="card"
                    checked={formData.paymentMethod === "card"}
                    onChange={(e) => {
                      setCheckoutError(null);
                      setFormData({ ...formData, paymentMethod: e.target.value as "card" });
                    }}
                    className="mr-3"
                  />
                  <span className="font-medium">Cartão na entrega</span>
                </label>
                <label className="flex items-center p-4 bg-gray-50 border border-gray-200 rounded-lg cursor-pointer hover:bg-gray-100">
                  <input
                    type="radio"
                    value="cash"
                    checked={formData.paymentMethod === "cash"}
                    onChange={(e) => {
                      setCheckoutError(null);
                      setFormData({ ...formData, paymentMethod: e.target.value as "cash" });
                    }}
                    className="mr-3"
                  />
                  <span className="font-medium">Dinheiro na Entrega</span>
                </label>
              </div>
            </div>
          </div>

          {/* Resumo */}
          <div className="lg:col-span-1">
            <div className="bg-white border border-gray-100 shadow-sm rounded-lg p-4 md:p-6 lg:sticky lg:top-20 lg:top-24">
              <h2 className="text-xl md:text-2xl font-bold mb-4 md:mb-6">Resumo</h2>
              <div className="space-y-2 md:space-y-3 mb-4 md:mb-6">
                {mounted ? (
                  <>
                    <div className="flex justify-between text-gray-600">
                      <span>Subtotal</span>
                      <span>{formatCurrency(subtotal)}</span>
                    </div>
                    {formData.deliveryType === "delivery" && (
                      <div className="flex justify-between text-gray-600">
                        <span>Taxa de Entrega</span>
                        <span>{freeShipping ? "Grátis" : formatCurrency(effectiveFee)}</span>
                      </div>
                    )}
                    {couponDiscount > 0 && (
                      <div className="flex justify-between text-green-600">
                        <span>Cupom {appliedCoupon?.code}</span>
                        <span>-{formatCurrency(couponDiscount)}</span>
                      </div>
                    )}
                    <FreeShippingBar subtotal={subtotal} />
                    {formData.paymentMethod === "pix" && (
                      <div className="flex justify-between text-green-600">
                        <span>Desconto PIX</span>
                        <span>-{formatCurrency(pixDiscountCents(Math.round(total * 100)) / 100)}</span>
                      </div>
                    )}
                    <div className="border-t border-gray-200 pt-3 flex justify-between text-xl font-bold">
                      <span>Total</span>
                      <span className="text-red-600">
                        {formatCurrency(
                          formData.paymentMethod === "pix"
                            ? (Math.round(total * 100) - pixDiscountCents(Math.round(total * 100))) / 100
                            : total
                        )}
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="flex justify-between text-gray-600">
                    <span>Carregando...</span>
                    <span>R$ 0,00</span>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => router.push("/cardapio")}
                className="w-full bg-white hover:bg-gray-100 text-gray-900 py-3 px-4 rounded-lg font-bold transition flex items-center justify-center gap-2 mb-3 border border-gray-300"
              >
                <ShoppingBag className="w-5 h-5" />
                Continuar Comprando
              </button>
              {checkoutError && (
                <div
                  role="alert"
                  className="mb-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
                >
                  {checkoutError}
                </div>
              )}
              <button
                type="submit"
                className="w-full bg-red-600 hover:bg-red-700 text-white py-4 rounded-lg text-lg font-bold transition"
              >
                Confirmar Pedido
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

