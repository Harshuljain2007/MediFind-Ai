import { useEffect, useState, type FormEvent } from 'react';
import { Bookmark, Clock, Trash2 } from 'lucide-react';
import { apiFetch, formatTimestamp } from '../lib/api';
import type { AppView, Pharmacy, User } from '../types';

interface CustomerProfilePageProps {
  user: User | null;
  onUserUpdated: (user: User) => void;
  onNavigate: (view: AppView) => void;
  onRequireAuth: () => void;
}

interface SearchRecord {
  id: number;
  query_text: string;
  search_type: string;
  results_count: number;
  created_at: string;
}

export function CustomerProfilePage({ user, onUserUpdated, onNavigate, onRequireAuth }: CustomerProfilePageProps) {
  const [fullName, setFullName] = useState(user?.full_name || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [city, setCity] = useState(user?.city || '');
  const [pinCode, setPinCode] = useState(user?.pin_code || '');
  const [shareLocation, setShareLocation] = useState(user?.share_location_default || false);
  const [saveHistory, setSaveHistory] = useState(user?.save_search_history ?? true);

  const [favorites, setFavorites] = useState<Pharmacy[]>([]);
  const [recentSearches, setRecentSearches] = useState<SearchRecord[]>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setFullName(user.full_name);
    setPhone(user.phone || '');
    setCity(user.city || '');
    setPinCode(user.pin_code || '');
    setShareLocation(user.share_location_default);
    setSaveHistory(user.save_search_history);

    apiFetch<{ favorites: Pharmacy[]; recent_searches: SearchRecord[] }>('/api/profile/overview')
      .then((res) => {
        setFavorites(res.favorites);
        setRecentSearches(res.recent_searches);
      })
      .catch(() => {});
  }, [user]);

  if (!user) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-14 text-center">
        <div className="bg-white rounded-xl border border-slate-200 p-8">
          <h1 className="font-display text-xl font-bold text-[#172B4D]">Sign in to view your profile</h1>
          <p className="mt-2 text-sm text-slate-600">
            Access your saved favorite pharmacies, recent searches, and privacy preferences.
          </p>
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-5 px-5 py-2.5 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg cursor-pointer"
          >
            Sign In / Register
          </button>
        </div>
      </div>
    );
  }

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await apiFetch<{ user: User }>('/api/auth/me', {
        method: 'PUT',
        body: JSON.stringify({
          full_name: fullName,
          phone,
          city,
          pin_code: pinCode,
          share_location_default: shareLocation,
          save_search_history: saveHistory,
        }),
      });
      onUserUpdated(res.user);
      setNotice('Account and privacy preferences saved.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  const handleClearHistory = async () => {
    await apiFetch('/api/profile/search-history', { method: 'DELETE' });
    setRecentSearches([]);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#172B4D]">Account & Privacy Settings</h1>
        <p className="text-sm text-slate-600">
          {user.email} · Role: {user.role.replace('_', ' ')}
          {user.is_demo ? ' · DEMO Account' : ''}
        </p>
      </div>

      <div className="grid lg:grid-cols-12 gap-6">
        <form onSubmit={handleSave} className="lg:col-span-6 bg-white rounded-xl border border-slate-200 p-6 space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#172B4D]">Personal & Privacy Controls</h2>
          {notice && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs font-medium text-blue-900">
              {notice}
            </div>
          )}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
            />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input
                type="text"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">PIN Code</label>
              <input
                type="text"
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-2.5">
            <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={saveHistory}
                onChange={(e) => setSaveHistory(e.target.checked)}
                className="mt-1 rounded border-slate-300"
              />
              <span>
                <span className="font-medium text-[#172B4D]">Save my recent medicine searches</span>
                <span className="block text-xs text-slate-500">
                  Your personal search history is never shared with participating pharmacies.
                </span>
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={shareLocation}
                onChange={(e) => setShareLocation(e.target.checked)}
                className="mt-1 rounded border-slate-300"
              />
              <span>
                <span className="font-medium text-[#172B4D]">Remember location preference</span>
                <span className="block text-xs text-slate-500">
                  Browser geolocation still requires your explicit permission per session.
                </span>
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Preferences'}
          </button>
        </form>

        <div className="lg:col-span-6 space-y-6">
          {/* Saved Pharmacies */}
          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <h2 className="font-display text-lg font-semibold text-[#172B4D] flex items-center gap-2">
              <Bookmark className="w-4 h-4 text-[#155EEF]" />
              Saved Favorite Pharmacies
            </h2>
            {favorites.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">
                You have not saved any pharmacies yet. Open any pharmacy page and select Save Pharmacy.
              </p>
            ) : (
              <div className="mt-4 divide-y divide-slate-100">
                {favorites.map((p) => (
                  <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <button
                        type="button"
                        onClick={() => onNavigate({ page: 'pharmacy', id: p.id })}
                        className="font-semibold text-sm text-[#155EEF] hover:underline cursor-pointer"
                      >
                        {p.name}
                      </button>
                      <p className="text-xs text-slate-500">
                        {p.area}, {p.city} · {p.operating_hours}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Searches */}
          <div className="bg-white rounded-xl border border-slate-200 p-6">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-[#172B4D] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#0D9488]" />
                Recent Searches
              </h2>
              {recentSearches.length > 0 && (
                <button
                  type="button"
                  onClick={handleClearHistory}
                  className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear History
                </button>
              )}
            </div>
            {recentSearches.length === 0 ? (
              <p className="mt-3 text-sm text-slate-500">No recent searches recorded.</p>
            ) : (
              <div className="mt-4 divide-y divide-slate-100">
                {recentSearches.slice(0, 8).map((s) => (
                  <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate({
                          page: 'search',
                          initialQuery: s.query_text,
                          initialMode: s.search_type === 'composition' ? 'composition' : 'all',
                        })
                      }
                      className="font-medium text-[#172B4D] hover:text-[#155EEF] cursor-pointer"
                    >
                      {s.query_text}
                    </button>
                    <span className="text-slate-500 tabular-nums">
                      {s.results_count} results · {formatTimestamp(s.created_at)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
