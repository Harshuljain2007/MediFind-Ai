import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, MapPin, Navigation, Phone, Search } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AppView, Pharmacy } from '../types';
import { LeafletMap } from './LeafletMap';

interface NearbyPharmaciesPageProps {
  onNavigate: (view: AppView) => void;
}

export function NearbyPharmaciesPage({ onNavigate }: NearbyPharmaciesPageProps) {
  const [areaQuery, setAreaQuery] = useState('');
  const [radiusKm, setRadiusKm] = useState(25);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoMessage, setGeoMessage] = useState<string>('Share your location for exact distance sorting, or search by city, area, or PIN code.');
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  const loadNearby = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (areaQuery.trim()) params.set('q', areaQuery.trim());
      params.set('radius_km', String(radiusKm));
      if (userCoords) {
        params.set('lat', String(userCoords.lat));
        params.set('lng', String(userCoords.lng));
      }
      const res = await apiFetch<{ pharmacies: Pharmacy[] }>(`/api/pharmacies/nearby?${params.toString()}`);
      setPharmacies(res.pharmacies);
    } catch {
      setPharmacies([]);
    } finally {
      setLoading(false);
    }
  }, [areaQuery, radiusKm, userCoords]);

  useEffect(() => {
    loadNearby();
  }, [loadNearby]);

  const handleRequestLocation = () => {
    if (!navigator.geolocation) {
      setGeoMessage('Browser geolocation is unavailable. Use manual area or PIN search.');
      return;
    }
    setGeoMessage('Requesting location permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setGeoMessage('Showing participating pharmacies sorted by distance from your current location.');
      },
      () => {
        setGeoMessage('Location permission denied. Showing pharmacies matching your manual city, area, or PIN code.');
      },
      { timeout: 8000 },
    );
  };

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    loadNearby();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#172B4D]">
            Nearby Participating Pharmacies
          </h1>
          <p className="mt-1 text-sm text-slate-600">{geoMessage}</p>
        </div>
        <button
          type="button"
          onClick={handleRequestLocation}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Navigation className="w-3.5 h-3.5" />
          {userCoords ? 'Refresh Current Location' : 'Share My Location'}
        </button>
      </div>

      {/* Filter Bar */}
      <form onSubmit={handleSearchSubmit} className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
          <input
            type="text"
            value={areaQuery}
            onChange={(e) => setAreaQuery(e.target.value)}
            placeholder="Filter by city, area, pharmacy name, or PIN code (e.g. Indiranagar, 560038)"
            className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
          />
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label className="text-xs font-medium text-slate-600 whitespace-nowrap">Radius:</label>
          <select
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-[#155EEF]"
          >
            <option value={5}>5 km</option>
            <option value={10}>10 km</option>
            <option value={25}>25 km</option>
            <option value={50}>50 km</option>
          </select>
        </div>

        <button
          type="submit"
          className="px-4 py-2 text-sm font-semibold text-[#172B4D] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Filter Outlets
        </button>
      </form>

      {/* Split Map + List Layout */}
      <div className="grid lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7">
          <LeafletMap
            pharmacies={pharmacies}
            userCoords={userCoords}
            selectedId={selectedId}
            onSelectPharmacy={setSelectedId}
            heightClass="h-[460px] lg:h-[560px]"
          />
        </div>

        <div className="lg:col-span-5 space-y-3 max-h-[560px] overflow-y-auto pr-1">
          {loading ? (
            <div className="h-32 bg-white rounded-xl border border-slate-200 animate-pulse" />
          ) : pharmacies.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-6 text-center text-sm text-slate-600">
              No pharmacies matched your current radius or area filter. Increase radius or clear the search input.
            </div>
          ) : (
            pharmacies.map((p) => {
              const mapsUrl = `https://www.openstreetmap.org/?mlat=${p.latitude}&mlon=${p.longitude}#map=16/${p.latitude}/${p.longitude}`;
              const isSelected = selectedId === p.id;
              return (
                <div
                  key={p.id}
                  onClick={() => setSelectedId(p.id)}
                  className={`bg-white rounded-xl border p-4 transition-colors cursor-pointer ${
                    isSelected ? 'border-[#155EEF] bg-blue-50/20' : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">
                        {p.is_verified ? 'Verified Outlet' : 'Pending Verification'}
                        {p.is_demo ? ' · DEMO' : ''}
                      </p>
                      <h2 className="font-display font-semibold text-[#172B4D] mt-0.5">{p.name}</h2>
                    </div>
                    {p.distance_km !== null && p.distance_km !== undefined && (
                      <span className="text-xs font-mono font-semibold text-[#155EEF] tabular-nums shrink-0">
                        {p.distance_km} km
                      </span>
                    )}
                  </div>

                  <p className="mt-1.5 text-xs text-slate-600 flex items-start gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" />
                    <span>
                      {p.address_line}, {p.area}, {p.city} — {p.pin_code}
                    </span>
                  </p>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span className="inline-flex items-center gap-1">
                      <Phone className="w-3 h-3" />
                      {p.phone}
                    </span>
                    <span className="text-[#0D9488] font-medium tabular-nums">
                      {p.available_medicines_count ?? 0} available generics
                    </span>
                  </div>

                  <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onNavigate({ page: 'pharmacy', id: p.id });
                      }}
                      className="text-xs font-semibold text-[#155EEF] hover:underline cursor-pointer"
                    >
                      View Pharmacy Inventory
                    </button>
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-[#172B4D]"
                    >
                      Directions <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
