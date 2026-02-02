import { NextRequest, NextResponse } from "next/server";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  console.log("=== DEBUG PATCH INICIADO ===");
  
  try {
    // Teste básico sem Supabase
    const body = await request.json();
    const { status } = body;
    const { id: orderId } = await params;

    console.log("=== DEBUG DADOS ===");
    console.log("orderId:", orderId);
    console.log("status:", status);
    console.log("body completo:", body);

    // Simular sucesso
    return NextResponse.json({ 
      success: true, 
      message: "Debug funcionando",
      orderId,
      status,
      timestamp: new Date().toISOString()
    });

  } catch (error: any) {
    console.error("=== DEBUG ERRO ===");
    console.error("Error:", error);
    console.error("Error message:", error.message);
    return NextResponse.json(
      { error: error.message || "Erro desconhecido" },
      { status: 500 }
    );
  }
}
