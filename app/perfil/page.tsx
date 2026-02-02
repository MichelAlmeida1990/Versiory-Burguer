"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Header } from "@/components/layout/header";
import { AddressMap } from "@/components/maps/address-map";
import { customerProfile, CustomerAddress } from "@/lib/customer-profile";
import { customerAuth } from "@/lib/customer-auth";
import { User, MapPin, Phone, Mail, Save, LogOut } from "lucide-react";
import toast from "react-hot-toast";

export default function PerfilPage() {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState(customerProfile.profile);
  const [editingAddress, setEditingAddress] = useState(false);
  const [selectedAddress, setSelectedAddress] = useState<CustomerAddress | null>(null);

  useEffect(() => {
    // Verificar se usuário está logado
    if (!customerAuth.isAuthenticated()) {
      router.push('/');
      return;
    }

    // Carregar perfil
    customerProfile.loadProfile();
    setProfile(customerProfile.profile);
  }, [router]);

  const handleSaveProfile = async () => {
    if (!profile) return;

    setLoading(true);
    try {
      const success = await customerProfile.saveProfile(profile);
      if (success) {
        toast.success("Perfil atualizado com sucesso!");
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

    setLoading(true);
    try {
      const success = await customerProfile.updateAddress(selectedAddress);
      if (success) {
        customerProfile.loadProfile();
        setProfile(customerProfile.profile);
        setEditingAddress(false);
        setSelectedAddress(null);
        toast.success("Endereço atualizado com sucesso!");
      } else {
        toast.error("Erro ao atualizar endereço");
      }
    } catch (error) {
      toast.error("Erro ao atualizar endereço");
    } finally {
      setLoading(false);
    }
  };

  const handleLogout = () => {
    customerAuth.logout();
    customerProfile.clearProfile();
    router.push('/');
  };

  if (!profile) {
    return (
      <div className="min-h-screen bg-gray-50">
        <Header />
        <div className="container mx-auto px-4 py-8">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-red-600 mx-auto mb-4"></div>
            <p>Carregando perfil...</p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      
      <div className="container mx-auto px-4 py-8 max-w-4xl">
        <div className="bg-white rounded-xl shadow-sm border border-gray-200 overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-red-600 to-red-700 text-white p-6">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                <div className="w-16 h-16 bg-white/20 rounded-full flex items-center justify-center">
                  <User className="w-8 h-8" />
                </div>
                <div>
                  <h1 className="text-2xl font-bold">Meu Perfil</h1>
                  <p className="text-red-100">Gerencie seus dados e endereço</p>
                </div>
              </div>
              <button
                onClick={handleLogout}
                className="bg-white/20 hover:bg-white/30 px-4 py-2 rounded-lg transition flex items-center gap-2"
              >
                <LogOut className="w-4 h-4" />
                Sair
              </button>
            </div>
          </div>

          {/* Content */}
          <div className="p-6 space-y-8">
            {/* Dados Pessoais */}
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <User className="w-5 h-5" />
                Dados Pessoais
              </h2>
              
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Nome</label>
                  <input
                    type="text"
                    value={profile.name}
                    onChange={(e) => setProfile({ ...profile, name: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500"
                  />
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Email</label>
                  <input
                    type="email"
                    value={profile.email}
                    disabled
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg bg-gray-50 text-gray-500"
                  />
                  <p className="text-xs text-gray-500 mt-1">Email não pode ser alterado</p>
                </div>
                
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-2">Telefone</label>
                  <input
                    type="tel"
                    value={profile.phone || ''}
                    onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                    className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500"
                    placeholder="(11) 99999-9999"
                  />
                </div>
              </div>

              <div className="mt-4">
                <button
                  onClick={handleSaveProfile}
                  disabled={loading}
                  className="bg-red-600 hover:bg-red-700 disabled:bg-gray-300 text-white px-6 py-2 rounded-lg font-medium transition flex items-center gap-2"
                >
                  <Save className="w-4 h-4" />
                  {loading ? "Salvando..." : "Salvar Dados"}
                </button>
              </div>
            </div>

            {/* Endereço */}
            <div>
              <h2 className="text-lg font-semibold text-gray-900 mb-4 flex items-center gap-2">
                <MapPin className="w-5 h-5" />
                Endereço de Entrega
              </h2>

              {!editingAddress ? (
                <div className="space-y-4">
                  {profile.address ? (
                    <div className="bg-gray-50 rounded-lg p-4">
                      <div className="space-y-2">
                        <p className="font-medium text-gray-900">
                          {profile.address.street}, {profile.address.number}
                          {profile.address.complement && ` - ${profile.address.complement}`}
                        </p>
                        <p className="text-gray-600">
                          {profile.address.neighborhood} - {profile.address.city}/{profile.address.state}
                        </p>
                        <p className="text-gray-600">CEP: {profile.address.zipCode}</p>
                      </div>
                      
                      <div className="mt-4">
                        <button
                          onClick={() => setEditingAddress(true)}
                          className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition"
                        >
                          Alterar Endereço
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4">
                      <p className="text-yellow-800 mb-3">
                        Você ainda não cadastrou seu endereço de entrega.
                      </p>
                      <button
                        onClick={() => setEditingAddress(true)}
                        className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition"
                      >
                        Cadastrar Endereço
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  <AddressMap
                    initialAddress={profile.address || undefined}
                    onAddressSelect={handleAddressSelect}
                  />
                  
                  {selectedAddress && (
                    <div className="bg-blue-50 border border-blue-200 rounded-lg p-4">
                      <h4 className="font-medium text-blue-900 mb-2">Endereço Selecionado:</h4>
                      <div className="text-sm text-blue-800 space-y-1">
                        <p>{selectedAddress.street}, {selectedAddress.number}</p>
                        <p>{selectedAddress.neighborhood} - {selectedAddress.city}/{selectedAddress.state}</p>
                        <p>CEP: {selectedAddress.zipCode}</p>
                      </div>
                      
                      <div className="mt-4 flex gap-2">
                        <button
                          onClick={handleSaveAddress}
                          disabled={loading}
                          className="bg-green-600 hover:bg-green-700 disabled:bg-gray-300 text-white px-4 py-2 rounded-lg text-sm font-medium transition"
                        >
                          {loading ? "Salvando..." : "Confirmar Endereço"}
                        </button>
                        <button
                          onClick={() => {
                            setEditingAddress(false);
                            setSelectedAddress(null);
                          }}
                          className="bg-gray-600 hover:bg-gray-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition"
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
    </div>
  );
}
