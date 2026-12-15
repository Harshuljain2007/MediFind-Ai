import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Bell, Download, Edit3, Plus, Search, Trash2, Upload, X } from 'lucide-react';
import { apiFetch, availabilityLabel, buildApiUrl, formatCurrency, formatTimestamp, getAuthToken } from '../lib/api';
import type { InventoryItem, Medicine, Pharmacy, User } from '../types';
import { AnalyticsBarChart } from './AnalyticsBarChart';
import pharmacyCounterImg from '../assets/images/pharmacy_counter_care_1797306319540.jpg';

interface PharmacyDashboardProps {
  user: User | null;
  onRequireAuth: () => void;
}

interface NotificationRow {
  id: number;
  notification_type: string;
  title: string;
  message: string;
  is_read: number;
  created_at: string;
}

interface HistoryRow {
  id: number;
  generic_name: string;
  strength: string;
  dosage_form: string;
  previous_quantity: number;
  new_quantity: number;
  previous_status: string;
  new_status: string;
  update_source: string;
  notes: string | null;
  created_at: string;
}

interface SearchTrend {
  query_text: string;
  search_count: number;
}

export function PharmacyDashboard({ user, onRequireAuth }: PharmacyDashboardProps) {
  const [tab, setTab] = useState<'inventory' | 'history' | 'analytics' | 'profile'>('inventory');
  const [pharmacy, setPharmacy] = useState<Pharmacy | null>(null);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [trends, setTrends] = useState<SearchTrend[]>([]);
  const [catalog, setCatalog] = useState<Medicine[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'available' | 'low_stock' | 'out_of_stock'>('all');

  // Modals
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [showCsvModal, setShowCsvModal] = useState(false);

  // Add / Edit form states
  const [selectedMedId, setSelectedMedId] = useState<number>(0);
  const [qtyInput, setQtyInput] = useState('25');
  const [priceInput, setPriceInput] = useState('45');
  const [thresholdInput, setThresholdInput] = useState('10');
  const [batchInput, setBatchInput] = useState('');
  const [csvText, setCsvText] = useState('medicine_id,quantity,listed_price,low_stock_threshold\n1,40,22.50,10');

  // Pharmacy registration / profile form
  const [pName, setPName] = useState('');
  const [pLicense, setPLicense] = useState('');
  const [pAddress, setPAddress] = useState('');
  const [pArea, setPArea] = useState('');
  const [pCity, setPCity] = useState('Bengaluru');
  const [pState, setPState] = useState('Karnataka');
  const [pPin, setPPin] = useState('');
  const [pLat, setPLat] = useState('12.9716');
  const [pLng, setPLng] = useState('77.5946');
  const [pPhone, setPPhone] = useState('');
  const [pHours, setPHours] = useState('08:00 AM - 10:00 PM (Mon-Sun)');
  const [pIs24, setPIs24] = useState(false);

  const loadData = useCallback(async () => {
    if (!user || user.role !== 'pharmacy_owner') return;
    setLoading(true);
    setError(null);
    try {
      const [invRes, medRes, histRes] = await Promise.all([
        apiFetch<{
          pharmacy: Pharmacy | null;
          inventory: InventoryItem[];
          notifications: NotificationRow[];
          search_trends: SearchTrend[];
        }>('/api/inventory'),
        apiFetch<{ medicines: Medicine[] }>('/api/medicines'),
        apiFetch<{ history: HistoryRow[] }>('/api/inventory/history'),
      ]);
      setPharmacy(invRes.pharmacy);
      setInventory(invRes.inventory);
      setNotifications(invRes.notifications);
      setTrends(invRes.search_trends);
      setCatalog(medRes.medicines);
      setHistory(histRes.history);
      if (medRes.medicines.length > 0 && selectedMedId === 0) {
        setSelectedMedId(medRes.medicines[0].id);
      }
      if (invRes.pharmacy) {
        setPName(invRes.pharmacy.name);
        setPLicense(invRes.pharmacy.license_number);
        setPAddress(invRes.pharmacy.address_line);
        setPArea(invRes.pharmacy.area);
        setPCity(invRes.pharmacy.city);
        setPState(invRes.pharmacy.state);
        setPPin(invRes.pharmacy.pin_code);
        setPLat(String(invRes.pharmacy.latitude));
        setPLng(String(invRes.pharmacy.longitude));
        setPPhone(invRes.pharmacy.phone);
        setPHours(invRes.pharmacy.operating_hours);
        setPIs24(invRes.pharmacy.is_24_hours);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load pharmacy dashboard.');
    } finally {
      setLoading(false);
    }
  }, [user, selectedMedId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  if (!user || user.role !== 'pharmacy_owner') {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-12">
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden grid md:grid-cols-12">
          <div className="md:col-span-5 bg-slate-100">
            <img
              src={pharmacyCounterImg}
              alt="Licensed pharmacist updating pharmacy inventory on a tablet"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover min-h-[240px]"
            />
          </div>
          <div className="md:col-span-7 p-8 flex flex-col justify-center">
            <p className="text-xs font-semibold text-[#0D9488]">Pharmacy Management Portal</p>
            <h1 className="mt-1 font-display text-2xl font-bold text-[#172B4D]">
              Sign in as a Pharmacy Owner
            </h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              Manage generic medicine stock counts, update listed prices, receive low-stock alerts, import or export CSV inventory sheets, and review search demand trends.
            </p>
            <div className="mt-6">
              <button
                type="button"
                onClick={onRequireAuth}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg transition-colors cursor-pointer"
              >
                Sign In / Explore DEMO Pharmacy Owner
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="h-64 bg-white rounded-xl border border-slate-200 animate-pulse" />
      </div>
    );
  }

  // First-time pharmacy registration form if owner has no pharmacy yet
  if (!pharmacy) {
    const handleRegisterPharmacy = async (e: FormEvent) => {
      e.preventDefault();
      setError(null);
      try {
        await apiFetch('/api/pharmacies/register', {
          method: 'POST',
          body: JSON.stringify({
            name: pName,
            license_number: pLicense,
            address_line: pAddress,
            area: pArea,
            city: pCity,
            state: pState,
            pin_code: pPin,
            latitude: Number(pLat),
            longitude: Number(pLng),
            phone: pPhone,
            operating_hours: pHours,
            is_24_hours: pIs24,
          }),
        });
        notify('Pharmacy submitted for administrator verification.');
        await loadData();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to register pharmacy.');
      }
    };

    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8">
        <div className="bg-white rounded-xl border border-slate-200 p-6 sm:p-8">
          <h1 className="font-display text-2xl font-bold text-[#172B4D]">Register Participating Pharmacy</h1>
          <p className="mt-1 text-sm text-slate-600">
            Provide your pharmacy license and location details. Accounts remain pending until verified by a platform administrator.
          </p>
          {error && <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">{error}</div>}
          <form onSubmit={handleRegisterPharmacy} className="mt-6 space-y-4">
            <div className="grid sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Pharmacy Name</label>
                <input required value={pName} onChange={(e) => setPName(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Drug License Number</label>
                <input required value={pLicense} onChange={(e) => setPLicense(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Street Address</label>
              <input required value={pAddress} onChange={(e) => setPAddress(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
            </div>
            <div className="grid sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Area</label>
                <input required value={pArea} onChange={(e) => setPArea(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                <input required value={pCity} onChange={(e) => setPCity(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">State</label>
                <input required value={pState} onChange={(e) => setPState(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">PIN Code</label>
                <input required value={pPin} onChange={(e) => setPPin(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              </div>
            </div>
            <div className="grid sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Latitude</label>
                <input required type="number" step="any" value={pLat} onChange={(e) => setPLat(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 tabular-nums" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Longitude</label>
                <input required type="number" step="any" value={pLng} onChange={(e) => setPLng(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 tabular-nums" />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phone</label>
                <input required value={pPhone} onChange={(e) => setPPhone(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Operating Hours</label>
              <input required value={pHours} onChange={(e) => setPHours(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
            </div>
            <button type="submit" className="px-5 py-2.5 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg cursor-pointer">
              Submit Pharmacy Registration
            </button>
          </form>
        </div>
      </div>
    );
  }

  const totalCount = inventory.length;
  const availableCount = inventory.filter((i) => i.availability_status === 'available').length;
  const lowStockCount = inventory.filter((i) => i.availability_status === 'low_stock').length;
  const unavailableCount = inventory.filter((i) => i.availability_status === 'out_of_stock').length;

  const filteredInventory = inventory.filter((item) => {
    if (statusFilter !== 'all' && item.availability_status !== statusFilter) return false;
    const q = searchText.trim().toLowerCase();
    if (!q) return true;
    return (
      item.medicine.generic_name.toLowerCase().includes(q) ||
      item.medicine.normalized_composition.toLowerCase().includes(q) ||
      item.medicine.strength.toLowerCase().includes(q)
    );
  });

  const handleAddMedicine = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/api/inventory', {
        method: 'POST',
        body: JSON.stringify({
          medicine_id: Number(selectedMedId),
          quantity: Math.max(0, Number(qtyInput)),
          listed_price: Math.max(0, Number(priceInput)),
          low_stock_threshold: Math.max(1, Number(thresholdInput)),
          batch_number: batchInput || null,
        }),
      });
      setShowAddModal(false);
      notify('Medicine added to pharmacy inventory.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add inventory item.');
    }
  };

  const handleEditSave = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    setError(null);
    try {
      await apiFetch(`/api/inventory/${editingItem.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          quantity: Math.max(0, Number(qtyInput)),
          listed_price: Math.max(0, Number(priceInput)),
          low_stock_threshold: Math.max(1, Number(thresholdInput)),
          batch_number: batchInput || null,
          notes: 'Dashboard inventory update',
        }),
      });
      setEditingItem(null);
      notify('Stock quantity and price updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update item.');
    }
  };

  const handleToggleUnavailable = async (item: InventoryItem) => {
    try {
      await apiFetch(`/api/inventory/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          is_manually_unavailable: !item.is_manually_unavailable,
          notes: !item.is_manually_unavailable ? 'Marked unavailable by pharmacy' : 'Restored availability',
        }),
      });
      notify(item.is_manually_unavailable ? 'Item restored to active stock calculation.' : 'Item marked unavailable.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/api/inventory/${id}`, { method: 'DELETE' });
      notify('Item removed from inventory.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove item.');
    }
  };

  const handleExportCsv = async () => {
    const token = getAuthToken();
    const res = await fetch(buildApiUrl('/api/inventory/export-csv'), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `medifind_inventory_${pharmacy.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCsvFileUpload = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setCsvText(reader.result);
    };
    reader.readAsText(file);
  };

  const handleImportCsv = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await apiFetch<{ updated_count: number; errors: string[] }>('/api/inventory/import-csv', {
        method: 'POST',
        body: JSON.stringify({ csv_text: csvText }),
      });
      setShowCsvModal(false);
      notify(`CSV import complete: ${res.updated_count} items updated${res.errors.length ? ` (${res.errors.length} warnings)` : ''}.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CSV import failed.');
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/pharmacies/profile', {
        method: 'PUT',
        body: JSON.stringify({
          name: pName,
          address_line: pAddress,
          area: pArea,
          city: pCity,
          pin_code: pPin,
          phone: pPhone,
          operating_hours: pHours,
          is_24_hours: pIs24,
        }),
      });
      notify('Pharmacy profile and operating hours updated.');
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save pharmacy profile.');
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <p className="text-xs text-slate-500">
            Pharmacy Workspace · {pharmacy.is_verified ? 'Verified Outlet' : `Status: ${pharmacy.verification_status}`}
            {pharmacy.is_demo ? ' · DEMO Pharmacy' : ''}
          </p>
          <h1 className="font-display text-2xl font-bold text-[#172B4D]">{pharmacy.name}</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCsvModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#172B4D] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            Import CSV
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#172B4D] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => {
              setQtyInput('30');
              setPriceInput('40');
              setThresholdInput('10');
              setBatchInput('');
              setShowAddModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Medicine
          </button>
        </div>
      </div>

      {toast && (
        <div className="px-4 py-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
          {toast}
        </div>
      )}
      {error && (
        <div className="px-4 py-3 rounded-lg bg-red-50 border border-red-200 text-xs font-semibold text-red-800">
          {error}
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Total Listed</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#172B4D] tabular-nums">{totalCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Available</p>
          <p className="mt-1 font-display text-2xl font-bold text-emerald-700 tabular-nums">{availableCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Low Stock</p>
          <p className="mt-1 font-display text-2xl font-bold text-amber-700 tabular-nums">{lowStockCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-xs text-slate-500">Unavailable</p>
          <p className="mt-1 font-display text-2xl font-bold text-red-700 tabular-nums">{unavailableCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4 col-span-2 lg:col-span-1">
          <p className="text-xs text-slate-500">Logged Updates</p>
          <p className="mt-1 font-display text-2xl font-bold text-[#155EEF] tabular-nums">{history.length}</p>
        </div>
      </div>

      {/* Workspace Navigation Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
        {(
          [
            ['inventory', 'Inventory Management'],
            ['history', `Alerts & Audit Log (${notifications.length})`],
            ['analytics', 'Inventory & Search Analytics'],
            ['profile', 'Pharmacy Profile & Hours'],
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

      {tab === 'inventory' && (
        <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="p-4 border-b border-slate-200 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search pharmacy inventory by name or composition..."
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
              />
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg text-xs">
              {(['all', 'available', 'low_stock', 'out_of_stock'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setStatusFilter(s)}
                  className={`px-2.5 py-1.5 rounded font-medium capitalize cursor-pointer whitespace-nowrap shrink-0 ${
                    statusFilter === s ? 'bg-white text-[#172B4D] shadow-xs font-semibold' : 'text-slate-600'
                  }`}
                >
                  {s.replaceAll('_', ' ')}
                </button>
              ))}
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4">Medicine Name</th>
                  <th className="py-3 px-4">Composition</th>
                  <th className="py-3 px-4">Strength / Form</th>
                  <th className="py-3 px-4 text-right">Quantity</th>
                  <th className="py-3 px-4 text-right">Listed Price</th>
                  <th className="py-3 px-4">Availability</th>
                  <th className="py-3 px-4">Last Updated</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredInventory.map((item) => {
                  const avail = availabilityLabel(item.availability_status);
                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-semibold text-[#172B4D]">
                        {item.medicine.generic_name}
                        {item.batch_number && (
                          <span className="block text-[11px] font-mono font-normal text-slate-500">
                            {item.batch_number}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">{item.medicine.normalized_composition}</td>
                      <td className="py-3 px-4 text-xs text-slate-700 tabular-nums">
                        {item.medicine.strength} · {item.medicine.dosage_form}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#172B4D] tabular-nums">
                        {item.quantity}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold text-[#172B4D] tabular-nums">
                        {formatCurrency(item.listed_price, item.currency)}
                      </td>
                      <td className="py-3 px-4">
                        <span className={`inline-block px-2 py-0.5 text-xs font-semibold rounded border ${avail.surfaceColor} ${avail.textColor}`}>
                          {avail.text}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 tabular-nums">
                        {formatTimestamp(item.last_stock_update)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingItem(item);
                              setQtyInput(String(item.quantity));
                              setPriceInput(String(item.listed_price));
                              setThresholdInput(String(item.low_stock_threshold));
                              setBatchInput(item.batch_number || '');
                            }}
                            title="Edit quantity and price"
                            className="p-1.5 text-slate-600 hover:text-[#155EEF] hover:bg-blue-50 rounded cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleUnavailable(item)}
                            className="px-2 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded cursor-pointer whitespace-nowrap"
                          >
                            {item.is_manually_unavailable ? 'Mark Available' : 'Mark Unavailable'}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item.id)}
                            title="Remove medicine"
                            className="p-1.5 text-slate-400 hover:text-red-700 hover:bg-red-50 rounded cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="grid lg:grid-cols-12 gap-6">
          <div className="lg:col-span-5 bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="font-display text-base font-semibold text-[#172B4D] flex items-center gap-2 mb-4">
              <Bell className="w-4 h-4 text-amber-600" />
              Low-Stock & System Alerts
            </h2>
            {notifications.length === 0 ? (
              <p className="text-sm text-slate-500">No low-stock alerts at this time.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {notifications.map((n) => (
                  <div key={n.id} className="py-3">
                    <p className="text-xs font-semibold text-[#172B4D]">{n.title}</p>
                    <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                    <p className="text-[11px] text-slate-400 mt-1 tabular-nums">{formatTimestamp(n.created_at)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-white rounded-xl border border-slate-200 p-5">
            <h2 className="font-display text-base font-semibold text-[#172B4D] mb-4">
              Stock Update Audit Log
            </h2>
            <div className="divide-y divide-slate-100 max-h-[460px] overflow-y-auto">
              {history.map((h) => (
                <div key={h.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <p className="font-semibold text-[#172B4D]">
                      {h.generic_name} ({h.strength})
                    </p>
                    <p className="text-slate-600">
                      Qty: <span className="font-mono tabular-nums">{h.previous_quantity} → {h.new_quantity}</span> · {h.previous_status} → {h.new_status}
                    </p>
                  </div>
                  <div className="text-right text-slate-500 shrink-0 tabular-nums">
                    <p>{h.update_source}</p>
                    <p>{formatTimestamp(h.created_at)}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'analytics' && (
        <div className="grid lg:grid-cols-2 gap-6">
          <AnalyticsBarChart
            title="Inventory Availability Distribution"
            subtitle="Calculated from live pharmacy inventory quantities and thresholds"
            accentColor="#0D9488"
            data={[
              { label: 'In Stock (Above Threshold)', value: availableCount, sublabel: 'items' },
              { label: 'Low Stock (At or Below Threshold)', value: lowStockCount, sublabel: 'items' },
              { label: 'Out of Stock / Marked Unavailable', value: unavailableCount, sublabel: 'items' },
            ]}
          />
          <AnalyticsBarChart
            title="Aggregate Customer Medicine Demand"
            subtitle="Anonymized search trends across MediFind AI (no customer PII shared)"
            accentColor="#155EEF"
            data={trends.map((t) => ({ label: t.query_text, value: t.search_count, sublabel: 'searches' }))}
          />
        </div>
      )}

      {tab === 'profile' && (
        <form onSubmit={handleSaveProfile} className="bg-white rounded-xl border border-slate-200 p-6 max-w-2xl space-y-4">
          <h2 className="font-display text-lg font-semibold text-[#172B4D]">Pharmacy Profile & Operating Hours</h2>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Pharmacy Name</label>
            <input required value={pName} onChange={(e) => setPName(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Address</label>
            <input required value={pAddress} onChange={(e) => setPAddress(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Area</label>
              <input required value={pArea} onChange={(e) => setPArea(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
              <input required value={pCity} onChange={(e) => setPCity(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">PIN Code</label>
              <input required value={pPin} onChange={(e) => setPPin(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
            </div>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Contact Phone</label>
              <input required value={pPhone} onChange={(e) => setPPhone(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Operating Hours</label>
              <input required value={pHours} onChange={(e) => setPHours(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input type="checkbox" checked={pIs24} onChange={(e) => setPIs24(e.target.checked)} className="rounded border-slate-300" />
            Open 24 Hours
          </label>
          <div>
            <button type="submit" className="px-4 py-2 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg cursor-pointer">
              Save Pharmacy Profile
            </button>
          </div>
        </form>
      )}

      {/* Add Medicine Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-display font-semibold text-[#172B4D]">Add Medicine to Inventory</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddMedicine} className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Catalog Medicine</label>
                <select
                  value={selectedMedId}
                  onChange={(e) => setSelectedMedId(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 bg-white"
                >
                  {catalog.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.generic_name} {m.strength} ({m.dosage_form})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
                  <input type="number" min="0" required value={qtyInput} onChange={(e) => setQtyInput(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Price (₹)</label>
                  <input type="number" min="0" step="0.01" required value={priceInput} onChange={(e) => setPriceInput(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Low Threshold</label>
                  <input type="number" min="1" required value={thresholdInput} onChange={(e) => setThresholdInput(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 tabular-nums" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Batch Number (Optional)</label>
                <input value={batchInput} onChange={(e) => setBatchInput(e.target.value)} placeholder="BATCH-2026-01" className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              </div>
              <button type="submit" className="w-full py-2.5 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg cursor-pointer">
                Add to Inventory
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Edit Medicine Modal */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-display font-semibold text-[#172B4D]">
                Update {editingItem.medicine.generic_name} ({editingItem.medicine.strength})
              </h3>
              <button type="button" onClick={() => setEditingItem(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleEditSave} className="p-5 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Quantity</label>
                  <input type="number" min="0" required value={qtyInput} onChange={(e) => setQtyInput(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Price (₹)</label>
                  <input type="number" min="0" step="0.01" required value={priceInput} onChange={(e) => setPriceInput(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 tabular-nums" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Low Threshold</label>
                  <input type="number" min="1" required value={thresholdInput} onChange={(e) => setThresholdInput(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 tabular-nums" />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Batch Number</label>
                <input value={batchInput} onChange={(e) => setBatchInput(e.target.value)} className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300" />
              </div>
              <button type="submit" className="w-full py-2.5 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg cursor-pointer">
                Save Stock Update
              </button>
            </form>
          </div>
        </div>
      )}

      {/* CSV Import Modal */}
      {showCsvModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
              <h3 className="font-display font-semibold text-[#172B4D]">Import Inventory via CSV</h3>
              <button type="button" onClick={() => setShowCsvModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleImportCsv} className="p-5 space-y-4">
              <p className="text-xs text-slate-600">
                Upload a CSV file or paste rows with headers: <code className="text-[#172B4D]">medicine_id,quantity,listed_price,low_stock_threshold</code>.
              </p>
              <input type="file" accept=".csv,text/csv" onChange={handleCsvFileUpload} className="block text-xs text-slate-600" />
              <textarea
                rows={6}
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full p-3 text-xs font-mono rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
              />
              <button type="submit" className="w-full py-2.5 text-sm font-semibold text-white bg-[#0D9488] hover:bg-[#0B7D72] rounded-lg cursor-pointer">
                Run CSV Import
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
