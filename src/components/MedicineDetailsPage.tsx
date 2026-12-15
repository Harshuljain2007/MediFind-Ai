import { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, ExternalLink, MapPin, Phone } from 'lucide-react';
import { apiFetch, availabilityLabel, formatCurrency, formatTimestamp } from '../lib/api';
import type { AppView, Medicine, Pharmacy } from '../types';

interface MedicineDetailsPageProps {
  medicineId: number;
  onNavigate: (view: AppView) => void;
}

interface PharmacyListing {
  inventory_id: number;
  pharmacy: Pharmacy;
  quantity: number;
  listed_price: number;
  currency: string;
  availability_status: string;
  last_stock_update: string;
  is_stale: boolean;
  availability_note: string;
}

export function MedicineDetailsPage({ medicineId, onNavigate }: MedicineDetailsPageProps) {
  const [medicine, setMedicine] = useState<Medicine | null>(null);
  const [listings, setListings] = useState<PharmacyListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    apiFetch<{ medicine: Medicine; listings: PharmacyListing[] }>(`/api/medicines/${medicineId}/pharmacies`)
      .then((res) => {
        setMedicine(res.medicine);
        setListings(res.listings);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load medicine details.'))
      .finally(() => setLoading(false));
  }, [medicineId]);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        <div className="h-48 bg-white rounded-xl border border-slate-200 animate-pulse" />
      </div>
    );
  }

  if (error || !medicine) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
        <div className="p-6 bg-white rounded-xl border border-red-200 text-sm text-red-800">
          {error || 'Medicine not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <button
        type="button"
        onClick={() => onNavigate({ page: 'search' })}
        className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#172B4D] cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to Medicine Search
      </button>

      {/* Catalog Summary Card */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>{medicine.category_name}</span>
          <span aria-hidden="true">·</span>
          <span>{medicine.dosage_form}</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">{medicine.strength}</span>
          <span aria-hidden="true">·</span>
          <span>Pack: {medicine.pack_size}</span>
          {medicine.is_demo && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-medium text-slate-700">DEMO Catalog Entry</span>
            </>
          )}
        </div>

        <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-[#172B4D]">
          {medicine.generic_name}
        </h1>
        <p className="mt-2 text-sm text-slate-700">{medicine.description}</p>

        <div className="mt-6 grid sm:grid-cols-2 lg:grid-cols-4 gap-4 pt-6 border-t border-slate-100 text-sm">
          <div>
            <p className="text-xs text-slate-500">Normalized Composition</p>
            <p className="mt-1 font-semibold text-[#172B4D]">{medicine.normalized_composition}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Common Brand References</p>
            <p className="mt-1 font-medium text-[#172B4D]">{medicine.brand_examples || 'Generic formulation'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Manufacturer / Reference</p>
            <p className="mt-1 font-medium text-[#172B4D]">{medicine.manufacturer || 'Standard Generic'}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">Dispensing & Storage</p>
            <p className="mt-1 font-medium text-[#172B4D]">
              {medicine.requires_prescription ? 'Prescription Required' : 'OTC / Non-Rx'}
            </p>
            {medicine.storage_instructions && (
              <p className="mt-0.5 text-xs text-slate-500">{medicine.storage_instructions}</p>
            )}
          </div>
        </div>

        {/* Active Ingredients Breakdown */}
        <div className="mt-6 pt-6 border-t border-slate-100">
          <h2 className="font-display text-sm font-semibold text-[#172B4D] mb-3">
            Active Pharmaceutical Ingredients (APIs)
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {medicine.ingredients.map((ing) => (
              <div key={ing.id} className="p-3 rounded-lg bg-[#F8FAFC] border border-slate-200 flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold text-[#172B4D]">{ing.ingredient_name}</p>
                  <p className="text-xs text-slate-500 font-mono">{ing.normalized_name}</p>
                </div>
                <span className="text-xs font-mono font-semibold text-[#0D9488] tabular-nums">
                  {ing.strength_value}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Participating Pharmacies Stock Table */}
      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="font-display text-lg font-bold text-[#172B4D]">
              Participating Pharmacies Carrying This Formulation
            </h2>
            <p className="text-xs text-slate-500">
              Listed prices and stock quantities are reported by pharmacies. Call ahead to confirm before travel.
            </p>
          </div>
          <span className="text-xs font-medium text-slate-600 tabular-nums">
            {listings.length} outlets listed
          </span>
        </div>

        {listings.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-600">
            No participating pharmacies currently list stock for this medicine.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {listings.map((item) => {
              const avail = availabilityLabel(item.availability_status);
              const mapsUrl = `https://www.openstreetmap.org/?mlat=${item.pharmacy.latitude}&mlon=${item.pharmacy.longitude}#map=16/${item.pharmacy.latitude}/${item.pharmacy.longitude}`;
              return (
                <div key={item.inventory_id} className="p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate({ page: 'pharmacy', id: item.pharmacy.id })}
                        className="font-display font-semibold text-[#155EEF] hover:underline cursor-pointer"
                      >
                        {item.pharmacy.name}
                      </button>
                      <span className="text-xs text-slate-500">
                        {item.pharmacy.is_verified ? 'Verified' : 'Pending Verification'}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      {item.pharmacy.address_line}, {item.pharmacy.area}, {item.pharmacy.city} — {item.pharmacy.pin_code}
                    </p>
                    <p className="text-xs text-slate-500 flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <Phone className="w-3.5 h-3.5" />
                        {item.pharmacy.phone}
                      </span>
                      <span>{item.pharmacy.operating_hours}</span>
                      <a
                        href={mapsUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#0D9488] font-medium hover:underline"
                      >
                        Directions <ExternalLink className="w-3 h-3" />
                      </a>
                    </p>
                  </div>

                  <div className="flex flex-row md:flex-col items-center md:items-end justify-between gap-2 shrink-0">
                    <p className="font-display text-lg font-bold text-[#172B4D] tabular-nums">
                      {formatCurrency(item.listed_price, item.currency)}
                    </p>
                    <span className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${avail.surfaceColor} ${avail.textColor}`}>
                      {avail.text} ({item.quantity} units)
                    </span>
                    <p className="text-xs text-slate-500 tabular-nums">
                      Updated {formatTimestamp(item.last_stock_update)}
                    </p>
                    {item.is_stale && (
                      <p className="inline-flex items-center gap-1 text-xs text-amber-700 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Availability not recently confirmed
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
