import { useEffect, useState, type FormEvent } from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { apiFetch, setAuthToken } from '../lib/api';
import type { User } from '../types';

interface AuthModalProps {
  open: boolean;
  initialMode?: 'login' | 'register' | 'admin';
  onClose: () => void;
  onSuccess: (user: User) => void;
}

export function AuthModal({ open, initialMode = 'login', onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register' | 'admin'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<'customer' | 'pharmacy_owner'>('customer');
  const [city, setCity] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [adminStatus, setAdminStatus] = useState<{ has_admin: boolean; requires_env_passcode: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setError(null);
  }, [initialMode, open]);

  useEffect(() => {
    if (!open || mode !== 'admin') return;
    apiFetch<{ has_admin: boolean; requires_env_passcode: boolean }>('/api/auth/admin/status')
      .then(setAdminStatus)
      .catch(() => setAdminStatus(null));
  }, [open, mode]);

  if (!open) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
        const res = await apiFetch<{ token: string; user: User }>('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password }),
        });
        setAuthToken(res.token);
        onSuccess(res.user);
        onClose();
      } else if (mode === 'register') {
        const res = await apiFetch<{ token: string; user: User }>('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ full_name: fullName, email, password, role, city, pin_code: pinCode }),
        });
        setAuthToken(res.token);
        onSuccess(res.user);
        onClose();
      } else {
        const endpoint =
          adminStatus && !adminStatus.has_admin
            ? '/api/auth/admin/claim'
            : adminStatus?.requires_env_passcode
              ? '/api/auth/admin/claim'
              : '/api/auth/login';
        const res = await apiFetch<{ token: string; user: User }>(endpoint, {
          method: 'POST',
          body: JSON.stringify({
            email: email || 'admin@medifind.local',
            password,
            full_name: fullName || 'Platform Administrator',
          }),
        });
        setAuthToken(res.token);
        onSuccess(res.user);
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoSession = async (demoRole: 'customer' | 'pharmacy_owner') => {
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: User }>('/api/auth/demo-session', {
        method: 'POST',
        body: JSON.stringify({ role: demoRole }),
      });
      setAuthToken(res.token);
      onSuccess(res.user);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start demo session.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
      <div className="w-full max-w-md bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <h2 className="font-display text-lg font-semibold text-[#172B4D]">
            {mode === 'login' ? 'Sign in to MediFind AI' : mode === 'register' ? 'Create Account' : 'Administrator Access'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="px-6 pt-4">
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg text-xs font-medium">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 rounded-md transition-colors cursor-pointer ${
                mode === 'login' ? 'bg-white text-[#172B4D] shadow-xs font-semibold' : 'text-slate-600 hover:text-[#172B4D]'
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 rounded-md transition-colors cursor-pointer ${
                mode === 'register' ? 'bg-white text-[#172B4D] shadow-xs font-semibold' : 'text-slate-600 hover:text-[#172B4D]'
              }`}
            >
              Register
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('admin');
                setError(null);
              }}
              className={`py-2 rounded-md transition-colors cursor-pointer ${
                mode === 'admin' ? 'bg-white text-[#172B4D] shadow-xs font-semibold' : 'text-slate-600 hover:text-[#172B4D]'
              }`}
            >
              Admin
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          {mode === 'admin' && adminStatus && !adminStatus.has_admin && !adminStatus.requires_env_passcode && (
            <div className="p-3 rounded-lg bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-[#155EEF] shrink-0 mt-0.5" />
              <span>
                First-run setup: claim the initial administrator account below. Once claimed, this setup locks automatically.
              </span>
            </div>
          )}

          {(mode === 'register' || (mode === 'admin' && adminStatus && !adminStatus.has_admin)) && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={mode === 'admin' ? 'Platform Administrator' : 'Dr. Neha Verma'}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
              />
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Account Role</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRole('customer')}
                  className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    role === 'customer'
                      ? 'border-[#155EEF] bg-[#155EEF]/5 text-[#155EEF]'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Customer / Patient
                </button>
                <button
                  type="button"
                  onClick={() => setRole('pharmacy_owner')}
                  className={`py-2 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                    role === 'pharmacy_owner'
                      ? 'border-[#155EEF] bg-[#155EEF]/5 text-[#155EEF]'
                      : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  Pharmacy Owner
                </button>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email Address</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={mode === 'admin' ? 'admin@medifind.local' : 'you@example.com'}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              {mode === 'admin' && adminStatus?.requires_env_passcode ? 'Administrator Passcode' : 'Password'}
            </label>
            <input
              type="password"
              required
              minLength={mode === 'admin' && adminStatus?.requires_env_passcode ? 1 : 8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
            />
          </div>

          {mode === 'register' && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">City</label>
                <input
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="Bengaluru"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">PIN Code</label>
                <input
                  type="text"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  placeholder="560001"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-300 focus:outline-none focus:border-[#155EEF]"
                />
              </div>
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#155EEF] hover:bg-[#1149C7] disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            {loading
              ? 'Verifying...'
              : mode === 'login'
                ? 'Sign In'
                : mode === 'register'
                  ? 'Create Account'
                  : adminStatus && !adminStatus.has_admin
                    ? 'Claim Administrator Access'
                    : 'Sign In as Administrator'}
          </button>

          {mode !== 'admin' && (
            <div className="pt-4 border-t border-slate-100 space-y-2">
              <p className="text-xs text-slate-500 text-center">Academic Preview — Explore with clearly marked DEMO accounts</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoSession('customer')}
                  className="py-2 px-3 text-xs font-medium text-[#172B4D] bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
                >
                  DEMO Customer
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => handleDemoSession('pharmacy_owner')}
                  className="py-2 px-3 text-xs font-medium text-[#0D9488] bg-[#0D9488]/10 hover:bg-[#0D9488]/15 rounded-lg transition-colors cursor-pointer"
                >
                  DEMO Pharmacy Owner
                </button>
              </div>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
