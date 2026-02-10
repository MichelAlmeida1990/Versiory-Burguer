"use client";

import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import { Home, Briefcase, Plus, Trash2, Edit2 } from "lucide-react";

interface Address {
  id: string;
  street: string;
  number: string;
  complement?: string;
  neighborhood: string;
  city: string;
  state: string;
  zip_code: string;
  type: 'home' | 'work' | 'other';
  is_default: boolean;
}

interface AddressManagerProps {
  userId: string;
  onAddressSelect?: (address: Address) => void;
}

export function AddressManager({ userId, onAddressSelect }: AddressManagerProps) {
  const [addresses, setAddresses] = useState<Address[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [editingAddress, setEditingAddress] = useState<Address | null>(null);
  const [formData, setFormData] = useState({
    street: "",
    number: "",
    complement: "",
    neighborhood: "",
    city: "",
    state: "",
    zip_code: "",
    type: 'home' as 'home' | 'work' | 'other',
    is_default: false
  });

  const loadAddresses = useCallback(async () => {
    try {
      const { data, error } = await supabase
        .from("user_addresses")
        .select("*")
        .eq("user_id", userId)
        .order("is_default", { ascending: false });

      if (error) throw error;
      setAddresses(data || []);
    } catch (error) {
      console.error("Erro ao carregar endereços:", error);
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadAddresses();
  }, [loadAddresses]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);

    try {
      if (editingAddress) {
        // Editar endereço
        const { error } = await supabase
          .from("user_addresses")
          .update({
            ...formData,
            updated_at: new Date().toISOString()
          })
          .eq("id", editingAddress.id);

        if (error) throw error;
      } else {
        // Se for o padrão, remover padrão dos outros
        if (formData.is_default) {
          await supabase
            .from("user_addresses")
            .update({ is_default: false })
            .eq("user_id", userId);
        }

        // Criar novo endereço
        const { error } = await supabase
          .from("user_addresses")
          .insert({
            ...formData,
            user_id: userId,
            created_at: new Date().toISOString()
          });

        if (error) throw error;
      }

      setShowForm(false);
      setEditingAddress(null);
      setFormData({
        street: "",
        number: "",
        complement: "",
        neighborhood: "",
        city: "",
        state: "",
        zip_code: "",
        type: 'home',
        is_default: false
      });
      loadAddresses();
    } catch (error) {
      console.error("Erro ao salvar endereço:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Tem certeza que deseja excluir este endereço?")) return;

    try {
      const { error } = await supabase
        .from("user_addresses")
        .delete()
        .eq("id", id);

      if (error) throw error;
      loadAddresses();
    } catch (error) {
      console.error("Erro ao excluir endereço:", error);
    }
  };

  const handleSetDefault = async (id: string) => {
    try {
      // Remover padrão de todos
      await supabase
        .from("user_addresses")
        .update({ is_default: false })
        .eq("user_id", userId);

      // Definir novo padrão
      await supabase
        .from("user_addresses")
        .update({ is_default: true })
        .eq("id", id);

      loadAddresses();
    } catch (error) {
      console.error("Erro ao definir endereço padrão:", error);
    }
  };

  const getAddressIcon = (type: string) => {
    switch (type) {
      case 'home': return <Home className="w-4 h-4" />;
      case 'work': return <Briefcase className="w-4 h-4" />;
      default: return <Home className="w-4 h-4" />;
    }
  };

  const getAddressLabel = (type: string) => {
    switch (type) {
      case 'home': return 'Casa';
      case 'work': return 'Trabalho';
      default: return 'Outro';
    }
  };

  if (loading) {
    return <div className="text-center py-4">Carregando endereços...</div>;
  }

  return (
    <div className="space-y-4">
      {/* Lista de Endereços */}
      <div className="space-y-3">
        {addresses.map((address) => (
          <div
            key={address.id}
            className={`border rounded-lg p-4 cursor-pointer transition ${
              address.is_default 
                ? 'border-red-500 bg-red-50' 
                : 'border-gray-200 hover:border-gray-300'
            }`}
            onClick={() => onAddressSelect?.(address)}
          >
            <div className="flex items-start justify-between">
              <div className="flex-1">
                <div className="flex items-center gap-2 mb-2">
                  {getAddressIcon(address.type)}
                  <span className="font-medium">{getAddressLabel(address.type)}</span>
                  {address.is_default && (
                    <span className="bg-red-500 text-white text-xs px-2 py-1 rounded">
                      Padrão
                    </span>
                  )}
                </div>
                <p className="text-sm text-gray-600">
                  {address.street}, {address.number}
                  {address.complement && ` - ${address.complement}`}
                </p>
                <p className="text-sm text-gray-600">
                  {address.neighborhood} - {address.city}/{address.state}
                </p>
                <p className="text-sm text-gray-600">CEP: {address.zip_code}</p>
              </div>
              <div className="flex gap-2">
                {!address.is_default && (
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleSetDefault(address.id);
                    }}
                    className="text-blue-600 hover:text-blue-700 text-sm"
                  >
                    Definir padrão
                  </button>
                )}
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingAddress(address);
                    setFormData({
                      street: address.street,
                      number: address.number,
                      complement: address.complement || "",
                      neighborhood: address.neighborhood,
                      city: address.city,
                      state: address.state,
                      zip_code: address.zip_code,
                      type: address.type,
                      is_default: address.is_default
                    });
                    setShowForm(true);
                  }}
                  className="text-gray-600 hover:text-gray-700"
                >
                  <Edit2 className="w-4 h-4" />
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDelete(address.id);
                  }}
                  className="text-red-600 hover:text-red-700"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Botão Adicionar */}
      {!showForm && (
        <button
          onClick={() => setShowForm(true)}
          className="w-full border-2 border-dashed border-gray-300 rounded-lg p-4 text-gray-600 hover:border-gray-400 hover:text-gray-700 transition flex items-center justify-center gap-2"
        >
          <Plus className="w-4 h-4" />
          Adicionar Endereço
        </button>
      )}

      {/* Formulário */}
      {showForm && (
        <form onSubmit={handleSubmit} className="border rounded-lg p-4 space-y-4">
          <h3 className="font-medium">
            {editingAddress ? "Editar Endereço" : "Novo Endereço"}
          </h3>
          
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Tipo</label>
              <select
                value={formData.type}
                onChange={(e) => setFormData({...formData, type: e.target.value as any})}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              >
                <option value="home">Casa</option>
                <option value="work">Trabalho</option>
                <option value="other">Outro</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">CEP</label>
              <input
                type="text"
                value={formData.zip_code}
                onChange={(e) => setFormData({...formData, zip_code: e.target.value})}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium mb-1">Rua</label>
            <input
              type="text"
              value={formData.street}
              onChange={(e) => setFormData({...formData, street: e.target.value})}
              className="w-full border border-gray-300 rounded-lg px-3 py-2"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Número</label>
              <input
                type="text"
                value={formData.number}
                onChange={(e) => setFormData({...formData, number: e.target.value})}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Complemento</label>
              <input
                type="text"
                value={formData.complement}
                onChange={(e) => setFormData({...formData, complement: e.target.value})}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Bairro</label>
              <input
                type="text"
                value={formData.neighborhood}
                onChange={(e) => setFormData({...formData, neighborhood: e.target.value})}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
                required
              />
            </div>
            <div>
              <label className="block text-sm font-medium mb-1">Cidade</label>
              <input
                type="text"
                value={formData.city}
                onChange={(e) => setFormData({...formData, city: e.target.value})}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium mb-1">Estado</label>
              <input
                type="text"
                value={formData.state}
                onChange={(e) => setFormData({...formData, state: e.target.value})}
                className="w-full border border-gray-300 rounded-lg px-3 py-2"
                maxLength={2}
                required
              />
            </div>
            <div className="flex items-center">
              <input
                type="checkbox"
                id="is_default"
                checked={formData.is_default}
                onChange={(e) => setFormData({...formData, is_default: e.target.checked})}
                className="mr-2"
              />
              <label htmlFor="is_default" className="text-sm">
                Endereço padrão
              </label>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="submit"
              className="flex-1 bg-red-600 hover:bg-red-700 text-white py-2 rounded-lg font-medium transition"
            >
              {editingAddress ? "Atualizar" : "Salvar"}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowForm(false);
                setEditingAddress(null);
              }}
              className="flex-1 border border-gray-300 hover:bg-gray-50 py-2 rounded-lg font-medium transition"
            >
              Cancelar
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
