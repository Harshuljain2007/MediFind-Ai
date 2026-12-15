import { useState } from 'react';
import { setAuthToken } from './lib/api';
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
