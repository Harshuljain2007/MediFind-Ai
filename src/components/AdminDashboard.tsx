import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck } from 'lucide-react';
import { apiFetch, formatTimestamp } from '../lib/api';
import type { Medicine, Pharmacy, User } from '../types';
import { AnalyticsBarChart } from './AnalyticsBarChart';

interface AdminDashboardProps {
  user: User | null;
  onRequireAdminAuth: () => void;
}

interface AdminStats {
  total_users: number;
  total_pharmacies: number;
  verified_pharmacies: number;
  pending_pharmacies: number;
  total_medicines: number;
  total_inventory_records: number;
  available_inventory: number;
  low_stock_inventory: number;
  out_of_stock_inventory: number;
  total_searches: number;
}

interface AdminReports {
  top_searches: Array<{ query: string; count: number }>;
  frequently_unavailable: Array<{ medicine: string; count: number }>;
  pharmacy_performance: Array<{
    pharmacy_name: string;
    verification_status: string;
    available_count: number;
    low_stock_count: number;
    out_of_stock_count: number;
  }>;
  categories: Array<{ id: number; name: string; description: string | null }>;
  activity_logs: Array<{ id: number; action_type: string; summary: string; created_at: string }>;
}

export function AdminDashboard({ user, onRequireAdminAuth }: AdminDashboardProps) {
  const [tab, setTab] = useState<'pharmacies' | 'users' | 'catalog' | 'reports'>('pharmacies');
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [pharmacies, setPharmacies] = useState<Pharmacy[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [medicines, setMedicines] = useState<Medicine[]>([]);
  const [reports, setReports] = useState<AdminReports | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Catalog form
  const [catName, setCatName] = useState('');
  const [medName, setMedName] = useState('');
  const [medStrength, setMedStrength] = useState('');
  const [medForm, setMedForm] = useState('Tablet');
  const [medComp, setMedComp] = useState('');
  const [medCatId, setMedCatId] = useState<number>(1);
  const [medBrands, setMedBrands] = useState('');

  const loadAll = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    setLoading(true);
    setError(null);
    try {
      const [sRes, pRes, uRes, mRes, rRes] = await Promise.all([
        apiFetch<{ stats: AdminStats }>('/api/admin/dashboard'),
        apiFetch<{ pharmacies: Pharmacy[] }>('/api/admin/pharmacies'),
        apiFetch<{ users: User[] }>('/api/admin/users'),
        apiFetch<{ medicines: Medicine[] }>('/api/medicines'),
        apiFetch<AdminReports>('/api/admin/reports'),
      ]);
      setStats(sRes.stats);
      setPharmacies(pRes.pharmacies);
      setUsers(uRes.users);
      setMedicines(mRes.medicines);
      setReports(rRes);
      if (rRes.categories.length > 0) setMedCatId(rRes.categories[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load administrator console.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  if (!user || user.role !== 'admin') {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <ShieldCheck className="w-10 h-10 text-[#155EEF] mx-auto" />
          <h1 className="mt-3 font-display text-2xl font-bold text-[#172B4D]">
            Administrator Authentication Required
          </h1>
          <p className="mt-2 text-sm text-slate-600 max-w-lg mx-auto">
            Sign in with administrator credentials—or claim the initial administrator account during first-run setup—to verify pharmacies, manage users, and view platform analytics.
          </p>
          <button
            type="button"
            onClick={onRequireAdminAuth}
            className="mt-6 px-5 py-2.5 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg cursor-pointer"
          >
            Open Administrator Sign-In
          </button>
        </div>
      </div>
    );
  }

  const handleVerifyPharmacy = async (id: number, status: 'verified' | 'rejected' | 'suspended') => {
    setError(null);
    try {
      await apiFetch(`/api/admin/pharmacies/${id}/verify`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      setNotice(`Pharmacy verification status updated to ${status}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update pharmacy status.');
    }
  };

  const handleSuspendUser = async (target: User) => {
    setError(null);
    try {
      await apiFetch(`/api/admin/users/${target.id}/suspend`, {
        method: 'PUT',
        body: JSON.stringify({ is_suspended: !target.is_suspended }),
      });
      setNotice(`${target.email} ${target.is_suspended ? 'restored' : 'suspended'}.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update user.');
    }
  };

  const handleAddCategory = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name: catName }),
      });
      setCatName('');
      setNotice('Category added to catalog.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add category.');
    }
  };

  const handleAddMedicine = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/medicines', {
        method: 'POST',
        body: JSON.stringify({
          category_id: medCatId,
          generic_name: medName,
          strength: medStrength,
          dosage_form: medForm,
          normalized_composition: medComp,
          brand_examples: medBrands,
        }),
      });
      setMedName('');
      setMedStrength('');
      setMedComp('');
      setMedBrands('');
      setNotice('Generic medicine added to catalog.');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add medicine.');
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="h-64 bg-white rounded-xl border border-slate-200 animate-pulse" />
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div className="pb-5 border-b border-slate-200">
        <p className="text-xs text-slate-500">Administrator Governance Console</p>
        <h1 className="font-display text-2xl font-bold text-[#172B4D]">MediFind AI Platform Oversight</h1>
      </div>

      {notice && (
        <div className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          {notice}
        </div>
      )}
      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
          {error}
        </div>
      )}

      {stats && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">Registered Users</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#172B4D] tabular-nums">{stats.total_users}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">Verified Pharmacies</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#0D9488] tabular-nums">
              {stats.verified_pharmacies}/{stats.total_pharmacies}
            </p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">Pending Review</p>
            <p className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">{stats.pending_pharmacies}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs text-slate-500">Catalog Medicines</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#172B4D] tabular-nums">{stats.total_medicines}</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 col-span-2 lg:col-span-1">
            <p className="text-xs text-slate-500">Tracked Searches</p>
            <p className="mt-1 font-display text-2xl font-bold text-[#155EEF] tabular-nums">{stats.total_searches}</p>
          </div>
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {(
          [
            ['pharmacies', 'Pharmacy Verification'],
            ['users', 'User Accounts'],
            ['catalog', 'Medicine Catalog'],
            ['reports', 'Analytics & Audit Logs'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-3.5 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === key ? 'bg-white text-[#172B4D] shadow-xs' : 'text-slate-600 hover:text-[#172B4D]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'pharmacies' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Pharmacy</th>
                <th className="py-3 px-4">License Ref</th>
                <th className="py-3 px-4">Location</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {pharmacies.map((p) => (
                <tr key={p.id}>
                  <td className="py-3 px-4 font-semibold text-[#172B4D]">
                    {p.name}
                    <span className="block text-xs font-normal text-slate-500">{p.phone}</span>
                  </td>
                  <td className="py-3 px-4 font-mono text-xs text-slate-700">{p.license_number}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">
                    {p.area}, {p.city} ({p.pin_code})
                  </td>
                  <td className="py-3 px-4 text-xs font-semibold capitalize text-[#172B4D]">
                    {p.verification_status}
                  </td>
                  <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleVerifyPharmacy(p.id, 'verified')}
                      className="px-2.5 py-1 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded cursor-pointer"
                    >
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVerifyPharmacy(p.id, 'rejected')}
                      className="px-2.5 py-1 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 rounded cursor-pointer"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => handleVerifyPharmacy(p.id, 'suspended')}
                      className="px-2.5 py-1 text-xs font-semibold text-red-800 bg-red-50 hover:bg-red-100 rounded cursor-pointer"
                    >
                      Suspend
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'users' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">Role</th>
                <th className="py-3 px-4">State</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {users.map((u) => (
                <tr key={u.id}>
                  <td className="py-3 px-4 font-medium text-[#172B4D]">{u.full_name}</td>
                  <td className="py-3 px-4 text-xs text-slate-600">{u.email}</td>
                  <td className="py-3 px-4 text-xs font-medium text-slate-700 capitalize">{u.role.replace('_', ' ')}</td>
                  <td className="py-3 px-4 text-xs font-semibold">
                    {u.is_suspended ? <span className="text-red-700">Suspended</span> : <span className="text-emerald-700">Active</span>}
                  </td>
                  <td className="py-3 px-4 text-right">
                    {u.role !== 'admin' && (
                      <button
                        type="button"
                        onClick={() => handleSuspendUser(u)}
                        className="px-3 py-1 text-xs font-semibold rounded bg-slate-100 hover:bg-slate-200 text-[#172B4D] cursor-pointer"
                      >
                        {u.is_suspended ? 'Restore' : 'Suspend'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'catalog' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 space-y-6">
            <form onSubmit={handleAddMedicine} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-[#172B4D]">Add Generic Medicine</h2>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                <select value={medCatId} onChange={(e) => setMedCatId(Number(e.target.value))} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white">
                  {reports?.categories.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
              </div>
              <input required placeholder="Generic Name (e.g. Losartan)" value={medName} onChange={(e) => setMedName(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              <div className="grid grid-cols-2 gap-3">
                <input required placeholder="Strength (e.g. 50 mg)" value={medStrength} onChange={(e) => setMedStrength(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
                <select value={medForm} onChange={(e) => setMedForm(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white">
                  <option value="Tablet">Tablet</option>
                  <option value="Capsule">Capsule</option>
                  <option value="Syrup">Syrup</option>
                  <option value="Inhaler">Inhaler</option>
                  <option value="Injection">Injection</option>
                </select>
              </div>
              <input required placeholder="Normalized Composition (e.g. Losartan Potassium 50mg)" value={medComp} onChange={(e) => setMedComp(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              <input placeholder="Brand Examples (optional)" value={medBrands} onChange={(e) => setMedBrands(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              <button type="submit" className="w-full py-2 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg cursor-pointer">
                Add to Catalog
              </button>
            </form>

            <form onSubmit={handleAddCategory} className="bg-white rounded-xl border border-slate-200 p-5 space-y-3">
              <h2 className="font-display text-base font-semibold text-[#172B4D]">Add Therapeutic Category</h2>
              <div className="flex gap-2">
                <input required placeholder="Category Name" value={catName} onChange={(e) => setCatName(e.target.value)} className="flex-1 px-3 py-2 text-sm rounded-lg border border-slate-300" />
                <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-[#0D9488] rounded-lg cursor-pointer">
                  Add
                </button>
              </div>
            </form>
          </div>

          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="font-display text-base font-semibold text-[#172B4D]">
                Master Medicine Catalog ({medicines.length})
              </h2>
            </div>
            <div className="divide-y divide-slate-100 max-h-[540px] overflow-y-auto">
              {medicines.map((m) => (
                <div key={m.id} className="px-5 py-3 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <p className="font-semibold text-sm text-[#172B4D]">
                      {m.generic_name} · {m.strength} ({m.dosage_form})
                    </p>
                    <p className="text-slate-600">{m.normalized_composition}</p>
                  </div>
                  <span className="text-slate-500 shrink-0">{m.category_name}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'reports' && reports && (
        <div className="space-y-6">
          <div className="grid lg:grid-cols-2 gap-6">
            <AnalyticsBarChart
              title="Most Frequently Searched Medicines"
              subtitle="Derived from recorded platform search queries"
              accentColor="#155EEF"
              data={reports.top_searches.map((s) => ({ label: s.query, value: s.count, sublabel: 'queries' }))}
            />
            <AnalyticsBarChart
              title="Medicines Frequently Reported Unavailable"
              subtitle="Out-of-stock listings across participating pharmacies"
              accentColor="#DC2626"
              data={reports.frequently_unavailable.map((u) => ({ label: u.medicine, value: u.count, sublabel: 'outlets out' }))}
            />
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="font-display text-base font-semibold text-[#172B4D] mb-3">
              Pharmacy Inventory Coverage
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-600">
                    <th className="py-2.5 px-3">Pharmacy</th>
                    <th className="py-2.5 px-3">Verification</th>
                    <th className="py-2.5 px-3 text-right">In Stock</th>
                    <th className="py-2.5 px-3 text-right">Low Stock</th>
                    <th className="py-2.5 px-3 text-right">Out of Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {reports.pharmacy_performance.map((row) => (
                    <tr key={row.pharmacy_name}>
                      <td className="py-2.5 px-3 font-medium text-[#172B4D]">{row.pharmacy_name}</td>
                      <td className="py-2.5 px-3 capitalize text-slate-600">{row.verification_status}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-emerald-700">{row.available_count}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-amber-700">{row.low_stock_count}</td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums text-red-700">{row.out_of_stock_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="font-display text-base font-semibold text-[#172B4D] mb-3">
              Recent Administrator Activity Logs
            </h3>
            {reports.activity_logs.length === 0 ? (
              <p className="text-xs text-slate-500">No administrator actions logged yet.</p>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {reports.activity_logs.map((log) => (
                  <div key={log.id} className="py-2.5 flex items-center justify-between gap-4">
                    <span className="text-[#172B4D]">{log.summary}</span>
                    <span className="text-slate-500 tabular-nums shrink-0">{formatTimestamp(log.created_at)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
