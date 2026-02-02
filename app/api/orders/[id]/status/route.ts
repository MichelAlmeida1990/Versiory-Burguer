import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  console.log("=== API SUPABASE PATCH INICIADO ===");
  
  try {
    const body = await request.json();
    const { status } = body;
    const { id: orderId } = await params;

    console.log("=== DADOS RECEBIDOS ===");
    console.log("orderId:", orderId);
    console.log("status:", status);

    if (!orderId || !status) {
      console.error("=== DADOS INVÁLIDOS ===");
      return NextResponse.json(
        { error: "Dados inválidos" },
        { status: 400 }
      );
    }

    console.log("=== TESTANDO CONEXÃO SUPABASE ===");
    
    // Primeiro, testar se consegue conectar
    const { data: testData, error: testError } = await supabase
      .from("orders")
      .select("id")
      .limit(1);

    if (testError) {
      console.error("=== ERRO CONEXÃO SUPABASE ===");
      console.error("Test error:", testError);
      return NextResponse.json(
        { error: `Erro conexão Supabase: ${testError.message}` },
        { status: 500 }
      );
    }

    console.log("=== CONEXÃO OK, FAZENDO UPDATE ===");
    
    // Update simples
    const { data, error } = await supabase
      .from("orders")
      .update({ 
        status,
        updated_at: new Date().toISOString()
      })
      .eq("id", orderId)
      .select();

    if (error) {
      console.error("=== ERRO UPDATE SUPABASE ===");
      console.error("Update error:", error);
      return NextResponse.json(
        { error: `Erro update: ${error.message}` },
        { status: 500 }
      );
    }

    console.log("=== SUCESSO ===");
    console.log("Data:", data);

    return NextResponse.json({ 
      success: true, 
      data: data?.[0] || null,
      message: "Status atualizado com sucesso"
    });

  } catch (error: any) {
    console.error("=== ERRO CATCH ===");
    console.error("Error:", error);
    console.error("Error message:", error.message);
    return NextResponse.json(
      { error: error.message || "Erro desconhecido" },
      { status: 500 }
    );
  }
}

