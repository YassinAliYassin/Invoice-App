import React, { useEffect, useState } from 'react';
import { useBusiness } from '../context/BusinessContext';
import { isValidEmail } from '../utils/billing';
import { completeCloudSignIn, fetchAuthMe } from '../utils/account-sync';
import {
  clearAuthErrorFromUrl,
  shouldShowGoogleButton,
} from '../utils/google-sign-in';
import { passwordProblem } from '../utils/password';
import {
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  Loader2,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  FileSpreadsheet,
  Shield,
  Cloud,
} from 'lucide-react';

type AuthMode = 'login' | 'signup' | 'reset';

export interface AuthPageProps {
  /** Optional initial overrides used in tests; runtime fetches /api/auth/me and reads ?auth_error. */
  initialGoogleEnabled?: boolean;
  initialError?: string;
}

export const AuthPage: React.FC<AuthPageProps> = ({
  initialGoogleEnabled,
  initialError = '',
}) => {
  const { signUpWithEmail, loginWithEmail, resetPassword, authLoading } = useBusiness();

  const [mode, setMode] = useState<AuthMode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(initialError);
  const [success, setSuccess] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [codeValue, setCodeValue] = useState('');
  const [codeBusy, setCodeBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [googleProvider, setGoogleProvider] = useState<boolean | undefined>(initialGoogleEnabled);
  const [showCodeForm, setShowCodeForm] = useState(false);

  useEffect(() => {
    const authError = clearAuthErrorFromUrl(window.location, window.history);
    if (authError) setError(authError);

    let cancelled = false;
    void fetchAuthMe().then((me) => {
      if (cancelled) return;
      if (typeof me?.providers?.google === 'boolean') {
        setGoogleProvider(me.providers.google);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const showGoogle = shouldShowGoogleButton(googleProvider);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setError('');
    setSuccess('');
    setPassword('');
    setConfirmPassword('');
    setCodeSent(false);
    setCodeValue('');
  };

  const handleGoogleRedirect = () => {
    setError('');
    setSuccess('');
    setGoogleBusy(true);
    window.location.assign('/api/auth/google/start');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const trimmedEmail = email.trim();
    if (!isValidEmail(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    try {
      if (mode === 'reset') {
        if (!codeSent) {
          const msg = await resetPassword(trimmedEmail);
          setSuccess(msg);
          setCodeSent(true);
          return;
        }
        const problem = passwordProblem(password);
        if (problem) {
          setError(problem);
          return;
        }
        if (password !== confirmPassword) {
          setError('Passwords do not match.');
          return;
        }
        setCodeBusy(true);
        const response = await fetch('/api/auth/reset-password', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: trimmedEmail, code: codeValue.trim(), password }),
        });
        const body = (await response.json().catch(() => ({}))) as {
          error?: string;
          user?: { id: string; email: string; displayName: string };
        };
        if (!response.ok || !body.user) {
          setError(body.error || 'The password could not be reset.');
          return;
        }
        await completeCloudSignIn(body.user);
        window.location.reload();
        return;
      }

      const problem = passwordProblem(password);
      if (problem) {
        setError(problem);
        return;
      }

      if (mode === 'signup') {
        if (!displayName.trim()) {
          setError('Please enter your name or business name.');
          return;
        }
        if (password !== confirmPassword) {
          setError('Passwords do not match.');
          return;
        }
        await signUpWithEmail(trimmedEmail, password, displayName.trim());
      } else {
        await loginWithEmail(trimmedEmail, password);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Something went wrong.';
      setError(msg);
    } finally {
      setCodeBusy(false);
    }
  };

  const requestEmailCode = async () => {
    setError('');
    setSuccess('');
    if (!isValidEmail(email)) {
      setError('Enter a valid email address.');
      return;
    }
    setCodeBusy(true);
    try {
      const response = await fetch('/api/auth/request-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email: email.trim() }),
      });
      const body = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) {
        setError(body.error || 'Email sign-in is not available on this host yet.');
        return;
      }
      setCodeSent(true);
      setSuccess('Check your email for a 6 digit code. It expires in 10 minutes.');
    } catch {
      setError('Email sign-in is not available right now.');
    } finally {
      setCodeBusy(false);
    }
  };

  const verifyEmailCode = async () => {
    setError('');
    setSuccess('');
    setCodeBusy(true);
    try {
      const response = await fetch('/api/auth/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          email: email.trim(),
          code: codeValue.trim(),
          displayName: displayName.trim(),
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        error?: string;
        user?: { id: string; email: string; displayName: string };
      };
      if (!response.ok || !body.user) {
        setError(body.error || 'That code could not be checked.');
        return;
      }
      await completeCloudSignIn(body.user);
      window.location.reload();
    } catch {
      setError('Email sign-in is not available right now.');
    } finally {
      setCodeBusy(false);
    }
  };

  return (
    <div className="safe-page w-full flex bg-[#f4f7f8] text-[#172b3d] font-sans selection:bg-[#d8f3e9]">
      <div className="hidden lg:flex lg:w-[46%] relative flex-col justify-between p-12 overflow-hidden bg-[#10243a]">
        <div className="relative z-10">
          <div className="flex items-center gap-3 mb-16">
            <div className="w-11 h-11 bg-[#16a477] rounded-[11px] flex items-center justify-center font-black text-white text-lg">
              Z
            </div>
            <div>
              <span className="text-xl font-extrabold text-white tracking-tight block leading-none">
                ZimInvoice
              </span>
              <span className="text-[10px] text-[#9fb2c1] font-medium tracking-[1.4px]">
                BUSINESS MADE SIMPLE
              </span>
            </div>
          </div>

          <h1 className="text-4xl xl:text-5xl font-black text-white leading-[1.1] mb-5 tracking-[-0.04em]">
            Quotes to cash,
            <br />
            kept simple.
          </h1>
          <p className="text-[#c6d4de] text-base leading-relaxed max-w-md">
            Invoices, customers, expenses, and everyday numbers for a business in Zimbabwe.
          </p>
        </div>

        <div className="relative z-10 space-y-4">
          {[
            {
              icon: FileSpreadsheet,
              title: 'Full billing suite',
              desc: 'Invoices, quotations, statements & payments',
            },
            {
              icon: Shield,
              title: 'Account sign-in',
              desc: 'Email and password, with an email code if you need one',
            },
            {
              icon: Cloud,
              title: 'Saved business records',
              desc: 'Come back later and your books are still on the account',
            },
          ].map(({ icon: Icon, title, desc }) => (
            <div
              key={title}
              className="flex items-start gap-3 bg-[#1a354c] border border-[#2c4b62] rounded-xl p-4"
            >
              <div className="w-9 h-9 rounded-lg bg-[#203d55] flex items-center justify-center shrink-0">
                <Icon className="w-4 h-4 text-[#70dfba]" />
              </div>
              <div>
                <p className="text-sm font-bold text-white">{title}</p>
                <p className="text-xs text-[#adc0ce] mt-0.5">{desc}</p>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-5 sm:p-10 bg-[#f4f7f8]">
        <div className="w-full max-w-md animate-slide-up">
          <div className="lg:hidden flex items-center gap-2.5 mb-6">
            <div className="w-10 h-10 bg-[#16a477] rounded-[11px] flex items-center justify-center font-black text-white">
              Z
            </div>
            <div>
              <span className="text-xl font-extrabold text-[#10243a] tracking-tight block leading-none">
                ZimInvoice
              </span>
              <span className="text-[10px] text-[#5c6875] font-medium tracking-[1.2px]">
                BUSINESS MADE SIMPLE
              </span>
            </div>
          </div>

          <div className="card-modern p-6 sm:p-8 shadow-xl shadow-slate-900/5">
            <div className="mb-6">
              <h2 className="text-xl font-black text-[#10243a] tracking-tight">
                {mode === 'signup' ? 'Create your account' : mode === 'reset' ? 'Reset password' : 'Sign in to ZimInvoice'}
              </h2>
              <p className="text-sm text-[#5c6875] mt-1.5">
                Your invoices, customers, and books stay with this account when you come back.
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 bg-[#ffeded] border border-[#f8d0d0] text-[#b43c3c] text-xs rounded-lg p-3"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{error}</span>
              </div>
            )}

            {success && (
              <div
                role="status"
                className="mb-4 flex items-start gap-2.5 bg-[#e9f8f2] border border-[#c3ebd9] text-[#0e805d] text-xs rounded-lg p-3"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-relaxed">{success}</span>
              </div>
            )}

            {showGoogle && mode !== 'reset' && (
              <>
                <button
                  type="button"
                  onClick={handleGoogleRedirect}
                  disabled={googleBusy || codeBusy || authLoading}
                  className="w-full min-h-12 flex items-center justify-center gap-3 rounded-[10px] border border-[#d6e0e7] bg-white px-4 py-3 text-sm font-semibold text-[#10243a] shadow-[0_1px_2px_rgba(16,36,58,0.05)] transition-all hover:bg-[#f4f7f8] hover:border-[#b8c9d6] focus:outline-none focus:ring-4 focus:ring-[#16a477]/15 active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                >
                  {googleBusy ? (
                    <Loader2 className="w-5 h-5 animate-spin text-[#16a477]" />
                  ) : (
                    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                      <path
                        fill="#4285F4"
                        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                      />
                      <path
                        fill="#34A853"
                        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                      />
                      <path
                        fill="#FBBC05"
                        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                      />
                      <path
                        fill="#EA4335"
                        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                      />
                    </svg>
                  )}
                  <span>{googleBusy ? 'Redirecting to Google…' : 'Continue with Google'}</span>
                </button>

                <div className="relative my-5" aria-hidden="true">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-[#e7edf1]" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="bg-white px-3 text-[#5c6875] font-medium">or</span>
                  </div>
                </div>
              </>
            )}

            {mode !== 'reset' && (
              <div className="flex bg-[#eef3f6] rounded-lg p-1 mb-4">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className={`flex-1 min-h-11 py-2 text-xs font-bold rounded-md transition-all cursor-pointer ${
                    mode === 'login' ? 'bg-white text-[#10243a] shadow-sm' : 'text-[#5c6875] hover:text-[#172b3d]'
                  }`}
                >
                  Log in
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('signup')}
                  className={`flex-1 min-h-11 py-2 text-xs font-bold rounded-md transition-all cursor-pointer ${
                    mode === 'signup' ? 'bg-white text-[#10243a] shadow-sm' : 'text-[#5c6875] hover:text-[#172b3d]'
                  }`}
                >
                  Sign up
                </button>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === 'signup' && (
                <div>
                  <label className="block text-[11px] font-bold text-[#5c6875] uppercase tracking-wider mb-1.5">
                    Name / Business
                  </label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5c6875]" />
                    <input
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Acme Trading Co."
                      autoComplete="organization"
                      className="w-full min-h-11 pl-10 pr-3 py-2.5 text-sm border border-[#dce4ea] rounded-[9px] bg-[#f4f7f8] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#16a477]/15 focus:border-[#16a477] transition-all"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-[#5c6875] uppercase tracking-wider mb-1.5">
                  Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5c6875]" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    autoComplete="email"
                    required
                    className="w-full min-h-11 pl-10 pr-3 py-2.5 text-sm border border-[#dce4ea] rounded-[9px] bg-[#f4f7f8] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#16a477]/15 focus:border-[#16a477] transition-all"
                  />
                </div>
              </div>

              {mode === 'reset' && codeSent && (
                <div>
                  <label className="block text-[11px] font-bold text-[#5c6875] uppercase tracking-wider mb-1.5">
                    6-digit code
                  </label>
                  <input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={codeValue}
                    onChange={(event) => setCodeValue(event.target.value)}
                    placeholder="123456"
                    className="w-full min-h-11 rounded-[9px] border border-[#dce4ea] bg-[#f4f7f8] px-3 py-2.5 text-sm font-mono tracking-widest text-[#172b3d] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#16a477]/15 focus:border-[#16a477]"
                  />
                </div>
              )}

              {(mode !== 'reset' || codeSent) && (
                <div>
                  <label className="block text-[11px] font-bold text-[#5c6875] uppercase tracking-wider mb-1.5">
                    {mode === 'reset' ? 'New password' : 'Password'}
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5c6875]" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={mode === 'login' ? 'Your password' : '8+ characters, letter and number'}
                      autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      required
                      minLength={8}
                      className="w-full min-h-11 pl-10 pr-11 py-2.5 text-sm border border-[#dce4ea] rounded-[9px] bg-[#f4f7f8] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#16a477]/15 focus:border-[#16a477] transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      className="absolute right-1 top-1/2 -translate-y-1/2 min-h-11 min-w-11 grid place-items-center text-[#5c6875] hover:text-[#172b3d] cursor-pointer"
                      tabIndex={-1}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              )}

              {(mode === 'signup' || (mode === 'reset' && codeSent)) && (
                <div>
                  <label className="block text-[11px] font-bold text-[#5c6875] uppercase tracking-wider mb-1.5">
                    Confirm password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5c6875]" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      autoComplete="new-password"
                      required
                      minLength={8}
                      className="w-full min-h-11 pl-10 pr-3 py-2.5 text-sm border border-[#dce4ea] rounded-[9px] bg-[#f4f7f8] focus:bg-white focus:outline-none focus:ring-4 focus:ring-[#16a477]/15 focus:border-[#16a477] transition-all"
                    />
                  </div>
                </div>
              )}

              {mode === 'login' && (
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => switchMode('reset')}
                    className="text-xs font-semibold text-[#0e805d] hover:text-[#087653] cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              <button
                type="submit"
                disabled={authLoading || codeBusy}
                className="btn-primary w-full min-h-11 !py-3 !text-sm !bg-[#0e805d] hover:!bg-[#087653]"
              >
                {authLoading || codeBusy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Please wait…
                  </>
                ) : (
                  <>
                    {mode === 'login' && 'Log in'}
                    {mode === 'signup' && 'Create account'}
                    {mode === 'reset' && (codeSent ? 'Save new password' : 'Email me a reset code')}
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </form>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => switchMode('login')}
                className="w-full mt-3 text-xs font-semibold text-[#5c6875] hover:text-[#10243a] cursor-pointer"
              >
                ← Back to log in
              </button>
            )}

            {mode !== 'reset' && (
              <div className="mt-6 border-t border-[#e7edf1] pt-4">
                <button
                  type="button"
                  onClick={() => setShowCodeForm((open) => !open)}
                  className="w-full min-h-11 text-xs font-semibold text-[#5c6875] hover:text-[#10243a] cursor-pointer"
                >
                  {showCodeForm ? 'Hide email code sign-in' : 'Sign in with an email code instead'}
                </button>
                {showCodeForm && (
                  <div className="mt-3 space-y-3">
                    <p className="text-xs text-[#5c6875] leading-relaxed">
                      We email a 6-digit code. Use this if you have not set a password yet.
                    </p>
                    {mode === 'signup' && (
                      <input
                        type="text"
                        value={displayName}
                        onChange={(event) => setDisplayName(event.target.value)}
                        placeholder="Name or business, first time"
                        className="w-full min-h-11 px-3 py-2.5 text-sm border border-[#dce4ea] rounded-[9px] bg-[#f4f7f8]"
                      />
                    )}
                    {codeSent && (
                      <input
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        value={codeValue}
                        onChange={(event) => setCodeValue(event.target.value)}
                        placeholder="123456"
                        className="w-full min-h-11 rounded-[9px] border border-[#dce4ea] bg-[#f4f7f8] px-3 py-2.5 text-sm font-mono tracking-widest"
                      />
                    )}
                    <button
                      type="button"
                      disabled={codeBusy || googleBusy}
                      onClick={() => void (codeSent ? verifyEmailCode() : requestEmailCode())}
                      className="btn-secondary w-full min-h-11 !py-3 !text-sm"
                    >
                      {codeBusy ? 'Please wait…' : codeSent ? 'Sign in with code' : 'Email me a code'}
                    </button>
                  </div>
                )}
              </div>
            )}

            <p className="mt-4 text-[11px] text-center text-[#5c6875] leading-relaxed">
              Sign in on this account to save invoices, customers, and other business records. They stay
              available when you come back, including on another device.
            </p>
            <p className="mt-3 text-[11px] text-center text-[#5c6875] leading-relaxed">
              <a href="/services" className="font-semibold text-[#0e805d] hover:text-[#087653]">
                Browse Services
              </a>
              <span aria-hidden="true"> · </span>
              <a href="/terms" className="font-semibold text-[#0e805d] hover:text-[#087653]">
                Terms
              </a>
              <span aria-hidden="true"> · </span>
              <a href="/privacy" className="font-semibold text-[#0e805d] hover:text-[#087653]">
                Privacy
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
