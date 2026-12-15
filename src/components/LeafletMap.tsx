import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { Pharmacy } from '../types';

interface LeafletMapProps {
  pharmacies: Pharmacy[];
  userCoords?: { lat: number; lng: number } | null;
  selectedId?: number | null;
  onSelectPharmacy?: (id: number) => void;
  heightClass?: string;
}

export function LeafletMap({
  pharmacies,
  userCoords,
  selectedId,
  onSelectPharmacy,
  heightClass = 'h-[420px]',
}: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerRef = useRef<L.LayerGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const initialCenter: [number, number] = userCoords
      ? [userCoords.lat, userCoords.lng]
      : pharmacies.length > 0
        ? [pharmacies[0].latitude, pharmacies[0].longitude]
        : [12.9716, 77.5946];

    const map = L.map(containerRef.current, {
      center: initialCenter,
      zoom: 12,
      scrollWheelZoom: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds: L.LatLngTuple[] = [];

    if (userCoords) {
      bounds.push([userCoords.lat, userCoords.lng]);
      L.circleMarker([userCoords.lat, userCoords.lng], {
        radius: 9,
        color: '#0D9488',
        weight: 3,
        fillColor: '#14B8A6',
        fillOpacity: 0.9,
      })
        .bindPopup('<strong>Your Current Location</strong>')
        .addTo(layer);
    }

    for (const p of pharmacies) {
      bounds.push([p.latitude, p.longitude]);
      const isSelected = selectedId === p.id;
      const marker = L.circleMarker([p.latitude, p.longitude], {
        radius: isSelected ? 11 : 8,
        color: isSelected ? '#172B4D' : p.is_verified ? '#155EEF' : '#D97706',
        weight: isSelected ? 3 : 2,
        fillColor: p.is_verified ? '#155EEF' : '#F59E0B',
        fillOpacity: 0.88,
      });

      const statusLabel = p.is_verified ? 'Verified Pharmacy' : 'Pending Verification';
      const distText = p.distance_km !== undefined && p.distance_km !== null ? `<br/>Distance: ${p.distance_km} km` : '';
      marker.bindPopup(
        `<div style="min-width:180px;font-family:sans-serif;">
          <strong style="color:#172B4D;">${p.name.replace(/</g, '&lt;')}</strong>
          <div style="font-size:12px;color:#475569;margin-top:2px;">${statusLabel}</div>
          <div style="font-size:12px;color:#334155;margin-top:4px;">${p.address_line.replace(/</g, '&lt;')}, ${p.area.replace(/</g, '&lt;')}</div>
          <div style="font-size:12px;color:#0D9488;margin-top:4px;">${p.operating_hours.replace(/</g, '&lt;')}${distText}</div>
        </div>`,
      );

      marker.on('click', () => {
        if (onSelectPharmacy) onSelectPharmacy(p.id);
      });

      marker.addTo(layer);
      if (isSelected) {
        marker.openPopup();
        map.setView([p.latitude, p.longitude], 14, { animate: true });
      }
    }

    if (!selectedId && bounds.length > 1) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    } else if (!selectedId && bounds.length === 1) {
      map.setView(bounds[0], 13);
    }
  }, [pharmacies, userCoords, selectedId, onSelectPharmacy]);

  return (
    <div className={`w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200 bg-slate-100`}>
      <div ref={containerRef} className="w-full h-full" />
    </div>
  );
}
