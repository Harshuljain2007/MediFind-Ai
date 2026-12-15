import { useEffect, useState, type FormEvent } from 'react';
import { ArrowRight, MapPin, Search, ShieldAlert } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AppView, Pharmacy, PlatformStats } from '../types';
import heroPharmacyImg from '../assets/images/hero_pharmacy_interior_1797306317923.jpg';
import compositionLabImg from '../assets/images/feature_composition_lab_1797306317877.jpg';

interface HomePageProps {
  onNavigate: (view: AppView) => void;
  onOpenAssistant: () => void;
}

export function HomePage({ onNavigate, onOpenAssistant }: HomePageProps) {
  const [query, setQuery] = useState('');
  const [searchMode, setSearchMode] = useState<'all' | 'composition'>('all');
  const [stats, setStats] = useState<PlatformStats | null>(null);
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [labImgFailed, setLabImgFailed] = useState(false);

  useEffect(() => {
    apiFetch<PlatformStats>('/api/stats').then(setStats).catch(() => {});
    apiFetch<{ pharmacies: Pharmacy[] }>('/api/pharmacies?verified_only=true')
      .then((res) => setPharmacies(res.pharmacies.slice(0, 4)))
      .catch(() => {});
  }, []);

  const handleSearch = (e: FormEvent) => {
    e.preventDefault();
    onNavigate({ page: 'search', initialQuery: query.trim(), initialMode: searchMode });
  };

  return (
    <div className="bg-[#F8FAFC]">
      {/* Hero Split Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-12 lg:pt-14 lg:pb-16">
        <div className="grid lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <p className="text-sm font-medium text-[#0D9488] mb-3">
              Generic Medicine Discovery & Pharmacy Stock Network
            </p>
            <h1
              className="font-display font-bold text-[#172B4D] tracking-tight leading-[1.08] max-w-2xl"
              style={{ fontSize: 'clamp(2.25rem, 4vw, 3.5rem)', textWrap: 'balance' }}
            >
              Find Your Medicine. Find Your Pharmacy.
            </h1>
            <p className="mt-4 text-base sm:text-lg text-slate-600 max-w-xl leading-relaxed">
              Discover generic medicine availability at participating pharmacies near you. Search by active pharmaceutical composition, compare listed prices, and verify when stock was last updated.
            </p>

            {/* Primary Search Bar */}
            <form onSubmit={handleSearch} className="mt-8 bg-white p-2 rounded-xl border border-slate-200 shadow-sm">
              <div className="flex flex-wrap items-center gap-1 px-2 pt-1 pb-2 border-b border-slate-100">
                <button
                  type="button"
                  onClick={() => setSearchMode('all')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    searchMode === 'all' ? 'bg-[#155EEF] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Medicine Name or Brand
                </button>
                <button
                  type="button"
                  onClick={() => setSearchMode('composition')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    searchMode === 'composition' ? 'bg-[#0D9488] text-white' : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Active Composition (API)
                </button>
              </div>
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2">
                <div className="relative flex-1 flex items-center">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={
                      searchMode === 'composition'
                        ? 'e.g. Amoxicillin + Clavulanic Acid, Metformin 500mg'
                        : 'e.g. Paracetamol, Atorvastatin, Salbutamol Inhaler'
                    }
                    className="w-full pl-9 pr-3 py-2.5 text-sm text-[#172B4D] placeholder:text-slate-400 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="px-5 py-2.5 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Find Medicine
                </button>
              </div>
            </form>

            <div className="mt-4 flex flex-wrap items-center gap-3 text-xs text-slate-500">
              <span>Common compositions:</span>
              {['Paracetamol', 'Amoxicillin + Clavulanic Acid', 'Metformin', 'Atorvastatin'].map((sample) => (
                <button
                  key={sample}
                  type="button"
                  onClick={() => onNavigate({ page: 'search', initialQuery: sample, initialMode: 'composition' })}
                  className="text-[#155EEF] hover:underline font-medium cursor-pointer"
                >
                  {sample}
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="h-full min-h-[280px] rounded-xl overflow-hidden border border-slate-200 bg-white">
              {!heroImgFailed ? (
                <img
                  src={heroPharmacyImg}
                  alt="Modern participating community pharmacy interior with organized generic medicine shelving"
                  referrerPolicy="no-referrer"
                  onError={() => setHeroImgFailed(true)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full min-h-[280px] bg-gradient-to-br from-[#155EEF]/10 via-white to-[#0D9488]/10 flex flex-col items-center justify-center p-8 text-center">
                  <MapPin className="w-10 h-10 text-[#155EEF] mb-3" />
                  <p className="font-display font-semibold text-[#172B4D]">Participating Community Pharmacies</p>
                  <p className="text-xs text-slate-500 mt-1">Verified local stock & active ingredient matching</p>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Full-Width Database KPI Strip */}
        <div className="mt-10 grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <p className="text-xs font-medium text-slate-500">Generic Catalog Entries</p>
            <p className="mt-2 font-display text-2xl font-bold text-[#172B4D] tabular-nums">
              {stats ? stats.medicines_catalog : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">Normalized active ingredients</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <p className="text-xs font-medium text-slate-500">Verified Pharmacies</p>
            <p className="mt-2 font-display text-2xl font-bold text-[#172B4D] tabular-nums">
              {stats ? stats.verified_pharmacies : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">Out of {stats ? stats.total_pharmacies : '—'} registered outlets</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <p className="text-xs font-medium text-slate-500">Reported In-Stock Listings</p>
            <p className="mt-2 font-display text-2xl font-bold text-[#0D9488] tabular-nums">
              {stats ? stats.active_stock_listings : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">Timestamped pharmacy updates</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <p className="text-xs font-medium text-slate-500">Recorded Stock Audits</p>
            <p className="mt-2 font-display text-2xl font-bold text-[#172B4D] tabular-nums">
              {stats ? stats.recorded_stock_updates : '—'}
            </p>
            <p className="mt-1 text-xs text-slate-500">Logged quantity & price changes</p>
          </div>
        </div>
      </section>

      {/* How It Works & Composition Transparency */}
      <section className="border-t border-slate-200 bg-white py-14">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5">
              <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-50 aspect-[4/3]">
                {!labImgFailed ? (
                  <img
                    src={compositionLabImg}
                    alt="Generic pharmaceutical blister packs and unbranded tablets representing composition-based matching"
                    referrerPolicy="no-referrer"
                    onError={() => setLabImgFailed(true)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center p-6 text-slate-500 text-sm">
                    Active Pharmaceutical Ingredient Catalog
                  </div>
                )}
              </div>
            </div>
            <div className="lg:col-span-7 space-y-6">
              <div>
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#172B4D] tracking-tight">
                  How MediFind AI Connects Patients & Pharmacies
                </h2>
                <p className="mt-2 text-sm sm:text-base text-slate-600">
                  Built to replace fragmented phone calls with transparent, composition-first medicine discovery.
                </p>
              </div>
              <div className="space-y-5">
                <div className="pt-4 border-t border-slate-100">
                  <h3 className="font-display font-semibold text-[#172B4D]">
                    01. Search by Verified Active Composition
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Search by generic name or active pharmaceutical ingredient (API), filtered by exact strength and dosage form—never guessing equivalence from lookalike names.
                  </p>
                </div>
                <div className="pt-4 border-t border-slate-100">
                  <h3 className="font-display font-semibold text-[#172B4D]">
                    02. Compare Nearby Outlets & Freshness Timestamps
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Inspect listed prices, distance from your location or PIN code, and the exact time each pharmacy updated its stock. Entries older than 72 hours are flagged as not recently confirmed.
                  </p>
                </div>
                <div className="pt-4 border-t border-slate-100">
                  <h3 className="font-display font-semibold text-[#172B4D]">
                    03. Direct Pharmacy Inventory Updates
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    Licensed pharmacies update stock counts, prices, and operating hours directly from their dashboard or via CSV import, generating automatic low-stock alerts.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Featured Participating Pharmacies */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-14">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-8">
          <div>
            <h2 className="font-display text-2xl font-bold text-[#172B4D]">
              Featured Participating Pharmacies
            </h2>
            <p className="mt-1 text-sm text-slate-600">
              Demonstration outlets clearly labeled DEMO for academic testing and map discovery.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate({ page: 'nearby' })}
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#155EEF] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Interactive Map <ArrowRight className="w-4 h-4" />
          </button>
        </div>

        <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
          {pharmacies.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => onNavigate({ page: 'pharmacy', id: p.id })}
              className="text-left bg-white rounded-xl border border-slate-200 p-5 hover:border-[#155EEF]/50 transition-colors cursor-pointer flex flex-col justify-between"
            >
              <div>
                <p className="text-xs text-slate-500">
                  {p.is_verified ? 'Verified Pharmacy' : 'Pending Verification'}
                  {p.is_demo ? ' · DEMO Data' : ''}
                </p>
                <h3 className="mt-1.5 font-display font-semibold text-[#172B4D] leading-snug">
                  {p.name}
                </h3>
                <p className="mt-2 text-xs text-slate-600">
                  {p.address_line}, {p.area}
                </p>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {p.city} · PIN {p.pin_code}
                </p>
              </div>
              <div className="mt-4 pt-3 border-t border-slate-100 text-xs font-medium text-[#0D9488]">
                {p.operating_hours}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* Trust & Medical Safety Section */}
      <section className="border-t border-slate-200 bg-white py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="bg-[#F8FAFC] rounded-xl border border-slate-200 p-6 sm:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#172B4D]">
                <ShieldAlert className="w-4 h-4 text-[#155EEF]" />
                <span>Clinical Transparency & Safety Standard</span>
              </div>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                MediFind AI displays reported pharmacy inventory and verified catalog compositions for informational discovery only. It does not diagnose conditions, issue prescriptions, or guarantee physical shelf availability. Always confirm generic substitution suitability with a licensed pharmacist or physician.
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenAssistant}
              className="px-4 py-2.5 text-sm font-semibold text-white bg-[#0D9488] hover:bg-[#0B7D72] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Ask MediFind Assistant
            </button>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="border-t border-slate-200 bg-[#F8FAFC] py-8">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
          <div>
            <span className="font-display font-semibold text-[#172B4D]">MediFind AI</span>
            <span className="mx-2" aria-hidden="true">·</span>
            <span>Smart Generic Medicine Availability Locator (B.Tech AI & Data Science Project)</span>
          </div>
          <div className="flex items-center gap-5">
            <button type="button" onClick={() => onNavigate({ page: 'search' })} className="hover:text-[#172B4D] cursor-pointer">
              Medicine Search
            </button>
            <button type="button" onClick={() => onNavigate({ page: 'nearby' })} className="hover:text-[#172B4D] cursor-pointer">
              Nearby Pharmacies
            </button>
            <button type="button" onClick={() => onNavigate({ page: 'pharmacy-dashboard' })} className="hover:text-[#172B4D] cursor-pointer">
              Pharmacy Portal
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
