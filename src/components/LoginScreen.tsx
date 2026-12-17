import { type FormEvent, useState } from 'react';
import { sendPasswordResetEmail } from 'firebase/auth';
import {
  Eye,
  EyeOff,
  Lock,
  LogIn,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { auth } from '../firebase';
import { signInToCloud } from '../db/cloudSync';
import dairyLogo from '../464078.png';

interface LoginScreenProps {
  dairyName: string;
  onLoginSuccess: () => void;
}

function getFriendlyAuthError(err: unknown): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code ?? '')
      : '';

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Email ID ya Password galat hai. Sahi Firebase Email aur Password dalein.';
  }
  if (code === 'auth/invalid-email' || code === 'auth/missing-email') {
    return 'Email ID ka format sahi nahi hai.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Internet connection check karein (network error).';
  }
  if (code === 'auth/too-many-requests') {
    return 'Bahut baar galat koshish hui hai. Thodi der baad dobara try karein.';
  }
  return err instanceof Error
    ? err.message
    : 'Login fail ho gaya. Dobara try karein.';
}

export function LoginScreen({ dairyName, onLoginSuccess }: LoginScreenProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !password) {
      setError('Email ID aur Password dono bharein.');
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('Pehli baar login ke liye internet chalu hona zaroori hai.');
      return;
    }

    setBusy(true);
    try {
      await signInToCloud(trimmedEmail, password);
      setPassword('');
      onLoginSuccess();
    } catch (err) {
      setError(getFriendlyAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Password reset ke liye pehle upar apni Email ID bharein.');
      return;
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setError('Reset link bhejne ke liye internet chalu hona zaroori hai.');
      return;
    }

    setResetBusy(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setInfoMessage(
        `Password reset link ${trimmedEmail} par bhej diya gaya hai. Inbox aur Spam folder check karein.`
      );
    } catch (err) {
      setError(getFriendlyAuthError(err));
    } finally {
      setResetBusy(false);
    }
  };

  return (
    <div className="erp-shell-bg min-h-screen w-full flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-2xl border border-[#b9ddd4] overflow-hidden">
        <div className="bg-gradient-to-r from-[#0b4f41] via-[#0f5c4c] to-[#157560] px-6 py-6 text-white text-center">
          <img
            src={dairyLogo}
            alt={dairyName}
            className="w-24 h-24 object-contain rounded-2xl mx-auto mb-2 drop-shadow-lg"
          />
          <h1 className="text-[20px] font-bold tracking-wide leading-tight">
            {dairyName}
          </h1>
          <p className="font-tagline text-[#d1fae5] text-[14px] mt-1">
            Pure Milk... Healthy Life...
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-[#1f2937]">
          <div className="text-center">
            <p className="text-[14px] font-bold text-[#0b4f41]">
              Software Login
            </p>
            <p className="text-[12px] text-[#64748b] mt-0.5">
              Apna Firebase Email ID aur Password daal kar aage badhein.
            </p>
          </div>

          <div>
            <label className="block text-[12px] font-semibold text-[#0b4f41] mb-1">
              Firebase Email ID
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full pl-9 pr-3 py-2.5 text-[13.5px] rounded-lg border border-[#cbd5e1] focus:outline-none focus:border-[#0f5c4c] focus:ring-2 focus:ring-[#0f5c4c]/15"
                required
              />
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="block text-[12px] font-semibold text-[#0b4f41]">
                Password
              </label>
              <button
                type="button"
                disabled={busy || resetBusy}
                onClick={handleForgotPassword}
                className="text-[11.5px] font-semibold text-[#0f5c4c] hover:underline disabled:opacity-60 cursor-pointer"
              >
                {resetBusy ? 'Bhej rahe hain...' : 'Forgot Password?'}
              </button>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#64748b] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password dalein"
                className="w-full pl-9 pr-10 py-2.5 text-[13.5px] rounded-lg border border-[#cbd5e1] focus:outline-none focus:border-[#0f5c4c] focus:ring-2 focus:ring-[#0f5c4c]/15"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748b] hover:text-[#0b4f41] cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" />
                ) : (
                  <Eye className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {error && (
            <div className="px-3 py-2 rounded-lg bg-[#fef2f2] border border-[#fecaca] text-[#991b1b] text-[12px] font-medium">
              {error}
            </div>
          )}

          {infoMessage && (
            <div className="px-3 py-2 rounded-lg bg-[#ecfdf5] border border-[#6ee7b7] text-[#065f46] text-[12px] font-medium">
              {infoMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={busy || resetBusy}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#0f5c4c] hover:bg-[#0b4f41] text-white text-[14px] font-bold transition disabled:opacity-60 cursor-pointer"
          >
            {busy ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Login ho raha hai...</span>
              </>
            ) : (
              <>
                <LogIn className="w-4 h-4" />
                <span>Login</span>
              </>
            )}
          </button>

          <p className="text-[11.5px] text-center text-[#64748b] leading-relaxed">
            Login ke baad 2-PC Cloud Sync apne aap chalu ho jayega. Baad me
            band karne ke liye neeche footer ke <strong>Cloud Synced</strong>{' '}
            button se <strong>Logout</strong> karein.
          </p>
        </form>

        <div className="bg-[#f8fafc] border-t border-[#e2e8f0] px-6 py-2.5 text-center">
          <span className="text-[11px] font-medium text-[#64748b]">
            Secured with Firebase Login &amp; Real-Time Cloud Sync
          </span>
        </div>
      </div>
    </div>
  );
}
