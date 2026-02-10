import { NextRequest, NextResponse } from "next/server";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  console.log("=== API SIMPLES INICIADO ===");
  
  try {
    const body = await request.json();
    const { status } = body;
    const { id: orderId } = await params;

    console.log("=== DADOS SIMPLES ===");
    console.log("orderId:", orderId);
    console.log("status:", status);

    // Resposta simples sem Supabase
    return NextResponse.json({ 
      success: true, 
      message: "API simples funcionando",
      orderId,
      status,
      timestamp: new Date().toISOString()
    });

  } catch (error: any) {
    console.error("=== ERRO API SIMPLES ===");
    console.error("Error:", error);
    return NextResponse.json(
      { error: error.message || "Erro desconhecido" },
      { status: 500 }
    );
  }
}
