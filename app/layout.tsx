import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "react-hot-toast";
import { CustomerAuthProvider } from "@/contexts/customer-auth-context";
import { AdminFloatingButton } from "@/components/layout/admin-floating-button";
import { CartBar } from "@/components/cart/cart-bar";

export const metadata: Metadata = {
  title: "Versiory Delivery - Sistema de Pedidos Online",
  description: "O sistema que sua empresa merece. Conquistando empreendedores pela facilidade, eficiência e resultados.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="pt-BR">
      <body>
        <CustomerAuthProvider>
          {children}
          <Toaster position="top-center" />
          {/* Barra fixa de sacola (mobile), aparece com o 1º item */}
          <CartBar />
          {/* Atalho Admin: só aparece com sessão admin ativa */}
          <AdminFloatingButton />
        </CustomerAuthProvider>
      </body>
    </html>
  );
}
