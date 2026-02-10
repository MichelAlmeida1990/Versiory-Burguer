"use client";

import { useEffect, useRef, useState } from "react";
import { CustomerAddress } from "@/lib/customer-profile";

interface AddressMapProps {
  initialAddress?: CustomerAddress;
  onAddressSelect: (address: CustomerAddress) => void;
  className?: string;
}

declare global {
  interface Window {
    L: any;
  }
}

export function AddressMap({ initialAddress, onAddressSelect, className = "" }: AddressMapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<any>(null);
  const markerRef = useRef<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Carregar Leaflet (OpenStreetMap gratuito)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const loadLeaflet = async () => {
      try {
        // Carregar CSS do Leaflet
        const leafletCss = document.createElement('link');
        leafletCss.rel = 'stylesheet';
        leafletCss.href = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
        document.head.appendChild(leafletCss);

        // Carregar JS do Leaflet
        const leafletScript = document.createElement('script');
        leafletScript.src = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
        leafletScript.onload = () => {
          setLoading(false);
        };
        document.head.appendChild(leafletScript);
      } catch (err) {
        setError("Erro ao carregar mapa");
        setLoading(false);
      }
    };

    loadLeaflet();
  }, []);

  // Inicializar mapa
  useEffect(() => {
    if (!window.L || !mapRef.current || loading) return;

    // Coordenadas padrão (centro do Brasil)
    const defaultLat = initialAddress?.latitude || -15.8267;
    const defaultLng = initialAddress?.longitude || -47.9218;

    const leafletMap = window.L.map(mapRef.current).setView([defaultLat, defaultLng], 13);

    // Adicionar camada do OpenStreetMap (gratuito)
    window.L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap contributors'
    }).addTo(leafletMap);

    // Adicionar marcador inicial
    if (initialAddress) {
      const initialMarker = window.L.marker([defaultLat, defaultLng]).addTo(leafletMap);
      markerRef.current = initialMarker;
    }

    // Evento de clique no mapa
    leafletMap.on('click', async (e: any) => {
      const { lat, lng } = e.latlng;
      
      // Atualizar marcador
      if (markerRef.current) {
        markerRef.current.setLatLng([lat, lng]);
      } else {
        const newMarker = window.L.marker([lat, lng]).addTo(leafletMap);
        markerRef.current = newMarker;
      }

      // Reverse geocoding (obter endereço a partir das coordenadas)
      try {
        const address = await getAddressFromCoordinates(lat, lng);
        onAddressSelect(address);
      } catch (err) {
        console.error('Erro ao obter endereço:', err);
      }
    });

    setMap(leafletMap);

    return () => {
      if (leafletMap) {
        leafletMap.remove();
      }
    };
  }, [loading, initialAddress, onAddressSelect]);

  // Obter endereço a partir das coordenadas (usando Nominatim - gratuito)
  const getAddressFromCoordinates = async (lat: number, lng: number): Promise<CustomerAddress> => {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1&accept-language=pt-BR`
    );
    
    const data = await response.json();
    
    return {
      street: data.address?.road || '',
      number: data.address?.house_number || '',
      complement: data.address?.suburb || '',
      neighborhood: data.address?.suburb || data.address?.neighbourhood || '',
      city: data.address?.city || data.address?.town || '',
      state: data.address?.state || '',
      zipCode: data.address?.postcode || '',
      latitude: lat,
      longitude: lng
    };
  };

  // Obter localização atual do usuário
  const getCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError("Geolocalização não suportada");
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        
        if (map) {
          map.setView([latitude, longitude], 15);
          
          // Atualizar marcador
          if (markerRef.current) {
            markerRef.current.setLatLng([latitude, longitude]);
          } else {
            const newMarker = window.L.marker([latitude, longitude]).addTo(map);
            markerRef.current = newMarker;
          }

          // Obter endereço
          try {
            const address = await getAddressFromCoordinates(latitude, longitude);
            onAddressSelect(address);
          } catch (err) {
            console.error('Erro ao obter endereço:', err);
          }
        }
      },
      (error) => {
        setError("Não foi possível obter sua localização");
      }
    );
  };

  if (loading) {
    return (
      <div className={`bg-gray-100 rounded-lg flex items-center justify-center h-64 ${className}`}>
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-600 mx-auto mb-2"></div>
          <p className="text-gray-600">Carregando mapa...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className={`bg-red-50 border border-red-200 rounded-lg flex items-center justify-center h-64 ${className}`}>
        <div className="text-center">
          <p className="text-red-600">{error}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-gray-900">Selecione sua localização</h3>
        <button
          onClick={getCurrentLocation}
          className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition"
        >
          📍 Usar minha localização
        </button>
      </div>
      
      <div 
        ref={mapRef} 
        className={`rounded-lg overflow-hidden border-2 border-gray-300 ${className}`}
        style={{ height: '400px', width: '100%' }}
      />
      
      <p className="text-sm text-gray-600">
        💡 Clique no mapa para selecionar seu endereço ou use sua localização atual
      </p>
    </div>
  );
}
