import { ArrowLeft, Lock, ShieldAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import {
  loginPrivateWorkspace,
  requestPasswordRecoveryApi,
  setupPrivateOwner,
  type AuthLoginResponse,
  type AuthStatusResponse,
} from '../../services/api';
import { submitBetaAccessRequestApi as submitBetaAccessApi } from '../../services/betaApi';
import { ConfigDiagnosticsPanel } from './ConfigDiagnosticsPanel';

interface PrivateLoginGateProps {
  authStatus: AuthStatusResponse;
  onAuthenticated: (session: AuthLoginResponse) => void;
  onBackToLanding?: () => void;
}

export function PrivateLoginGate({
  authStatus,
  onAuthenticated,
  onBackToLanding,
}: PrivateLoginGateProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
  const [betaRequestOpen, setBetaRequestOpen] = useState(false);
  const [inviteCode, setInviteCode] = useState('');
  const [betaNote, setBetaNote] = useState('');
  const [betaNotice, setBetaNotice] = useState<string | null>(null);

  const isUnconfigured =
    authStatus.authMode !== 'supabase' || Boolean(authStatus.misconfiguredError);
  const isSetup = !isUnconfigured && authStatus.setupRequired;
  const [showFullDiagnostics, setShowFullDiagnostics] = useState(isUnconfigured);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (isUnconfigured) {
      return;
    }

    if (isSetup) {
      const normalizedEmail = email.trim();
      if (!normalizedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        setError('Enter a valid authorized investor email address.');
        return;
      }
      if (password.trim().length < 8) {
        setError('Password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const session = await setupPrivateOwner({
          email: normalizedEmail,
          password,
        });
        onAuthenticated(session);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to initialize owner account.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!email.trim()) {
      setError('Enter your authorized investor email address.');
      return;
    }

    if (!password.trim()) {
      setError('Enter your workspace password.');
      return;
    }

    setSubmitting(true);
    try {
      const session = await loginPrivateWorkspace({
        email: email.trim(),
        password,
      });
      onAuthenticated(session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0B0F14] px-4 py-10 text-slate-100">
      <div className="w-full max-w-md rounded-lg border border-slate-800/90 bg-[#111620] p-6 sm:p-7">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md border border-slate-800 bg-[#0B0F14] text-blue-400 shrink-0">
            {isUnconfigured ? (
              <ShieldAlert className="h-4 w-4 text-amber-400" aria-hidden="true" />
            ) : (
              <Lock className="h-4 w-4" aria-hidden="true" />
            )}
          </div>
          <div>
            <div className="font-display text-base font-bold tracking-tight text-slate-100">
              INVESTOR360
            </div>
            <div className="text-xs text-slate-400">
              Private Indian Equity Research · NSE / BSE
            </div>
          </div>
        </div>

        <div className="mt-6 border-t border-slate-800/80 pt-5">
          <h1 className="font-display text-lg font-semibold text-slate-100">
            {isUnconfigured
              ? 'Authentication Configuration Required'
              : isSetup
                ? 'Initialize Single-Owner Account'
                : 'Private Workspace Sign-In'}
          </h1>
          <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">
            {isUnconfigured
              ? 'Persistent private authentication requires Supabase Auth, SESSION_SECRET, and AUTHORIZED_INVESTOR_EMAIL before unlocking research and portfolio modules.'
              : isSetup
                ? 'One-time persistent Supabase Auth provisioning for the sole workspace owner. Registration permanently locks after creation.'
                : 'Sign in with your single authorized Supabase investor account. Public registration is permanently disabled.'}
          </p>

          {isUnconfigured ? (
            <div
              role="alert"
              className="mt-5 rounded-md border border-amber-500/40 bg-amber-950/25 p-3.5 text-xs text-amber-200 leading-relaxed space-y-3"
            >
              <div className="font-medium text-amber-300">
                {authStatus.misconfiguredError ||
                  'Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SESSION_SECRET, and AUTHORIZED_INVESTOR_EMAIL in runtime secrets.'}
              </div>

              {authStatus.configDiagnostics && authStatus.configDiagnostics.length > 0 ? (
                <div className="space-y-1.5 border-t border-amber-500/20 pt-2.5">
                  <div className="text-[11px] font-medium text-slate-300">
                    Server Environment Variable Status (values never exposed)
                  </div>
                  <div className="space-y-1">
                    {authStatus.configDiagnostics.map((item) => (
                      <div
                        key={item.name}
                        className="flex items-start justify-between gap-2 rounded border border-slate-800 bg-[#0B0F14]/80 px-2.5 py-1.5"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-[11px] text-slate-200 truncate">
                            {item.name}
                            {!item.required ? (
                              <span className="ml-1.5 text-[10px] text-slate-500">(optional)</span>
                            ) : null}
                          </div>
                          {!item.configured && item.note ? (
                            <div className="text-[10px] text-slate-400 mt-0.5">{item.note}</div>
                          ) : null}
                        </div>
                        <span
                          className={`font-mono text-[10px] shrink-0 ${
                            item.configured
                              ? 'text-emerald-300'
                              : item.required
                                ? 'text-rose-300'
                                : 'text-slate-400'
                          }`}
                        >
                          {item.configured ? 'SET' : 'MISSING'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}

              <div className="text-[11px] text-slate-400">
                Runtime secrets must be provided in your host environment or local <span className="font-mono text-slate-300">.env</span> file (<span className="font-mono text-slate-300">.env.example</span> is never loaded automatically). In-memory bypasses and fallback secrets remain disabled.
              </div>

              <div className="pt-1 border-t border-amber-500/20">
                <button
                  type="button"
                  onClick={() => setShowFullDiagnostics((prev) => !prev)}
                  className="text-[11px] font-medium text-blue-400 hover:text-blue-300"
                >
                  {showFullDiagnostics
                    ? 'Hide Full Configuration Diagnostics'
                    : 'View Full Configuration Diagnostics'}
                </button>
                {showFullDiagnostics ? (
                  <div className="mt-2.5">
                    <ConfigDiagnosticsPanel />
                  </div>
                ) : null}
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="login-email"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  Authorized Investor Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder={authStatus.authorizedEmailHint || 'investor@domain.com'}
                  className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-300 mb-1.5"
                >
                  {isSetup ? 'Owner Password (min 8 chars)' : 'Password'}
                </label>
                <input
                  id="login-password"
                  type="password"
                  autoComplete={isSetup ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>

              {isSetup ? (
                <div>
                  <label
                    htmlFor="login-confirm-password"
                    className="block text-xs font-medium text-slate-300 mb-1.5"
                  >
                    Confirm Password
                  </label>
                  <input
                    id="login-confirm-password"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              ) : null}

              {error ? (
                <div
                  role="alert"
                  className="rounded-md border border-red-900/60 bg-red-950/30 p-3 text-xs text-red-300"
                >
                  {error}
                </div>
              ) : null}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-md bg-blue-600 px-4 py-2.5 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-400"
              >
                {submitting
                  ? 'Verifying...'
                  : isSetup
                    ? 'Provision Owner & Unlock Workspace'
                    : 'Unlock Workspace'}
              </button>

              {!isSetup ? (
                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setRecoveryMode((prev) => !prev);
                      setRecoveryNotice(null);
                      setError(null);
                    }}
                    className="text-[11px] text-blue-400 hover:text-blue-300"
                  >
                    {recoveryMode ? 'Hide password recovery' : 'Forgot password? Recover via Supabase Auth'}
                  </button>
                </div>
              ) : null}
            </form>
          )}

          {recoveryMode && !isUnconfigured && !isSetup ? (
            <div className="mt-4 rounded-md border border-slate-800 bg-[#0B0F14] p-3.5 space-y-2.5">
              <div className="text-xs font-medium text-slate-200">Password Recovery</div>
              <p className="text-[11px] text-slate-400">
                Dispatches a verified recovery link through Supabase Auth when email delivery is configured.
              </p>
              <button
                type="button"
                disabled={submitting || !email.trim()}
                onClick={() => {
                  setSubmitting(true);
                  setRecoveryNotice(null);
                  setError(null);
                  void requestPasswordRecoveryApi(email.trim())
                    .then((res) => setRecoveryNotice(res.message))
                    .catch((err) => setError(err instanceof Error ? err.message : 'Recovery failed.'))
                    .finally(() => setSubmitting(false));
                }}
                className="w-full rounded-md border border-slate-700 bg-[#111620] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                Send Recovery Link to Email Above
              </button>
              {recoveryNotice ? (
                <div className="text-[11px] text-blue-300">{recoveryNotice}</div>
              ) : null}
            </div>
          ) : null}

          <div className="mt-4 pt-3 border-t border-slate-800/70">
            <button
              type="button"
              onClick={() => {
                setBetaRequestOpen((prev) => !prev);
                setBetaNotice(null);
                setError(null);
              }}
              className="w-full text-center text-[11px] font-medium text-blue-400 hover:text-blue-300"
            >
              {betaRequestOpen
                ? 'Hide invite-only beta access request'
                : 'Have an invite code? Request Private Beta Access'}
            </button>

            {betaRequestOpen ? (
              <div className="mt-3 rounded-md border border-slate-800 bg-[#0B0F14] p-3.5 space-y-2.5">
                <div className="text-xs font-medium text-slate-200">
                  Invite-Only Beta Request
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  Public registration is disabled. Requests require administrator approval before
                  an account can be provisioned.
                </p>
                <input
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="Invite code (e.g. INV360-XXXX-XXXX-XXXX)"
                  className="w-full rounded-md border border-slate-800 bg-[#111620] px-3 py-1.5 font-mono text-xs text-slate-100 placeholder:text-slate-500"
                />
                <input
                  type="text"
                  value={betaNote}
                  onChange={(e) => setBetaNote(e.target.value)}
                  placeholder="Brief investor background (optional)"
                  className="w-full rounded-md border border-slate-800 bg-[#111620] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500"
                />
                <button
                  type="button"
                  disabled={submitting || !email.trim()}
                  onClick={() => {
                    setSubmitting(true);
                    setError(null);
                    setBetaNotice(null);
                    void submitBetaAccessApi({
                      email: email.trim(),
                      inviteCode: inviteCode.trim() || undefined,
                      investorNote: betaNote.trim() || undefined,
                    })
                      .then(() => {
                        setBetaNotice(
                          'Request received and queued for Super Admin approval. No account is created automatically.',
                        );
                        setInviteCode('');
                        setBetaNote('');
                      })
                      .catch((err) =>
                        setError(
                          err instanceof Error ? err.message : 'Unable to submit beta request.',
                        ),
                      )
                      .finally(() => setSubmitting(false));
                  }}
                  className="w-full rounded-md border border-blue-500/40 bg-blue-950/30 px-3 py-2 text-xs font-medium text-blue-200 hover:bg-blue-900/40 disabled:opacity-50"
                >
                  Submit Request for Admin Approval
                </button>
                {betaNotice ? (
                  <div className="text-[11px] text-emerald-300">{betaNotice}</div>
                ) : null}
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-5 border-t border-slate-800/80 pt-3.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <span>Single-owner lock · Session held in memory only · No public registration</span>
          {onBackToLanding ? (
            <button
              type="button"
              onClick={onBackToLanding}
              className="inline-flex items-center gap-1 text-slate-400 hover:text-slate-200 whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              <span>Overview</span>
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
