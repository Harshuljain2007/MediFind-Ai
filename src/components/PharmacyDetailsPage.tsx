import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Bookmark, Clock, ExternalLink, MapPin, Phone, Search } from 'lucide-react';
import { apiFetch, availabilityLabel, formatCurrency, formatTimestamp } from '../lib/api';
import type { AppView, Medicine, Pharmacy, User } from '../types';
import { LeafletMap } from './LeafletMap';

interface PharmacyDetailsPageProps {
  pharmacyId: number;
  user: User | null;
  onNavigate: (view: AppView) => void;
  onRequireAuth: () => void;
}

interface PharmacyStockRow {
  inventory_id: number;
  medicine: Medicine;
  quantity: number;
  listed_price: number;
  currency: string;
  availability_status: string;
  last_stock_update: string;
  is_stale: boolean;
}

export function PharmacyDetailsPage({ pharmacyId, user, onNavigate, onRequireAuth }: PharmacyDetailsPageProps) {
  const [pharmacy, setPharmacy] = useState<Pharmacy | null>(null);
  const [inventory, setInventory] = useState<PharmacyStockRow[]>([]);
  const [isFavorite, setIsFavorite] = useState(false);
  const [filterText, setFilterText] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    apiFetch<{ pharmacy: Pharmacy; inventory: PharmacyStockRow[]; is_favorite: boolean }>(`/api/pharmacies/${pharmacyId}`)
      .then((res) => {
        setPharmacy(res.pharmacy);
        setInventory(res.inventory);
        setIsFavorite(res.is_favorite);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load pharmacy details.'))
      .finally(() => setLoading(false));
  }, [pharmacyId, user]);

  const handleToggleFavorite = async () => {
    if (!user) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiFetch<{ saved: boolean }>(`/api/pharmacies/${pharmacyId}/favorite`, {
        method: 'POST',
      });
      setIsFavorite(res.saved);
    } catch {
      // ignore transient error
    }
  };

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        <div className="h-56 bg-white rounded-xl border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (error || !pharmacy) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        <div className="p-6 bg-white rounded-xl border border-red-200 text-sm text-red-800">
          {error || 'Pharmacy not found.'}
        </div>
      </div>
    );
  }

  const filtered = inventory.filter((row) => {
    const q = filterText.trim().toLowerCase();
    if (!q) return true;
    return (
      row.medicine.generic_name.toLowerCase().includes(q) ||
      row.medicine.normalized_composition.toLowerCase().includes(q)
    );
  });

  const mapsUrl = `https://www.openstreetmap.org/?mlat=${pharmacy.latitude}&mlon=${pharmacy.longitude}#map=16/${pharmacy.latitude}/${pharmacy.longitude}`;

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <button
        type="button"
        onClick={() => onNavigate({ page: 'nearby' })}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#172B4D] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Nearby Pharmacies
      </button>

      {/* Pharmacy Header + Map */}
      <div className="grid lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">
                  {pharmacy.is_verified ? 'Verified Participating Pharmacy' : 'Pending Verification'}
                  {pharmacy.is_demo ? ' · DEMO Pharmacy Record' : ''}
                </p>
                <h1 className="mt-1 font-display text-2xl font-bold text-[#172B4D]">{pharmacy.name}</h1>
              </div>
              <button
                type="button"
                onClick={handleToggleFavorite}
                className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isFavorite
                    ? 'bg-[#155EEF] text-white border-[#155EEF]'
                    : 'bg-white text-[#172B4D] border-slate-300 hover:bg-slate-50'
                }`}
              >
                <Bookmark className="w-3.5 h-3.5" />
                {isFavorite ? 'Saved' : 'Save Pharmacy'}
              </button>
            </div>

            <div className="mt-5 space-y-2.5 text-sm text-slate-700">
              <p className="flex items-start gap-2">
                <MapPin className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                <span>
                  {pharmacy.address_line}, {pharmacy.area}, {pharmacy.city}, {pharmacy.state} — {pharmacy.pin_code}
                </span>
              </p>
              <p className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{pharmacy.phone}</span>
              </p>
              <p className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-slate-400 shrink-0" />
                <span>{pharmacy.operating_hours}</span>
              </p>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-500">
            <span>License Ref: {pharmacy.license_number}</span>
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#155EEF] hover:underline"
            >
              Open Directions in OpenStreetMap <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        </div>

        <div className="lg:col-span-5">
          <LeafletMap pharmacies={[pharmacy]} selectedId={pharmacy.id} heightClass="h-full min-h-[260px]" />
        </div>
      </div>

      {/* Pharmacy Medicine Inventory */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-lg font-bold text-[#172B4D]">Reported Generic Inventory</h2>
            <p className="text-xs text-slate-500">
              Showing {filtered.length} of {inventory.length} listed formulations
            </p>
          </div>
          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filter pharmacy stock..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Medicine & Composition</th>
                <th className="py-3 px-4">Form & Strength</th>
                <th className="py-3 px-4 text-right">Listed Price</th>
                <th className="py-3 px-4">Reported Status</th>
                <th className="py-3 px-4">Last Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {filtered.map((row) => {
                const avail = availabilityLabel(row.availability_status);
                return (
                  <tr key={row.inventory_id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onNavigate({ page: 'medicine', id: row.medicine.id })}
                        className="font-semibold text-[#155EEF] hover:underline text-left cursor-pointer"
                      >
                        {row.medicine.generic_name}
                      </button>
                      <p className="text-xs text-slate-500">{row.medicine.normalized_composition}</p>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-700 tabular-nums">
                      {row.medicine.dosage_form} · {row.medicine.strength}
                    </td>
                    <td className="py-3 px-4 text-right font-semibold text-[#172B4D] tabular-nums">
                      {formatCurrency(row.listed_price, row.currency)}
                    </td>
                    <td className="py-3 px-4">
                      <span className={`inline-block px-2 py-0.5 text-xs font-semibold rounded border ${avail.surfaceColor} ${avail.textColor}`}>
                        {avail.text} ({row.quantity})
                      </span>
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 tabular-nums">
                      <div>{formatTimestamp(row.last_stock_update)}</div>
                      {row.is_stale && (
                        <div className="inline-flex items-center gap-1 text-amber-700 font-medium mt-0.5">
                          <AlertTriangle className="w-3 h-3" />
                          Not recently confirmed
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
