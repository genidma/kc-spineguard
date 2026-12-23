import { useEffect, useState } from 'react';
import {
  BookOpen,
  Clock,
  Home,
  Key,
  Loader2,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  User,
} from 'lucide-react';
import { useAuth } from './hooks/useAuth';
import { AppDataProvider, applyTheme, cachedTheme } from './hooks/useAppData';
import { LogEditorProvider, useOpenLog } from './hooks/useLogEditor';
import { logSignInOnce } from './lib/securityLog';
import { LOG_META, LOG_ORDER } from './lib/logMeta';
import { checkSessionMfaState, clearLocalMfaState, refreshMfaClaims } from './lib/mfaService';
import SyncStatus from './components/SyncStatus';
import { TodayView } from './components/TodayView';
import { HistoryView } from './components/HistoryView';
import { TrendsView } from './components/TrendsView';
import { LibraryView } from './components/LibraryView';
import { ProfileView } from './components/ProfileView';
import { SecurityLogView } from './components/SecurityLogView';
import { Field, Modal, TextInput, btnGhost, btnPrimary, card } from './components/ui';

type View = 'today' | 'history' | 'trends' | 'library' | 'profile' | 'security-log';

export default function App() {
  const { user, loading, logout } = useAuth();
  const [mfaChecked, setMfaChecked] = useState(false);
  const [mfaVerified, setMfaVerified] = useState(false);
  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCheckError, setMfaCheckError] = useState<string | null>(null);
  const [mfaCheckNonce, setMfaCheckNonce] = useState(0);

  useEffect(() => {
    applyTheme(cachedTheme());
  }, []);

  useEffect(() => {
    if (loading) return;
    let cancelled = false;

    if (!user) {
      setMfaChecked(true);
      setMfaVerified(false);
      setMfaRequired(false);
      setMfaCheckError(null);
      return;
    }

    setMfaChecked(false);
    setMfaCheckError(null);

    (async () => {
      const state = await checkSessionMfaState(user);
      if (cancelled) return;

      // Clean legacy local flag; server/session state is source of truth.
      clearLocalMfaState(user.uid);

      if (!state.enabled) {
        setMfaRequired(false);
        setMfaVerified(true);
        return;
      }

      setMfaRequired(true);
      if (state.verified) {
        setMfaVerified(true);
        return;
      }

      // Fail closed: if we couldn't confirm this exact session is verified, require MFA.
      setMfaVerified(false);
      if (state.offline) {
        setMfaCheckError('Could not confirm your MFA session right now. Connect to the internet and try again.');
      } else if (state.enabled) {
        setMfaCheckError(null);
      }
    })()
      .catch((err) => {
        if (cancelled) return;
        console.error('[mfa] session check failed', err);
        setMfaRequired(true);
        setMfaVerified(false);
        setMfaCheckError('Could not confirm your MFA session. Please try again.');
      })
      .finally(() => {
        if (!cancelled) setMfaChecked(true);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.uid, loading, mfaCheckNonce]);

  useEffect(() => {
    if (user && mfaChecked && mfaVerified) {
      void logSignInOnce(user);
    }
  }, [user, mfaChecked, mfaVerified]);

  if (loading || (user && !mfaChecked)) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#0051ae]" />
      </div>
    );
  }

  if (!user) {
    return (
      <>
        <SyncStatus signedIn={false} />
        <AuthScreen />
      </>
    );
  }

  if (!mfaVerified) {
    if (mfaCheckError && !mfaRequired) {
      // Defensive fallback; normally mfaRequired is true in fail-closed path.
      return (
        <div className="min-h-screen flex items-center justify-center px-4">
          <div className={`${card} w-full max-w-md p-8 text-center space-y-4`}>
            <ShieldCheck className="w-12 h-12 text-[#0051ae] mx-auto" />
            <h2 className="text-xl font-black">Security check required</h2>
            <p className="text-sm text-[#424753] dark:text-gray-300">{mfaCheckError}</p>
            <div className="flex gap-2">
              <button type="button" className={btnGhost + ' flex-1'} onClick={() => setMfaCheckNonce((n) => n + 1)}>
                <RefreshCw className="w-4 h-4" /> Retry
              </button>
              <button type="button" className={btnPrimary + ' flex-1'} onClick={() => void logout()}>
                Sign out
              </button>
            </div>
          </div>
        </div>
      );
    }

    return (
      <MfaGate
        user={user}
        checkError={mfaCheckError}
        onRetryCheck={() => setMfaCheckNonce((n) => n + 1)}
        onVerified={async () => {
          setMfaCheckError(null);
          try {
            await refreshMfaClaims(user);
            clearLocalMfaState(user.uid);
            setMfaVerified(true);
            setMfaChecked(true);
          } catch (e) {
            console.error('[mfa] token refresh after verification failed', e);
            setMfaRequired(true);
            setMfaVerified(false);
            setMfaCheckError('MFA verified, but refreshing your session failed. Please retry.');
          }
        }}
        onCancel={() => void logout()}
      />
    );
  }

  return (
    <AppDataProvider uid={user.uid}>
      <LogEditorProvider>
        <SyncStatus signedIn />
        <Shell />
      </LogEditorProvider>
    </AppDataProvider>
  );
}

function Shell() {
  const [view, setView] = useState<View>('today');
  const [pickerOpen, setPickerOpen] = useState(false);
  const openLog = useOpenLog();

  const navItems: { id: View; label: string; icon: any }[] = [
    { id: 'today', label: 'Today', icon: Home },
    { id: 'history', label: 'History', icon: Clock },
    { id: 'trends', label: 'Trends', icon: TrendingUp },
    { id: 'library', label: 'Library', icon: BookOpen },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  return (
    <div className="min-h-screen md:flex">
      {/* Desktop sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-60 md:fixed md:inset-y-0 bg-white dark:bg-gray-900 border-r border-[#e4e8f0] dark:border-gray-800 p-5 justify-between">
        <div>
          <div className="flex items-center gap-2.5 mb-8 px-2">
            <img src="/favicon.svg" alt="" className="w-8 h-8" />
            <div>
              <div className="font-black text-lg tracking-tight leading-none">kc-spineguard</div>
              <div className="text-[10px] font-bold uppercase tracking-widest text-[#88909f] mt-0.5">Sciatica log</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            className={`${btnPrimary} w-full mb-6`}
            data-testid="desktop-log-btn"
          >
            <Plus className="w-5 h-5" /> Log entry
          </button>
          <nav className="space-y-1">
            {navItems.map((n) => {
              const active = view === n.id || (n.id === 'profile' && view === 'security-log');
              return (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setView(n.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl font-bold text-sm transition-colors ${
                    active
                      ? 'bg-[#f0f4fc] dark:bg-gray-800 text-[#0051ae] dark:text-white'
                      : 'text-[#424753] dark:text-gray-400 hover:bg-[#f7f9ff] dark:hover:bg-gray-800/50'
                  }`}
                >
                  <n.icon className="w-5 h-5" />
                  {n.label}
                </button>
              );
            })}
          </nav>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 md:ml-60 px-4 pt-6 pb-28 md:pb-12 max-w-4xl mx-auto w-full">
        {view === 'today' && <TodayView />}
        {view === 'history' && <HistoryView />}
        {view === 'trends' && <TrendsView />}
        {view === 'library' && <LibraryView />}
        {view === 'profile' && <ProfileView onOpenSecurityLog={() => setView('security-log')} />}
        {view === 'security-log' && <SecurityLogView onBack={() => setView('profile')} />}
      </main>

      {/* Mobile bottom bar with center Log (+) button */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 bg-[#f7f9ff]/90 dark:bg-gray-900/90 backdrop-blur-xl border-t border-[#e4e8f0] dark:border-gray-800 px-2 pt-2"
        style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}
      >
        <div className="flex items-center justify-around">
          {navItems.slice(0, 2).map((n) => (
            <MobileTab key={n.id} item={n} active={view === n.id} onClick={() => setView(n.id)} />
          ))}
          <button
            type="button"
            onClick={() => setPickerOpen(true)}
            aria-label="Log entry"
            data-testid="mobile-log-btn"
            className="w-12 h-12 -mt-5 rounded-full bg-gradient-to-r from-[#0051ae] to-[#0969da] text-white shadow-lg flex items-center justify-center active:scale-95 transition-transform"
          >
            <Plus className="w-6 h-6" />
          </button>
          {navItems.slice(2, 4).map((n) => (
            <MobileTab key={n.id} item={n} active={view === n.id} onClick={() => setView(n.id)} />
          ))}
          <MobileTab
            item={navItems[4]}
            active={view === 'profile' || view === 'security-log'}
            onClick={() => setView('profile')}
          />
        </div>
      </nav>

      {/* Log type picker modal */}
      <Modal open={pickerOpen} onClose={() => setPickerOpen(false)} title="What would you like to log?">
        <div className="grid grid-cols-3 gap-2.5">
          {LOG_ORDER.map((t) => {
            const M = LOG_META[t];
            return (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setPickerOpen(false);
                  openLog(t);
                }}
                className={`${card} p-3 flex flex-col items-center gap-2 hover:bg-[#f0f4fc] dark:hover:bg-gray-700 transition-colors`}
              >
                <span className={`w-11 h-11 rounded-2xl flex items-center justify-center ${M.bg}`}>
                  <M.icon className="w-5 h-5" style={{ color: M.color }} />
                </span>
                <span className="text-xs font-bold text-center">{M.label}</span>
              </button>
            );
          })}
        </div>
      </Modal>
    </div>
  );
}

function MobileTab({ item, active, onClick }: { item: { label: string; icon: any }; active: boolean; onClick: () => void }) {
  const Icon = item.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-bold ${
        active ? 'text-[#0051ae] dark:text-white' : 'text-[#88909f]'
      }`}
    >
      <Icon className="w-5 h-5" />
      <span>{item.label}</span>
    </button>
  );
}

// ============================================================================
// Auth & MFA screens (ported from kc-rhythm)
// ============================================================================
function AuthScreen() {
  const { login, signup, sendPasswordReset, error, setError } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [resetMsg, setResetMsg] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetMsg('');
    setBusy(true);
    try {
      if (mode === 'login') await login(email, password);
      else if (mode === 'signup') await signup(email, password);
      else {
        await sendPasswordReset(email);
        setResetMsg('Password reset email sent. Check your inbox.');
      }
    } catch {
      /* error set by hook */
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-12">
      <div className={`${card} w-full max-w-md p-8`}>
        <div className="flex items-center gap-3 mb-6">
          <img src="/favicon.svg" alt="" className="w-10 h-10" />
          <div>
            <h1 className="text-2xl font-black tracking-tight">kc-spineguard</h1>
            <p className="text-xs text-[#424753] dark:text-gray-400">
              {mode === 'login' ? 'Sign in to sync your logs' : mode === 'signup' ? 'Create your account' : 'Reset your password'}
            </p>
          </div>
        </div>

        <form onSubmit={submit} className="space-y-4">
          <Field label="Email">
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#88909f]" />
              <TextInput
                type="email"
                required
                className="pl-11"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                data-testid="auth-email"
              />
            </div>
          </Field>

          {mode !== 'reset' && (
            <Field label="Password">
              <div className="relative">
                <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#88909f]" />
                <TextInput
                  type="password"
                  required
                  minLength={6}
                  className="pl-11"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••"
                  data-testid="auth-password"
                />
              </div>
            </Field>
          )}

          {error && <p className="text-xs font-bold text-red-600">{error}</p>}
          {resetMsg && <p className="text-xs font-bold text-emerald-600">{resetMsg}</p>}

          <button type="submit" disabled={busy} className={btnPrimary + ' w-full'} data-testid="auth-submit">
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : mode === 'login' ? 'Sign In' : mode === 'signup' ? 'Create Account' : 'Send Reset Link'}
          </button>
        </form>

        <div className="mt-6 flex flex-col gap-2 text-center text-xs font-bold">
          {mode === 'login' && (
            <>
              <button type="button" onClick={() => { setMode('signup'); setError(null); }} className="text-[#0051ae] hover:underline" data-testid="switch-to-signup">
                Need an account? Sign up
              </button>
              <button type="button" onClick={() => { setMode('reset'); setError(null); }} className="text-[#88909f] hover:underline">
                Forgot password?
              </button>
            </>
          )}
          {mode !== 'login' && (
            <button type="button" onClick={() => { setMode('login'); setError(null); }} className="text-[#0051ae] hover:underline">
              Back to sign in
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function MfaGate({
  user,
  checkError,
  onRetryCheck,
  onVerified,
  onCancel,
}: {
  user: import('firebase/auth').User;
  checkError: string | null;
  onRetryCheck: () => void;
  onVerified: () => Promise<void> | void;
  onCancel: () => void;
}) {
  const [useBackup, setUseBackup] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [backupAccepted, setBackupAccepted] = useState<{ remaining: number } | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      if (useBackup) {
        const { verifyMfaBackupCode } = await import('./lib/mfaService');
        const res = await verifyMfaBackupCode(user, code);
        setBackupAccepted({ remaining: res.remainingCount ?? 0 });
      } else {
        const { verifyMfaTotp } = await import('./lib/mfaService');
        await verifyMfaTotp(user, code);
        await onVerified();
      }
    } catch (err: any) {
      setError(err?.message || 'Could not verify right now. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  if (backupAccepted !== null) {
    const remainingCount = backupAccepted.remaining;
    const isLow = remainingCount <= 2;
    return (
      <div className="min-h-screen flex items-center justify-center px-4">
        <div className={`${card} w-full max-w-md p-8 text-center space-y-4`}>
          <ShieldCheck className="w-12 h-12 text-emerald-600 mx-auto" />
          <h2 className="text-xl font-black">Backup code accepted</h2>
          <p className="text-sm text-[#424753] dark:text-gray-300">
            MFA remains enabled on your account.
          </p>
          <div
            className={`rounded-2xl p-3 text-sm font-bold border ${
              remainingCount === 0
                ? 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800'
                : isLow
                  ? 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800'
                  : 'bg-[#f0f4fc] text-[#0051ae] border-[#e4e8f0] dark:bg-gray-800 dark:text-[#58a6ff] dark:border-gray-700'
            }`}
          >
            <div>
              {remainingCount} backup {remainingCount === 1 ? 'code' : 'codes'} remaining
            </div>
            {remainingCount === 0 && (
              <p className="text-xs font-semibold mt-1">
                No backup codes left. Disable and re-enable MFA in Profile to generate a new set.
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void onVerified()}
            className={btnPrimary + ' w-full'}
          >
            Continue
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <div className={`${card} w-full max-w-md p-8 text-center`}>
        <ShieldCheck className="w-12 h-12 text-[#0051ae] mx-auto mb-3" />
        <h2 className="text-xl font-black mb-1">Two-Factor Authentication</h2>
        <p className="text-xs text-[#424753] dark:text-gray-400 mb-6">
          {useBackup ? 'Enter one of your backup recovery codes.' : 'Enter the 6-digit code from your authenticator app.'}
        </p>
        {checkError && (
          <div className="mb-4 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-left text-xs font-semibold text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300">
            <p>{checkError}</p>
            <button type="button" onClick={onRetryCheck} className="mt-2 inline-flex items-center gap-1 font-bold underline">
              <RefreshCw className="w-3 h-3" /> Retry check
            </button>
          </div>
        )}
        <form onSubmit={submit} className="space-y-4 text-left">
          <Field label={useBackup ? 'Backup code' : 'Verification code'}>
            <div className="relative">
              <Key className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-[#88909f]" />
              <TextInput
                className="pl-11 text-center font-mono tracking-widest text-lg"
                value={code}
                onChange={(e) => setCode(useBackup ? e.target.value.toUpperCase() : e.target.value.replace(/\D/g, ''))}
                maxLength={useBackup ? 12 : 6}
                placeholder={useBackup ? 'XXXX-XXXX' : '000000'}
                inputMode={useBackup ? 'text' : 'numeric'}
                autoComplete="one-time-code"
              />
            </div>
          </Field>
          {error && <p className="text-xs font-bold text-red-600">{error}</p>}
          <button type="submit" disabled={busy} className={btnPrimary + ' w-full'}>
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Verify'}
          </button>
        </form>
        <div className="mt-6 flex flex-col gap-2 text-xs font-bold">
          <button type="button" onClick={() => { setUseBackup((b) => !b); setCode(''); setError(''); }} className="text-[#0051ae]">
            {useBackup ? 'Use authenticator code' : 'Lost device? Use a backup code'}
          </button>
          <button type="button" onClick={onCancel} className="text-[#88909f]">
            Sign out
          </button>
        </div>
      </div>
    </div>
  );
}
