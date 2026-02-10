import { NextRequest, NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  console.log("=== TEST GET INICIADO ===");
  
  try {
    const { id: orderId } = await params;
    console.log("=== BUSCANDO PEDIDO ===");
    console.log("orderId:", orderId);

    const { data, error } = await supabase
      .from("orders")
      .select("*")
      .eq("id", orderId)
      .single();

    if (error) {
      console.error("=== ERRO BUSCA ===");
      console.error("Error:", error);
      return NextResponse.json(
        { error: error.message },
        { status: 500 }
      );
    }

    console.log("=== PEDIDO ENCONTRADO ===");
    console.log("Data:", data);

    return NextResponse.json({ 
      success: true, 
      data,
      message: "Pedido encontrado"
    });

  } catch (error: any) {
    console.error("=== ERRO CATCH ===");
    console.error("Error:", error);
    return NextResponse.json(
      { error: error.message || "Erro desconhecido" },
      { status: 500 }
    );
  }
}
