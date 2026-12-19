import { NextRequest, NextResponse } from "next/server";
import { mercadoPagoConfig, verifyMercadoPagoSignature } from "@/lib/mercado-pago";
import { handleMercadoPagoOrder } from "@/lib/payment-server";

export async function POST(request: NextRequest) {
  try {
    const config = mercadoPagoConfig();
    const url = new URL(request.url);
    const body = await request.json().catch(() => ({}));
    const dataId = String(body?.data?.id || url.searchParams.get("data.id") || "");
    const valid = verifyMercadoPagoSignature({
      secret: config.webhookSecret,
      dataId,
      requestId: request.headers.get("x-request-id"),
      signatureHeader: request.headers.get("x-signature"),
    });
    if (!valid || !dataId) {
      return NextResponse.json({ error: "Assinatura inválida" }, { status: 401 });
    }
    // Não confia no corpo: busca a cobrança no MP e confere tudo lá.
    await handleMercadoPagoOrder(dataId);
    return NextResponse.json({ received: true });
  } catch (error: any) {
    console.error("Webhook Mercado Pago:", error?.message);
    return NextResponse.json(
      { error: "Falha temporária" },
      { status: error?.status === 503 ? 503 : 500 }
    );
  }
}
