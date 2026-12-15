import { useState } from 'react';
import { Menu, X } from 'lucide-react';
import type { AppView, User } from '../types';

interface NavbarProps {
  currentView: AppView;
  user: User | null;
  onNavigate: (view: AppView) => void;
  onOpenAuth: () => void;
  onLogout: () => void;
}

export function Navbar({ currentView, user, onNavigate, onOpenAuth, onLogout }: NavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const navItems: Array<{ label: string; view: AppView; active: boolean }> = [
    {
      label: 'Search',
      view: { page: 'search' },
      active: currentView.page === 'search' || currentView.page === 'medicine',
    },
    {
      label: 'Nearby Map',
      view: { page: 'nearby' },
      active: currentView.page === 'nearby' || currentView.page === 'pharmacy',
    },
    {
      label: 'Pharmacy Portal',
      view: { page: 'pharmacy-dashboard' },
      active: currentView.page === 'pharmacy-dashboard',
    },
    {
      label: 'Admin',
      view: { page: 'admin-dashboard' },
      active: currentView.page === 'admin-dashboard',
    },
  ];

  const handleNav = (view: AppView) => {
    setMobileOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single text wordmark */}
        <button
          type="button"
          onClick={() => handleNav({ page: 'home' })}
          className="font-display text-lg font-bold tracking-tight text-[#172B4D] hover:text-[#155EEF] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          MediFind AI
        </button>

        {/* Zone 2: 4 clean single-line text nav links */}
        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
          {navItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => handleNav(item.view)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors cursor-pointer ${
                item.active
                  ? 'border-[#155EEF] text-[#172B4D] font-semibold'
                  : 'border-transparent hover:text-[#172B4D] hover:border-slate-300'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>

        {/* Zone 3: Single primary action */}
        <div className="hidden md:flex items-center gap-3 shrink-0">
          {user ? (
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => handleNav({ page: 'profile' })}
                className="text-sm font-medium text-[#172B4D] hover:text-[#155EEF] whitespace-nowrap shrink-0 max-w-[160px] truncate cursor-pointer"
              >
                {user.full_name}
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="px-4 py-2 text-xs font-semibold text-[#172B4D] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-4 py-2 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Sign In
            </button>
          )}
        </div>

        <button
          type="button"
          aria-label="Toggle navigation menu"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden p-2 text-[#172B4D] rounded-lg hover:bg-slate-100"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-slate-200 bg-white px-4 py-3 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.label}
              type="button"
              onClick={() => handleNav(item.view)}
              className={`block w-full text-left px-3 py-2.5 rounded-lg text-sm font-medium ${
                item.active ? 'bg-[#155EEF]/10 text-[#155EEF]' : 'text-slate-700 hover:bg-slate-50'
              }`}
            >
              {item.label}
            </button>
          ))}
          <div className="pt-2 border-t border-slate-100">
            {user ? (
              <div className="flex items-center justify-between px-3 py-2">
                <button
                  type="button"
                  onClick={() => handleNav({ page: 'profile' })}
                  className="text-sm font-semibold text-[#172B4D] truncate"
                >
                  {user.full_name}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileOpen(false);
                    onLogout();
                  }}
                  className="text-xs font-semibold text-red-700 px-3 py-1.5 bg-red-50 rounded-md"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  onOpenAuth();
                }}
                className="w-full py-2.5 text-sm font-semibold text-white bg-[#155EEF] rounded-lg"
              >
                Sign In / Register
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
