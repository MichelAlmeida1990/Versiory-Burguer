"use client";

import { useEffect, useRef, useState } from "react";
import type * as Leaflet from "leaflet";
import "leaflet/dist/leaflet.css";
import markerIcon from "leaflet/dist/images/marker-icon.png";
import markerIcon2x from "leaflet/dist/images/marker-icon-2x.png";
import markerShadow from "leaflet/dist/images/marker-shadow.png";
import { CustomerAddress } from "@/lib/customer-profile";

interface AddressMapProps {
  initialAddress?: CustomerAddress;
  onAddressSelect: (address: CustomerAddress) => void;
  className?: string;
}

// Leaflet via npm (lote D): sem script/CSS de CDN (unpkg sem SRI).
async function getAddressFromCoordinates(lat: number, lng: number): Promise<CustomerAddress> {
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
}

export function AddressMap({ initialAddress, onAddressSelect, className = "" }: AddressMapProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const leafletRef = useRef<typeof Leaflet | null>(null);
  const mapInstanceRef = useRef<Leaflet.Map | null>(null);
  const markerRef = useRef<Leaflet.Marker | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const L = (await import("leaflet")).default;
        if (cancelled || !mapRef.current) return;
        leafletRef.current = L;
        L.Icon.Default.mergeOptions({
          iconUrl: markerIcon.src,
          iconRetinaUrl: markerIcon2x.src,
          shadowUrl: markerShadow.src,
        });
        const defaultLat = initialAddress?.latitude || -15.8267;
        const defaultLng = initialAddress?.longitude || -47.9218;
        const map = L.map(mapRef.current).setView([defaultLat, defaultLng], 13);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '© OpenStreetMap contributors'
        }).addTo(map);
        if (initialAddress) {
          markerRef.current = L.marker([defaultLat, defaultLng]).addTo(map);
        }
        map.on('click', async (e: Leaflet.LeafletMouseEvent) => {
          const { lat, lng } = e.latlng;
          if (markerRef.current) markerRef.current.setLatLng([lat, lng]);
          else markerRef.current = L.marker([lat, lng]).addTo(map);
          try {
            onAddressSelect(await getAddressFromCoordinates(lat, lng));
          } catch (err) {
            console.error('Erro ao obter endereço:', err);
          }
        });
        mapInstanceRef.current = map;
        setLoading(false);
      } catch {
        if (!cancelled) {
          setError("Erro ao carregar mapa");
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
      mapInstanceRef.current?.remove();
      mapInstanceRef.current = null;
    };
    // Mapa monta uma vez; troca de endereco inicial nao recria a instancia.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const getCurrentLocation = () => {
    if (!navigator.geolocation) {
      setError("Geolocalização não suportada");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const { latitude, longitude } = position.coords;
        const L = leafletRef.current;
        const map = mapInstanceRef.current;
        if (L && map) {
          map.setView([latitude, longitude], 15);
          if (markerRef.current) markerRef.current.setLatLng([latitude, longitude]);
          else markerRef.current = L.marker([latitude, longitude]).addTo(map);
          try {
            onAddressSelect(await getAddressFromCoordinates(latitude, longitude));
          } catch (err) {
            console.error('Erro ao obter endereço:', err);
          }
        }
      },
      () => setError("Não foi possível obter sua localização")
    );
  };

  if (error) {
    return (
      <div className={`bg-red-50 border border-red-200 rounded-lg flex items-center justify-center h-64 ${className}`}>
        <p className="text-red-600">{error}</p>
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
      {loading && <p className="text-gray-600 text-sm">Carregando mapa...</p>}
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
