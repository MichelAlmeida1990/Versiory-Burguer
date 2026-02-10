"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Header } from "@/components/layout/header";
import { useCustomerAuth } from "@/contexts/customer-auth-context";
import { Lock, Mail, User, ArrowRight, AlertCircle, Loader, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import toast from "react-hot-toast";

export default function LoginPage() {
  const router = useRouter();
  const { user, signIn, signUp, loading: authLoading } = useCustomerAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [error, setError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (!authLoading && user) {
      router.replace("/cardapio");
    }
  }, [authLoading, user, router]);

  const withTimeout = async <T,>(promise: Promise<T>, ms: number) => {
    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const timeoutPromise = new Promise<T>((_, reject) => {
      timeoutId = setTimeout(() => {
        reject(new Error("Tempo esgotado ao autenticar"));
      }, ms);
    });

    try {
      return await Promise.race([promise, timeoutPromise]);
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      // Validação básica
      if (!email.trim()) {
        setError("E-mail é obrigatório");
        setLoading(false);
        return;
      }

      if (!password) {
        setError("Senha é obrigatória");
        setLoading(false);
        return;
      }

      const result = await withTimeout(signIn(email, password), 10000);

      if (result.success) {
        toast.success("Login realizado com sucesso! 🎉");
        // Redirecionar após um pequeno delay
        setTimeout(() => {
          router.push("/cardapio");
        }, 500);
      } else {
        setError(result.error || "E-mail ou senha incorretos");
        toast.error(result.error || "E-mail ou senha incorretos");
      }
    } catch (err) {
      setError("Erro ao fazer login");
      console.error(err);
      toast.error("Erro ao fazer login");
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      // Validação básica
      if (!name.trim()) {
        setError("Nome é obrigatório");
        setLoading(false);
        return;
      }

      if (!email.trim()) {
        setError("E-mail é obrigatório");
        setLoading(false);
        return;
      }

      // Validação de e-mail
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email)) {
        setError("E-mail inválido");
        setLoading(false);
        return;
      }

      if (!password || password.length < 6) {
        setError("Senha deve ter no mínimo 6 caracteres");
        setLoading(false);
        return;
      }

      const result = await withTimeout(signUp(email, password, name), 10000);

      if (result.success) {
        toast.success("Conta criada com sucesso! Confira seu e-mail para confirmar.");
        // Limpar formulário
        setName("");
        setEmail("");
        setPassword("");
        setIsSignUp(false);
      } else {
        setError(result.error || "Erro ao criar conta. Tente novamente.");
        toast.error(result.error || "Erro ao criar conta");
      }
    } catch (err) {
      setError("Erro ao criar conta");
      console.error(err);
      toast.error("Erro ao criar conta");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-red-50 via-white to-red-50">
      <Header />

      <div className="container mx-auto px-4 py-12">
        <div className="max-w-md mx-auto">
          {/* Logo/Branding */}
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-gradient-to-br from-red-600 to-red-700 rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg">
              <span className="text-2xl font-bold text-white">🍔</span>
            </div>
            <h1 className="text-3xl font-bold text-gray-900">
              {isSignUp ? "Criar Conta" : "Bem-vindo!"}
            </h1>
            <p className="text-gray-600 mt-2">
              {isSignUp
                ? "Crie sua conta para acompanhar seus pedidos"
                : "Faça login para continuar pedindo"}
            </p>
          </div>

          {/* Card */}
          <div className="bg-white rounded-2xl shadow-xl border border-gray-200 overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-red-600 to-red-700 h-1"></div>

            {/* Content */}
            <div className="p-8">
              <form onSubmit={isSignUp ? handleSignUp : handleLogin} className="space-y-4">
                {/* Error Message */}
                {error && (
                  <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-start gap-3">
                    <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0 mt-0.5" />
                    <p className="text-sm text-red-700">{error}</p>
                  </div>
                )}

                {/* Nome - apenas no cadastro */}
                {isSignUp && (
                  <div>
                    <label className="block text-sm font-medium text-gray-700 mb-2">
                      Nome Completo
                    </label>
                    <div className="relative">
                      <User className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                      <input
                        type="text"
                        value={name}
                        onChange={(e) => {
                          setName(e.target.value);
                          setError("");
                        }}
                        className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-gray-300 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-red-600 focus:bg-white transition"
                        placeholder="Seu nome"
                      />
                    </div>
                  </div>
                )}

                {/* Email */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    E-mail
                  </label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setError("");
                      }}
                      className="w-full pl-10 pr-4 py-3 bg-gray-50 border border-gray-300 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-red-600 focus:bg-white transition"
                      placeholder="seu@email.com"
                    />
                  </div>
                </div>

                {/* Senha */}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">
                    Senha
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5 pointer-events-none" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setError("");
                      }}
                      className="w-full pl-10 pr-12 py-3 bg-gray-50 border border-gray-300 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-red-600 focus:bg-white transition"
                      placeholder="••••••••"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-600 transition"
                    >
                      {showPassword ? (
                        <EyeOff className="w-5 h-5" />
                      ) : (
                        <Eye className="w-5 h-5" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Validação de Senha - apenas no cadastro */}
                {isSignUp && (
                  <div>
                    <p className="mt-1 text-xs text-gray-500">
                      Mínimo de 6 caracteres
                    </p>
                  </div>
                )}

                {/* Botão Principal */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full bg-gradient-to-r from-red-600 to-red-700 hover:from-red-700 hover:to-red-800 disabled:from-gray-300 disabled:to-gray-400 text-white font-bold py-3 rounded-lg transition flex items-center justify-center gap-2 mt-6"
                >
                  {loading ? (
                    <>
                      <Loader className="animate-spin h-4 w-4" />
                      {isSignUp ? "Criando conta..." : "Entrando..."}
                    </>
                  ) : (
                    <>
                      {isSignUp ? "Criar Conta" : "Entrar"}
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                {/* Toggle entre Login e Cadastro */}
                <div className="relative my-6">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-gray-300"></div>
                  </div>
                  <div className="relative flex justify-center text-sm">
                    <span className="px-2 bg-white text-gray-500">ou</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setIsSignUp(!isSignUp);
                    setError("");
                    setEmail("");
                    setPassword("");
                    setName("");
                  }}
                  className="w-full bg-gray-100 hover:bg-gray-200 text-gray-900 font-medium py-3 rounded-lg transition"
                >
                  {isSignUp
                    ? "Já tem conta? Faça login"
                    : "Não tem conta? Crie uma"}
                </button>
              </form>

              {/* Links Adicionais */}
              <div className="mt-6 pt-6 border-t border-gray-200 text-center">
                <Link
                  href="/cardapio"
                  className="text-sm text-red-600 hover:text-red-700 font-medium"
                >
                  Continuar sem login →
                </Link>
              </div>
            </div>
          </div>

          {/* Benefícios */}
          {!isSignUp && (
            <div className="mt-8 grid grid-cols-3 gap-4">
              <div className="text-center">
                <div className="text-2xl mb-1">⚡</div>
                <p className="text-xs text-gray-600 font-medium">Rápido</p>
              </div>
              <div className="text-center">
                <div className="text-2xl mb-1">🔒</div>
                <p className="text-xs text-gray-600 font-medium">Seguro</p>
              </div>
              <div className="text-center">
                <div className="text-2xl mb-1">📱</div>
                <p className="text-xs text-gray-600 font-medium">Fácil</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
