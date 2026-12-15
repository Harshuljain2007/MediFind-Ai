import { useEffect, useState, type FormEvent } from 'react';
import { apiFetch, getApiBaseUrl, setApiBaseUrl, setAuthToken } from './lib/api';
import type { AppView, User } from './types';
import { Navbar } from './components/Navbar';
import { AuthModal } from './components/AuthModal';
import { HomePage } from './components/HomePage';
import { MedicineSearchPage } from './components/MedicineSearchPage';
import { MedicineDetailsPage } from './components/MedicineDetailsPage';
import { NearbyPharmaciesPage } from './components/NearbyPharmaciesPage';
import { PharmacyDetailsPage } from './components/PharmacyDetailsPage';
import { CustomerProfilePage } from './components/CustomerProfilePage';
import { PharmacyDashboard } from './components/PharmacyDashboard';
import { AdminDashboard } from './components/AdminDashboard';
import { AiAssistantDrawer } from './components/AiAssistantDrawer';

export default function App() {
  const [view, setView] = useState<AppView>({ page: 'home' });
  const [user, setUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | 'admin'>('login');
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [apiDisconnected, setApiDisconnected] = useState(false);
  const [apiInput, setApiInput] = useState(getApiBaseUrl());

  useEffect(() => {
    apiFetch<{ status: string }>('/api/health')
      .then(() => setApiDisconnected(false))
      .catch(() => setApiDisconnected(true));
  }, []);

  const handleConnectBackend = async (e: FormEvent) => {
    e.preventDefault();
    setApiBaseUrl(apiInput);
    try {
      await apiFetch<{ status: string }>('/api/health');
      setApiDisconnected(false);
      setView((prev) => ({ ...prev }));
    } catch {
      setApiDisconnected(true);
    }
  };

  const navigate = (next: AppView) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleLogout = () => {
    setAuthToken(null);
    setUser(null);
    if (view.page === 'profile' || view.page === 'pharmacy-dashboard' || view.page === 'admin-dashboard') {
      navigate({ page: 'home' });
    }
  };

  const handleAuthSuccess = (signedInUser: User) => {
    setUser(signedInUser);
    if (signedInUser.role === 'pharmacy_owner' && view.page === 'home') {
      navigate({ page: 'pharmacy-dashboard' });
    } else if (signedInUser.role === 'admin') {
      navigate({ page: 'admin-dashboard' });
    }
  };

  const openAuth = (mode: 'login' | 'register' | 'admin' = 'login') => {
    setAuthModalMode(mode);
    setAuthModalOpen(true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#172B4D]">
      <Navbar
        currentView={view}
        user={user}
        onNavigate={navigate}
        onOpenAuth={() => openAuth('login')}
        onLogout={handleLogout}
      />

      {apiDisconnected && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-3 text-xs text-amber-950">
          <div className="max-w-7xl mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <p>
              <strong>Backend API not connected:</strong> Static hosting (such as GitHub Pages) serves the frontend only. Connect your running Flask or Express backend URL to load live database inventory.
            </p>
            <form onSubmit={handleConnectBackend} className="flex items-center gap-2 shrink-0">
              <input
                type="url"
                value={apiInput}
                onChange={(e) => setApiInput(e.target.value)}
                placeholder="https://your-api-host.example.com"
                className="px-2.5 py-1.5 text-xs bg-white border border-amber-300 rounded-md w-64 focus:outline-none focus:border-[#155EEF]"
              />
              <button
                type="submit"
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-md whitespace-nowrap cursor-pointer"
              >
                Connect API
              </button>
            </form>
          </div>
        </div>
      )}

      <main className="flex-1">
        {view.page === 'home' && (
          <HomePage onNavigate={navigate} onOpenAssistant={() => setAssistantOpen(true)} />
        )}
        {view.page === 'search' && (
          <MedicineSearchPage
            initialQuery={view.initialQuery}
            initialMode={view.initialMode}
            onNavigate={navigate}
          />
        )}
        {view.page === 'medicine' && (
          <MedicineDetailsPage medicineId={view.id} onNavigate={navigate} />
        )}
        {view.page === 'nearby' && <NearbyPharmaciesPage onNavigate={navigate} />}
        {view.page === 'pharmacy' && (
          <PharmacyDetailsPage
            pharmacyId={view.id}
            user={user}
            onNavigate={navigate}
            onRequireAuth={() => openAuth('login')}
          />
        )}
        {view.page === 'profile' && (
          <CustomerProfilePage
            user={user}
            onUserUpdated={setUser}
            onNavigate={navigate}
            onRequireAuth={() => openAuth('login')}
          />
        )}
        {view.page === 'pharmacy-dashboard' && (
          <PharmacyDashboard user={user} onRequireAuth={() => openAuth('login')} />
        )}
        {view.page === 'admin-dashboard' && (
          <AdminDashboard user={user} onRequireAdminAuth={() => openAuth('admin')} />
        )}
      </main>

      <AuthModal
        open={authModalOpen}
        initialMode={authModalMode}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />

      <AiAssistantDrawer
        open={assistantOpen}
        onOpen={() => setAssistantOpen(true)}
        onClose={() => setAssistantOpen(false)}
      />
    </div>
  );
}
