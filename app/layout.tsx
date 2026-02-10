import type { Metadata } from "next";
import "./globals.css";
import { Toaster } from "react-hot-toast";
import Link from "next/link";
import { CustomerAuthProvider } from "@/contexts/customer-auth-context";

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
          
          {/* Acesso Restrito Admin - Footer */}
          <div className="fixed bottom-4 right-4 z-50">
            <Link
              href="/admin"
              className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-full shadow-lg hover:shadow-xl transition-all duration-200 flex items-center gap-2 text-sm font-medium"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              Admin
            </Link>
          </div>
        </CustomerAuthProvider>
      </body>
    </html>
  );
}

