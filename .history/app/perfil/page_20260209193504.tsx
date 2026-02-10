"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Header } from "@/components/layout/header";
import { AddressMap } from "@/components/maps/address-map";
import { CustomerAddress } from "@/lib/customer-profile";
import { useCustomerAuth } from "@/contexts/customer-auth-context";
import type { CustomerProfile as SupabaseCustomerProfile } from "@/lib/customer-auth-supabase";
import { User, MapPin, LogOut, CheckCircle, AlertCircle } from "lucide-react";
import toast from "react-hot-toast";

export default function PerfilPage() {
  const router = useRouter();
  const { user, profile, loading: authLoading, updateProfile, signOut, refreshProfile } = useCustomerAuth();
  const [loading, setLoading] = useState(false);
  const [localProfile, setLocalProfile] = useState<SupabaseCustomerProfile | null>(null);
  const [profileSyncing, setProfileSyncing] = useState(false);
  const [editingAddress, setEditingAddress] = useState(false);
  const [selectedAddress, setSelectedAddress] = useState<CustomerAddress | null>(null);
  const [editingProfile, setEditingProfile] = useState(false);
  const [address, setAddress] = useState<CustomerAddress | null>(null);

  useEffect(() => {
    if (authLoading) return;

    if (!user) {
      router.push("/login");
      return;
    }

    if (profile) {
      setLocalProfile(profile);
    }

    if (typeof window !== "undefined") {
      const addressKey = `customer_address_${user.id}`;
      const savedAddress = localStorage.getItem(addressKey);
      if (savedAddress) {
        try {
          setAddress(JSON.parse(savedAddress));
        } catch (error) {
          console.error("Erro ao carregar endereco:", error);
        }
      }
    }
  }, [authLoading, user, profile, router]);

  const handleSaveProfile = async () => {
    if (!localProfile) return;

    // Validação básica
    if (!localProfile.name?.trim()) {
      toast.error("Nome é obrigatório");
      return;
    }

    if (localProfile.phone && !/^\(\d{2}\)\s?\d{4,5}-\d{4}$/.test(localProfile.phone.replace(/\s/g, ''))) {
      if (localProfile.phone.trim() !== '') {
        toast.error("Telefone inválido. Use o formato: (11) 99999-9999");
        return;
      }
    }

    setLoading(true);
    try {
      const result = await updateProfile({
        name: localProfile.name,
        phone: localProfile.phone,
      });
      if (result.success) {
        setEditingProfile(false);
        toast.success("Perfil atualizado com sucesso! ✓");
      } else {
        toast.error("Erro ao atualizar perfil");
      }
    } catch (error) {
      toast.error("Erro ao atualizar perfil");
    } finally {
      setLoading(false);
    }
  };

  const handleAddressSelect = async (address: CustomerAddress) => {
    setSelectedAddress(address);
  };

  const handleSaveAddress = async () => {
    if (!selectedAddress) return;
    if (!user) return;

    setLoading(true);
    try {
      if (typeof window !== "undefined") {
        const addressKey = `customer_address_${user.id}`;
        localStorage.setItem(addressKey, JSON.stringify(selectedAddress));
      }
      setAddress(selectedAddress);
      if (selectedAddress) {
        setEditingAddress(false);
        setSelectedAddress(null);
        toast.success("Endereço atualizado com sucesso! ✓");
      }
    } catch (error) {
      toast.error("Erro ao atualizar endereço");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = async () => {
    if (user && typeof window !== "undefined") {
      const addressKey = `customer_address_${user.id}`;
      localStorage.removeItem(addressKey);
    }
    await signOut();
    toast.success("Desconectado com sucesso");
    router.push('/');
  };

  if (authLoading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
        <Header />
        <div className="container mx-auto px-4 py-8">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-red-600 mx-auto mb-4"></div>
            <p className="text-gray-600">Carregando perfil...</p>
          </div>
        </div>
      </div>
    );
  }

  if (user && !localProfile) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
        <Header />
        <div className="container mx-auto px-4 py-8">
          <div className="max-w-lg mx-auto text-center bg-white rounded-xl shadow-sm border border-gray-200 p-6">
            <p className="text-gray-700 mb-4">Nao foi possivel carregar seu perfil.</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                onClick={async () => {
                  setProfileSyncing(true);
                  await refreshProfile();
                  setProfileSyncing(false);
                }}
                className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg font-medium transition"
              >
                {profileSyncing ? "Recarregando..." : "Tentar novamente"}
              </button>
              <button
                onClick={handleLogout}
                className="bg-gray-200 hover:bg-gray-300 text-gray-800 px-4 py-2 rounded-lg font-medium transition"
              >
                Sair
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-gray-50 to-gray-100">
      <Header />
      
      <div className="container mx-auto px-4 py-8 max-w-5xl">
        {/* Header Card */}
        <div className="bg-gradient-to-r from-red-600 to-red-700 text-white rounded-2xl p-8 mb-8 shadow-lg">
          <div className="flex items-center justify-between flex-wrap gap-4">
            <div className="flex items-center gap-6">
              <div className="w-20 h-20 bg-white/20 rounded-full flex items-center justify-center ring-4 ring-white/30">
                <User className="w-10 h-10" />
              </div>
              <div>
                <h1 className="text-4xl font-bold">{localProfile?.name}</h1>
                {localProfile?.created_at && (
                  <p className="text-red-100 text-sm mt-1">
                    Cliente desde {new Date(localProfile.created_at).toLocaleDateString('pt-BR')}
                  </p>
                )}
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="bg-white/20 hover:bg-white/30 backdrop-blur-sm px-6 py-3 rounded-xl transition flex items-center gap-2 font-medium"
            >
              <LogOut className="w-4 h-4" />
              Sair
            </button>
          </div>
        </div>

        {/* Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Dados Pessoais */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden h-full">
              <div className="bg-gradient-to-br from-blue-50 to-blue-100 px-6 py-4 border-b border-gray-200">
                <div className="flex items-center gap-2">
                  <User className="w-5 h-5 text-blue-600" />
                  <h2 className="text-lg font-bold text-gray-900">Dados Pessoais</h2>
                </div>
              </div>
              
              <div className="p-6 space-y-4">
                {!editingProfile ? (
                  <>
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Nome</p>
                      <p className="text-lg font-semibold text-gray-900">{localProfile?.name}</p>
                    </div>
                    
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">E-mail</p>
                      <div className="flex items-center gap-2">
                        <p className="text-sm text-gray-600 break-all">{localProfile?.email}</p>
                        <CheckCircle className="w-4 h-4 text-green-500 flex-shrink-0" />
                      </div>
                    </div>
                    
                    <div>
                      <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Telefone</p>
                      {localProfile?.phone ? (
                        <p className="text-sm text-gray-600 font-medium">{localProfile.phone}</p>
                      ) : (
                        <p className="text-sm text-gray-400 italic">Não informado</p>
                      )}
                    </div>

                    <button
                      onClick={() => setEditingProfile(true)}
                      className="w-full mt-4 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg font-medium transition"
                    >
                      Editar Dados
                    </button>
                  </>
                ) : (
                  <>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide mb-2">Nome</label>
                      <input
                        type="text"
                        value={localProfile?.name || ""}
                        onChange={(e) => setLocalProfile((prev) => prev ? ({ ...prev, name: e.target.value }) : prev)}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                      />
                    </div>
                    
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 uppercase tracking-wide mb-2">Telefone</label>
                      <input
                        type="tel"
                        value={localProfile?.phone || ''}
                        onChange={(e) => setLocalProfile((prev) => prev ? ({ ...prev, phone: e.target.value }) : prev)}
                        className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                        placeholder="(11) 99999-9999"
                      />
                    </div>

                    <div className="flex gap-2 pt-2">
                      <button
                        onClick={handleSaveProfile}
                        disabled={loading}
                        className="flex-1 bg-green-600 hover:bg-green-700 disabled:bg-gray-300 text-white px-4 py-2 rounded-lg font-medium transition text-sm"
                      >
                        {loading ? "Salvando..." : "Salvar"}
                      </button>
                      <button
                        onClick={() => setEditingProfile(false)}
                        className="flex-1 bg-gray-300 hover:bg-gray-400 text-gray-900 px-4 py-2 rounded-lg font-medium transition text-sm"
                      >
                        Cancelar
                      </button>
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Endereço de Entrega */}
          <div className="lg:col-span-2">
            <div className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
              <div className="bg-gradient-to-br from-green-50 to-green-100 px-6 py-4 border-b border-gray-200">
                <div className="flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-green-600" />
                  <h2 className="text-lg font-bold text-gray-900">Endereço de Entrega</h2>
                </div>
              </div>

              <div className="p-6">
                {!editingAddress ? (
                  <div className="space-y-4">
                    {address ? (
                      <>
                        <div className="bg-gradient-to-br from-green-50 to-green-100 rounded-xl p-5 border border-green-200">
                          <div className="flex items-start gap-3">
                            <CheckCircle className="w-5 h-5 text-green-600 flex-shrink-0 mt-0.5" />
                            <div className="flex-1">
                              <p className="font-semibold text-gray-900 mb-1">
                                {address.street}, {address.number}
                                {address.complement && ` - ${address.complement}`}
                              </p>
                              <p className="text-sm text-gray-700 mb-1">
                                {address.neighborhood}
                              </p>
                              <p className="text-sm text-gray-600">
                                {address.city}/{address.state} - CEP: {address.zipCode}
                              </p>
                            </div>
                          </div>
                        </div>
                        
                        <button
                          onClick={() => setEditingAddress(true)}
                          className="w-full bg-green-600 hover:bg-green-700 text-white px-4 py-3 rounded-lg font-medium transition"
                        >
                          Alterar Endereço
                        </button>
                      </>
                    ) : (
                      <>
                        <div className="bg-gradient-to-br from-amber-50 to-amber-100 rounded-xl p-5 border border-amber-200">
                          <div className="flex items-start gap-3">
                            <AlertCircle className="w-5 h-5 text-amber-600 flex-shrink-0 mt-0.5" />
                            <div>
                              <p className="font-semibold text-amber-900 mb-1">
                                Endereço não cadastrado
                              </p>
                              <p className="text-sm text-amber-800">
                                Cadastre seu endereço para poder receber pedidos de entrega.
                              </p>
                            </div>
                          </div>
                        </div>
                        <button
                          onClick={() => setEditingAddress(true)}
                          className="w-full bg-green-600 hover:bg-green-700 text-white px-4 py-3 rounded-lg font-medium transition"
                        >
                          Cadastrar Endereço
                        </button>
                      </>
                    )}
                  </div>
                ) : (
                  <div className="space-y-4">
                    <AddressMap
                      initialAddress={address || undefined}
                      onAddressSelect={handleAddressSelect}
                    />
                    
                    {selectedAddress && (
                      <div className="bg-gradient-to-br from-blue-50 to-blue-100 rounded-xl p-5 border border-blue-200">
                        <h4 className="font-semibold text-blue-900 mb-3">Endereço Selecionado:</h4>
                        <div className="text-sm text-blue-800 space-y-1 mb-4">
                          <p className="font-medium">{selectedAddress.street}, {selectedAddress.number}</p>
                          {selectedAddress.complement && <p>{selectedAddress.complement}</p>}
                          <p>{selectedAddress.neighborhood}</p>
                          <p>{selectedAddress.city}/{selectedAddress.state} - CEP: {selectedAddress.zipCode}</p>
                        </div>
                        
                        <div className="flex gap-2">
                          <button
                            onClick={handleSaveAddress}
                            disabled={loading}
                            className="flex-1 bg-green-600 hover:bg-green-700 disabled:bg-gray-300 text-white px-4 py-2 rounded-lg font-medium transition"
                          >
                            {loading ? "Salvando..." : "Confirmar Endereço"}
                          </button>
                          <button
                            onClick={() => {
                              setEditingAddress(false);
                              setSelectedAddress(null);
                            }}
                            className="flex-1 bg-gray-600 hover:bg-gray-700 text-white px-4 py-2 rounded-lg font-medium transition"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Info Footer */}
        <div className="mt-8 bg-gradient-to-r from-blue-50 to-indigo-50 rounded-2xl p-6 border border-blue-200">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-blue-800">
              <p className="font-semibold mb-1">Seus dados estão protegidos</p>
              <p>Utilizamos criptografia de ponta a ponta para proteger suas informações pessoais.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
