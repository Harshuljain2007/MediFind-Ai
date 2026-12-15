import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AlertTriangle, MapPin, Navigation, Search } from 'lucide-react';
import { apiFetch, availabilityLabel, formatCurrency, formatTimestamp } from '../lib/api';
import type { AppView, MedicineSearchResult } from '../types';

interface MedicineSearchPageProps {
  initialQuery?: string;
  initialMode?: 'all' | 'composition';
  onNavigate: (view: AppView) => void;
}

interface Suggestion {
  id: number;
  label: string;
  composition: string;
  dosage_form: string;
  strength: string;
}

export function MedicineSearchPage({ initialQuery = '', initialMode = 'all', onNavigate }: MedicineSearchPageProps) {
  const [query, setQuery] = useState(initialQuery);
  const [mode, setMode] = useState<'all' | 'composition'>(initialMode);
  const [dosageForm, setDosageForm] = useState('');
  const [strength, setStrength] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const [sortBy, setSortBy] = useState<'relevance' | 'price_asc' | 'price_desc' | 'distance'>('relevance');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoStatus, setGeoStatus] = useState<string | null>(null);

  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [results, setResults] = useState<MedicineSearchResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const runSearch = useCallback(
    async (overrideQuery?: string) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        const activeQ = overrideQuery !== undefined ? overrideQuery : query;
        if (activeQ.trim()) params.set('q', activeQ.trim());
        params.set('mode', mode);
        if (dosageForm) params.set('dosage_form', dosageForm);
        if (strength.trim()) params.set('strength', strength.trim());
        if (cityFilter.trim()) params.set('city', cityFilter.trim());
        if (minPrice.trim()) params.set('min_price', minPrice.trim());
        if (maxPrice.trim()) params.set('max_price', maxPrice.trim());
        if (onlyAvailable) params.set('only_available', 'true');
        params.set('sort', sortBy);
        if (coords) {
          params.set('lat', String(coords.lat));
          params.set('lng', String(coords.lng));
        }

        const data = await apiFetch<{ results: MedicineSearchResult[] }>(`/api/medicines/search?${params.toString()}`);
        setResults(data.results);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to search medicines.');
      } finally {
        setLoading(false);
      }
    },
    [query, mode, dosageForm, strength, cityFilter, minPrice, maxPrice, onlyAvailable, sortBy, coords],
  );

  useEffect(() => {
    setQuery(initialQuery);
    setMode(initialMode);
  }, [initialQuery, initialMode]);

  useEffect(() => {
    runSearch();
  }, [runSearch]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = setTimeout(() => {
      apiFetch<{ suggestions: Suggestion[] }>(`/api/medicines/autocomplete?q=${encodeURIComponent(q)}`)
        .then((res) => setSuggestions(res.suggestions))
        .catch(() => setSuggestions([]));
    }, 180);
    return () => clearTimeout(timer);
  }, [query]);

  const requestLocation = () => {
    if (!navigator.geolocation) {
      setGeoStatus('Geolocation is not supported by your browser. Enter a city or PIN code instead.');
      return;
    }
    setGeoStatus('Requesting location permission...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setSortBy('distance');
        setGeoStatus('Location enabled — sorting distances from your current position.');
      },
      () => {
        setGeoStatus('Location permission declined. Use the City / Area / PIN filter below.');
      },
      { timeout: 8000 },
    );
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setShowSuggestions(false);
    runSearch();
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#172B4D]">
            Generic Medicine & Composition Search
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Search verified catalog entries by medicine name or active pharmaceutical ingredient (API), then compare nearby pharmacy stock.
          </p>
        </div>
        <button
          type="button"
          onClick={requestLocation}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#155EEF] bg-[#155EEF]/10 hover:bg-[#155EEF]/15 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Navigation className="w-3.5 h-3.5" />
          {coords ? 'Location Active' : 'Use My Location'}
        </button>
      </div>

      {geoStatus && (
        <p className="mt-3 text-xs text-slate-600">{geoStatus}</p>
      )}

      {/* Search & Filters Panel */}
      <form onSubmit={handleSubmit} className="mt-6 bg-white rounded-xl border border-slate-200 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
            <input
              type="text"
              value={query}
              onFocus={() => setShowSuggestions(true)}
              onBlur={() => setTimeout(() => setShowSuggestions(false), 180)}
              onChange={(e) => {
                setQuery(e.target.value);
                setShowSuggestions(true);
              }}
              placeholder="Search generic name, brand example, or active ingredient (e.g. Amoxicillin + Clavulanic Acid)"
              className="w-full pl-10 pr-4 py-2.5 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
            />
            {showSuggestions && suggestions.length > 0 && (
              <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-20 divide-y divide-slate-100">
                {suggestions.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onMouseDown={() => {
                      setQuery(s.composition);
                      setShowSuggestions(false);
                      runSearch(s.composition);
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-slate-50 cursor-pointer"
                  >
                    <p className="text-sm font-medium text-[#172B4D]">{s.label}</p>
                    <p className="text-xs text-slate-500">Composition: {s.composition}</p>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg shrink-0">
            <button
              type="button"
              onClick={() => setMode('all')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'all' ? 'bg-white text-[#172B4D] shadow-xs' : 'text-slate-600'
              }`}
            >
              All Matches
            </button>
            <button
              type="button"
              onClick={() => setMode('composition')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mode === 'composition' ? 'bg-white text-[#0D9488] shadow-xs' : 'text-slate-600'
              }`}
            >
              Composition Only
            </button>
          </div>

          <button
            type="submit"
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Search
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-2 border-t border-slate-100">
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Dosage Form</label>
            <select
              value={dosageForm}
              onChange={(e) => setDosageForm(e.target.value)}
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-[#155EEF]"
            >
              <option value="">All Forms</option>
              <option value="Tablet">Tablet</option>
              <option value="Capsule">Capsule</option>
              <option value="Inhaler">Inhaler</option>
              <option value="Syrup">Syrup</option>
              <option value="Injection">Injection</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Strength</label>
            <input
              type="text"
              value={strength}
              onChange={(e) => setStrength(e.target.value)}
              placeholder="e.g. 500 mg"
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">City / Area / PIN</label>
            <input
              type="text"
              value={cityFilter}
              onChange={(e) => setCityFilter(e.target.value)}
              placeholder="e.g. 560038 or Indiranagar"
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Min Price (₹)</label>
            <input
              type="number"
              min="0"
              value={minPrice}
              onChange={(e) => setMinPrice(e.target.value)}
              placeholder="0"
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 tabular-nums focus:outline-none focus:border-[#155EEF]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Max Price (₹)</label>
            <input
              type="number"
              min="0"
              value={maxPrice}
              onChange={(e) => setMaxPrice(e.target.value)}
              placeholder="500"
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 tabular-nums focus:outline-none focus:border-[#155EEF]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">Sort By</label>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
              className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-300 bg-white focus:outline-none focus:border-[#155EEF]"
            >
              <option value="relevance">Best Composition Match</option>
              <option value="price_asc">Price: Low to High</option>
              <option value="price_desc">Price: High to Low</option>
              <option value="distance" disabled={!coords}>
                {coords ? 'Distance: Nearest First' : 'Distance (enable location)'}
              </option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyAvailable}
              onChange={(e) => setOnlyAvailable(e.target.checked)}
              className="rounded border-slate-300 text-[#155EEF]"
            />
            Show only reported in-stock or low-stock listings
          </label>
          <span className="text-xs text-slate-500 tabular-nums">
            {loading ? 'Searching catalog...' : `${results.length} pharmacy listings found`}
          </span>
        </div>
      </form>

      {/* Safety Notice */}
      <div className="mt-4 px-4 py-3 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700">
        Composition matching retrieves medicines with verified matching active ingredients. Confirm dosage, strength, and suitability with a qualified pharmacist or physician before substituting any prescribed medicine.
      </div>

      {/* Results */}
      {error && (
        <div className="mt-6 p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-800">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-6 space-y-3">
          {[1, 2, 3, 4].map((skeleton) => (
            <div key={skeleton} className="h-28 bg-white rounded-xl border border-slate-200 animate-pulse p-5" />
          ))}
        </div>
      ) : results.length === 0 ? (
        <div className="mt-6 bg-white rounded-xl border border-slate-200 p-10 text-center">
          <p className="font-display font-semibold text-[#172B4D]">No matching pharmacy listings found</p>
          <p className="mt-1 text-sm text-slate-600">
            Try clearing strength or price filters, or search by active ingredient such as Paracetamol, Metformin, or Atorvastatin.
          </p>
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {results.map((item) => {
            const avail = availabilityLabel(item.availability_status);
            return (
              <div
                key={item.inventory_id}
                className="bg-white rounded-xl border border-slate-200 p-5 hover:border-[#155EEF]/40 transition-colors"
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                      <span>{item.medicine.category_name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{item.medicine.dosage_form}</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">{item.medicine.strength}</span>
                      {item.medicine.requires_prescription && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-700 font-medium">Prescription Required</span>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      <button
                        type="button"
                        onClick={() => onNavigate({ page: 'medicine', id: item.medicine.id })}
                        className="font-display text-lg font-bold text-[#172B4D] hover:text-[#155EEF] text-left cursor-pointer"
                      >
                        {item.medicine.generic_name}
                      </button>
                      {item.medicine.brand_examples && (
                        <span className="text-xs text-slate-500">
                          Common brands: {item.medicine.brand_examples}
                        </span>
                      )}
                    </div>

                    <p className="text-sm text-slate-700">
                      Active composition: <span className="font-medium text-[#172B4D]">{item.medicine.normalized_composition}</span>
                      {item.medicine.manufacturer ? ` · Mfg: ${item.medicine.manufacturer}` : ''}
                    </p>

                    <div className="pt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                      <button
                        type="button"
                        onClick={() => onNavigate({ page: 'pharmacy', id: item.pharmacy.id })}
                        className="inline-flex items-center gap-1 font-semibold text-[#155EEF] hover:underline cursor-pointer"
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        {item.pharmacy.name}
                      </button>
                      <span>
                        {item.pharmacy.area}, {item.pharmacy.city} ({item.pharmacy.pin_code})
                      </span>
                      <span>
                        {item.pharmacy.is_verified ? 'Verified Outlet' : 'Pending Verification'}
                      </span>
                      {item.pharmacy.distance_km !== null && (
                        <span className="font-mono tabular-nums font-medium text-[#172B4D]">
                          {item.pharmacy.distance_km} km away
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-row lg:flex-col items-center lg:items-end justify-between gap-3 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100 shrink-0">
                    <div className="text-left lg:text-right">
                      <p className="font-display text-xl font-bold text-[#172B4D] tabular-nums">
                        {formatCurrency(item.listed_price, item.currency)}
                      </p>
                      <p className="text-xs text-slate-500">per {item.medicine.pack_size}</p>
                    </div>

                    <div className="text-right space-y-1">
                      <span className={`inline-block px-2.5 py-1 text-xs font-semibold rounded-md border ${avail.surfaceColor} ${avail.textColor}`}>
                        {avail.text} ({item.quantity} units)
                      </span>
                      <p className="text-xs text-slate-500 tabular-nums">
                        Updated {formatTimestamp(item.last_stock_update)}
                      </p>
                      {item.is_stale && (
                        <p className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Availability not recently confirmed
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
