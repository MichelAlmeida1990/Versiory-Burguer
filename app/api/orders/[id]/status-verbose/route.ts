import { NextRequest, NextResponse } from "next/server";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  console.log("=== VERBOSE PATCH INICIADO ===");
  
  try {
    const body = await request.json();
    const { status } = body;
    const { id: orderId } = await params;

    console.log("=== VERBOSE DADOS ===");
    console.log("orderId:", orderId);
    console.log("status:", status);

    // Retornar erro específico para testar
    return NextResponse.json({ 
      success: false,
      error: "ERRO INTENCIONAL PARA TESTE - Supabase não está conectado",
      debug: {
        orderId,
        status,
        env_vars: {
          NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL ? "EXISTS" : "MISSING",
          SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY ? "EXISTS" : "MISSING"
        }
      }
    }, { status: 500 });

  } catch (error: any) {
    console.error("=== VERBOSE ERRO ===");
    console.error("Error:", error);
    return NextResponse.json(
      { error: error.message || "Erro desconhecido" },
      { status: 500 }
    );
  }
}
