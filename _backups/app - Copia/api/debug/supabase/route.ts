import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";

export async function GET() {
  console.log("=== DEBUG SUPABASE INICIADO ===");
  
  try {
    console.log("=== TESTE CONEXÃO ===");
    
    // Teste conexão simples
    const { data, error } = await supabase
      .from("orders")
      .select("id, status")
      .limit(1);

    if (error) {
      console.error("=== ERRO CONEXÃO ===");
      console.error("Error:", error);
      console.error("Error message:", error.message);
      console.error("Error details:", error.details);
      console.error("Error hint:", error.hint);
      console.error("Error code:", error.code);
      
      return NextResponse.json({
        success: false,
        error: error.message,
        details: error.details,
        hint: error.hint,
        code: error.code
      });
    }

    console.log("=== CONEXÃO SUCESSO ===");
    console.log("Data:", data);

    return NextResponse.json({
      success: true,
      message: "Conexão Supabase funcionando",
      data: data
    });

  } catch (error: any) {
    console.error("=== ERRO CATCH ===");
    console.error("Error:", error);
    console.error("Error message:", error.message);
    console.error("Error stack:", error.stack);
    
    return NextResponse.json({
      success: false,
      error: error.message,
      stack: error.stack
    });
  }
}
