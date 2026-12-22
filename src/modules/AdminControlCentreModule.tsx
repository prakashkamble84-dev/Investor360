import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileCheck2,
  Lock,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { BetaManagementPanel } from '../components/beta/BetaManagementPanel';
import { SectionHeader } from '../components/ui/SectionHeader';
import { SegmentedControl, type SegmentedOption } from '../components/ui/SegmentedControl';
import { Surface } from '../components/ui/Surface';
import {
  createResearchPublicationApi,
  enrollAdminMfaApi,
  exportPersonalDataApi,
  fetchAdminControlCentreApi,
  fileInvestorGrievanceApi,
  recordUserConsentApi,
  requestAccountDeletionApi,
  revokeUserSessionApi,
  transitionResearchPublicationApi,
  updateInvestorGrievanceApi,
  updatePlatformGovernanceApi,
  updatePlatformUserRoleApi,
  verifyAdminMfaApi,
} from '../services/api';
import type {
  AdminControlCentreDashboardResponse,
  GrievanceStatus,
  InvestorGrievanceRecord,
  PlatformRole,
  ResearchClassification,
  ResearchWorkflowStatus,
  UserConsentRecord,
} from '../types/platformRbac';

type AdminTab = 'beta' | 'users' | 'workflow' | 'compliance' | 'governance' | 'privacy' | 'audit';

const TAB_OPTIONS: ReadonlyArray<SegmentedOption<AdminTab>> = [
  { value: 'beta', label: 'Beta Management' },
  { value: 'users', label: 'Users, Roles & MFA' },
  { value: 'workflow', label: 'Research Workflow' },
  { value: 'compliance', label: 'Compliance & Grievances' },
  { value: 'governance', label: 'Governance & Emergency' },
  { value: 'privacy', label: 'Privacy & Consent' },
  { value: 'audit', label: 'Audit & Health' },
];

const ROLE_OPTIONS: ReadonlyArray<PlatformRole> = [
  'SUPER_ADMIN',
  'RESEARCH_ANALYST',
  'COMPLIANCE_REVIEWER',
  'INVESTOR',
];

const STATUS_COLOR: Record<ResearchWorkflowStatus, string> = {
  DRAFT: 'text-slate-300',
  RESEARCH_REVIEW: 'text-sky-300',
  COMPLIANCE_REVIEW: 'text-amber-300',
  APPROVED: 'text-blue-300',
  PUBLISHED: 'text-emerald-300',
  UPDATED: 'text-indigo-300',
  WITHDRAWN: 'text-rose-400',
};

function formatUtc(iso: string | null): string {
  if (!iso) return '—';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  return new Date(ts).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
}

export function AdminControlCentreModule() {
  const [activeTab, setActiveTab] = useState<AdminTab>('users');
  const [dashboard, setDashboard] = useState<AdminControlCentreDashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // MFA enrollment state
  const [mfaEnrollment, setMfaEnrollment] = useState<{
    secretBase32: string;
    otpAuthUri: string;
  } | null>(null);
  const [mfaCode, setMfaCode] = useState('');

  // Research publication draft state
  const [pubSymbol, setPubSymbol] = useState('');
  const [pubCompany, setPubCompany] = useState('');
  const [pubTitle, setPubTitle] = useState('');
  const [pubSummary, setPubSummary] = useState('');
  const [pubClass, setPubClass] = useState<ResearchClassification>('GENERAL_RESEARCH');
  const [pubMethodology, setPubMethodology] = useState(
    'Ind AS fundamental financial ratios, cash flow conversion, and DCF margin-of-safety analysis.',
  );
  const [pubConflict, setPubConflict] = useState(
    'No financial interest or material holding declared by analyst as of draft date.',
  );
  const [pubRisk, setPubRisk] = useState(
    'Equity investments carry market, liquidity, governance, and macro-economic risks.',
  );
  const [withdrawReasonById, setWithdrawReasonById] = useState<Record<string, string>>({});

  // Grievance state
  const [grvSubject, setGrvSubject] = useState('');
  const [grvDescription, setGrvDescription] = useState('');
  const [grvCategory, setGrvCategory] =
    useState<InvestorGrievanceRecord['category']>('DISCLOSURE');

  // Governance state
  const [retentionDays, setRetentionDays] = useState('2555');
  const [sebiRaInput, setSebiRaInput] = useState('');
  const [sebiIaInput, setSebiIaInput] = useState('');
  const [legalRefInput, setLegalRefInput] = useState('');

  // Privacy state
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [consentType, setConsentType] =
    useState<UserConsentRecord['consentType']>('GENERAL_RESEARCH_DISCLAIMER');

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchAdminControlCentreApi();
      setDashboard(data);
      setRetentionDays(String(data.governance.retentionPolicyDays));
      setSebiRaInput(data.governance.sebiRaRegistrationNumber ?? '');
      setSebiIaInput(data.governance.sebiIaRegistrationNumber ?? '');
      setLegalRefInput(data.governance.legalApprovalReference ?? '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load Admin Control Centre.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleEnrollMfa = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await enrollAdminMfaApi();
      setMfaEnrollment({ secretBase32: res.secretBase32, otpAuthUri: res.otpAuthUri });
      setNotice('MFA secret generated. Add it to your authenticator app and verify the 6-digit code below.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MFA enrollment failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyMfa = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await verifyAdminMfaApi(mfaCode);
      setMfaEnrollment(null);
      setMfaCode('');
      setNotice('Admin TOTP MFA verified and activated.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid TOTP verification code.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDraft = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await createResearchPublicationApi({
        symbol: pubSymbol,
        companyName: pubCompany || pubSymbol,
        title: pubTitle,
        summary: pubSummary,
        classification: pubClass,
        methodologyDisclosure: pubMethodology,
        conflictOfInterestDisclosure: pubConflict,
        riskDisclosure: pubRisk,
      });
      setPubSymbol('');
      setPubCompany('');
      setPubTitle('');
      setPubSummary('');
      setNotice('Research publication draft created and recorded in immutable audit log.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create draft.');
    } finally {
      setBusy(false);
    }
  };

  const handleTransition = async (
    pubId: string,
    toStatus: ResearchWorkflowStatus,
    withdrawnReason?: string,
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await transitionResearchPublicationApi(pubId, {
        toStatus,
        note: `Workflow action: ${toStatus}`,
        withdrawnReason: withdrawnReason ?? null,
      });
      setNotice(`Publication transitioned to ${toStatus}.`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Transition rejected.');
    } finally {
      setBusy(false);
    }
  };

  const handleFileGrievance = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fileInvestorGrievanceApi({
        subject: grvSubject,
        description: grvDescription,
        category: grvCategory,
      });
      setGrvSubject('');
      setGrvDescription('');
      setNotice('Investor grievance filed with 7-day SLA tracking.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to file grievance.');
    } finally {
      setBusy(false);
    }
  };

  const handleExportData = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const payload = await exportPersonalDataApi();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `investor360-personal-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setNotice('Personal data export downloaded securely (scoped to your user ID only).');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to export data.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteRequest = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await requestAccountDeletionApi(deleteConfirm);
      setDeleteConfirm('');
      setNotice('Account deletion request recorded for retention compliance review.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deletion request rejected.');
    } finally {
      setBusy(false);
    }
  };

  const handleGovernancePatch = async (
    patch: Parameters<typeof updatePlatformGovernanceApi>[0],
    successMsg: string,
  ) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await updatePlatformGovernanceApi(patch);
      setNotice(successMsg);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Governance update blocked.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <Surface className="p-4 sm:p-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs font-mono text-slate-400">
              <span>01E</span>
              <span>·</span>
              <span>Multi-User RBAC &amp; Compliance</span>
              <span>·</span>
              <span className="text-blue-300">{dashboard?.currentUser.role ?? 'LOADING'}</span>
            </div>
            <h1 className="mt-1 font-display text-lg font-semibold text-slate-100">
              Admin Control Centre
            </h1>
            <p className="mt-1 text-xs text-slate-400 max-w-3xl">
              Role-based access control, administrator MFA, 7-stage research publication workflow, Indian securities compliance
              disclosures, investor grievance management, privacy/consent controls, emergency lockdown, and tamper-evident audit logs.
            </p>
          </div>
          <button
            type="button"
            disabled={busy || loading}
            onClick={() => void loadDashboard()}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50 shrink-0"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
        <div className="mt-4">
          <SegmentedControl
            options={TAB_OPTIONS}
            value={activeTab}
            onChange={setActiveTab}
            ariaLabel="Admin Control Centre sections"
          />
        </div>
      </Surface>

      {error ? (
        <div className="flex items-start gap-2 rounded-md border border-rose-500/40 bg-rose-950/30 px-4 py-3 text-xs text-rose-200">
          <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      {notice ? (
        <div className="flex items-start gap-2 rounded-md border border-blue-500/40 bg-blue-950/30 px-4 py-3 text-xs text-blue-100">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-blue-400" aria-hidden="true" />
          <span>{notice}</span>
        </div>
      ) : null}

      {dashboard ? (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Surface className="p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Public Registration</div>
              <div className={`mt-1 font-mono text-base font-semibold ${dashboard.governance.publicRegistrationEnabled ? 'text-emerald-300' : 'text-amber-300'}`}>
                {dashboard.governance.publicRegistrationEnabled ? 'ENABLED' : 'DISABLED'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">Locked until launch approval</div>
            </Surface>

            <Surface className="p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Regulatory Status</div>
              <div className="mt-1 font-mono text-xs font-semibold text-amber-300">
                {dashboard.governance.sebiComplianceStatus.replace(/_/g, ' ')}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">Personalised advice: DISABLED</div>
            </Surface>

            <Surface className="p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Admin MFA</div>
              <div className={`mt-1 font-mono text-base font-semibold ${dashboard.currentUser.mfaEnabled ? 'text-emerald-300' : 'text-amber-300'}`}>
                {dashboard.currentUser.mfaEnabled ? 'VERIFIED' : 'SETUP REQUIRED'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500">TOTP RFC 6238 enforced for admins</div>
            </Surface>

            <Surface className="p-4">
              <div className="text-[11px] uppercase tracking-wider text-slate-400">Audit Chain Integrity</div>
              <div className={`mt-1 font-mono text-base font-semibold ${dashboard.auditChainValid ? 'text-emerald-300' : 'text-rose-400'}`}>
                {dashboard.auditChainValid ? 'INTACT' : 'BROKEN'}
              </div>
              <div className="mt-1 text-[11px] text-slate-500 font-mono tabular-nums">
                {dashboard.platformHealthSummary.activeSecurityAlerts} denied events
              </div>
            </Surface>
          </div>

          <div className="rounded-md border border-slate-800 bg-[#0D121B] px-4 py-2.5 text-[11px] text-slate-400">
            {dashboard.platformHealthSummary.migrationNote}
          </div>

          {activeTab === 'beta' ? (
            <BetaManagementPanel />
          ) : activeTab === 'users' ? (
            <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
              <div className="space-y-5 xl:col-span-7">
                <Surface className="p-4 sm:p-5 space-y-3">
                  <SectionHeader
                    title={`Platform Users & Role Matrix (${dashboard.users.length})`}
                    description="Existing workspace owner is preserved and safely migrated as SUPER_ADMIN."
                  />
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                          <th className="py-2 pr-3 font-medium">User</th>
                          <th className="py-2 pr-3 font-medium">Role</th>
                          <th className="py-2 pr-3 font-medium">MFA</th>
                          <th className="py-2 font-medium">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {dashboard.users.map((u) => (
                          <tr key={u.id}>
                            <td className="py-2.5 pr-3">
                              <div className="font-medium text-slate-100">{u.email}</div>
                              <div className="text-[10px] font-mono text-slate-500">
                                {u.migratedFromOwnerLock ? 'Migrated from owner lock' : u.displayName}
                              </div>
                            </td>
                            <td className="py-2.5 pr-3">
                              {dashboard.currentUser.role === 'SUPER_ADMIN' ? (
                                <select
                                  value={u.role}
                                  disabled={busy}
                                  onChange={(e) => {
                                    const nextRole = e.target.value as PlatformRole;
                                    setBusy(true);
                                    void updatePlatformUserRoleApi(u.id, nextRole)
                                      .then(() => {
                                        setNotice(`Updated role to ${nextRole}.`);
                                        return loadDashboard();
                                      })
                                      .catch((err) =>
                                        setError(err instanceof Error ? err.message : 'Role update denied.'),
                                      )
                                      .finally(() => setBusy(false));
                                  }}
                                  className="rounded border border-slate-700 bg-[#0B0F14] px-2 py-1 font-mono text-[11px] text-slate-200"
                                >
                                  {ROLE_OPTIONS.map((r) => (
                                    <option key={r} value={r}>
                                      {r}
                                    </option>
                                  ))}
                                </select>
                              ) : (
                                <span className="font-mono text-[11px] text-slate-300">{u.role}</span>
                              )}
                            </td>
                            <td className={`py-2.5 pr-3 font-mono text-[11px] ${u.mfaEnabled ? 'text-emerald-300' : 'text-amber-300'}`}>
                              {u.mfaEnabled ? 'ENABLED' : 'OFF'}
                            </td>
                            <td className="py-2.5 font-mono text-[11px] text-slate-300">
                              {u.accountStatus}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </Surface>

                <Surface className="p-4 sm:p-5 space-y-3">
                  <SectionHeader
                    title={`Active Sessions (${dashboard.sessions.length})`}
                    description="Monitor and revoke your active sessions. Cross-user session revocation is strictly blocked."
                  />
                  <div className="divide-y divide-slate-800/70">
                    {dashboard.sessions.map((s) => (
                      <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                        <div>
                          <div className="text-slate-200 font-medium">{s.deviceLabel}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            IP {s.ipMasked} · Expires {formatUtc(s.expiresAt)}
                          </div>
                        </div>
                        {s.revokedAt ? (
                          <span className="font-mono text-[11px] text-slate-500">REVOKED</span>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setBusy(true);
                              void revokeUserSessionApi(s.id)
                                .then(() => {
                                  setNotice('Session revoked.');
                                  return loadDashboard();
                                })
                                .catch((err) => setError(err instanceof Error ? err.message : 'Revoke failed.'))
                                .finally(() => setBusy(false));
                            }}
                            className="rounded border border-rose-500/40 bg-rose-950/30 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-900/40"
                          >
                            Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </Surface>
              </div>

              <div className="xl:col-span-5">
                <Surface className="p-4 sm:p-5 space-y-4">
                  <SectionHeader
                    title="Administrator MFA (TOTP)"
                    description="Protect SUPER_ADMIN and COMPLIANCE_REVIEWER accounts with RFC 6238 6-digit authenticator verification."
                  />
                  <div className="flex items-center gap-2 text-xs">
                    <Shield className={`h-4 w-4 ${dashboard.currentUser.mfaEnabled ? 'text-emerald-300' : 'text-amber-300'}`} aria-hidden="true" />
                    <span className="text-slate-200">
                      Current status:{' '}
                      <span className="font-mono font-semibold">
                        {dashboard.currentUser.mfaEnabled ? 'ACTIVE' : 'NOT ENABLED'}
                      </span>
                    </span>
                  </div>

                  {!mfaEnrollment ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleEnrollMfa()}
                      className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                    >
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      {dashboard.currentUser.mfaEnabled ? 'Rotate MFA Secret' : 'Start MFA Enrollment'}
                    </button>
                  ) : (
                    <div className="space-y-3 rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                      <div className="text-[11px] text-slate-400">
                        Add this Base32 key to your authenticator app (shown once during setup):
                      </div>
                      <div className="font-mono text-xs text-blue-300 break-all">
                        {mfaEnrollment.secretBase32}
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={mfaCode}
                          onChange={(e) => setMfaCode(e.target.value)}
                          placeholder="6-digit code"
                          maxLength={6}
                          className="w-36 rounded-md border border-slate-700 bg-[#111620] px-3 py-1.5 font-mono text-xs text-slate-100"
                        />
                        <button
                          type="button"
                          disabled={busy || mfaCode.trim().length !== 6}
                          onClick={() => void handleVerifyMfa()}
                          className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50"
                        >
                          Verify &amp; Activate
                        </button>
                      </div>
                    </div>
                  )}
                </Surface>
              </div>
            </div>
          ) : null}

          {activeTab === 'workflow' ? (
            <div className="space-y-5">
              <Surface className="p-4 sm:p-5 space-y-4">
                <SectionHeader
                  title="Create Research Publication Draft"
                  description="Workflow: Draft -> Research Review -> Compliance Review -> Approved -> Published -> Updated or Withdrawn."
                />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <input
                    type="text"
                    value={pubSymbol}
                    onChange={(e) => setPubSymbol(e.target.value.toUpperCase())}
                    placeholder="Symbol (e.g., TCS)"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 font-mono text-xs text-slate-100"
                  />
                  <input
                    type="text"
                    value={pubCompany}
                    onChange={(e) => setPubCompany(e.target.value)}
                    placeholder="Company name"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  />
                  <select
                    value={pubClass}
                    onChange={(e) => setPubClass(e.target.value as ResearchClassification)}
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="GENERAL_RESEARCH">General Research (Allowed)</option>
                    <option value="PERSONALISED_ADVICE">Personalised Advice (Blocked Pending Approval)</option>
                  </select>
                </div>
                <input
                  type="text"
                  value={pubTitle}
                  onChange={(e) => setPubTitle(e.target.value)}
                  placeholder="Publication title"
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                />
                <textarea
                  rows={2}
                  value={pubSummary}
                  onChange={(e) => setPubSummary(e.target.value)}
                  placeholder="Research thesis summary grounded in verified filings"
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <input
                    type="text"
                    value={pubMethodology}
                    onChange={(e) => setPubMethodology(e.target.value)}
                    placeholder="Methodology disclosure"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-[11px] text-slate-200"
                  />
                  <input
                    type="text"
                    value={pubConflict}
                    onChange={(e) => setPubConflict(e.target.value)}
                    placeholder="Conflict-of-interest disclosure"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-[11px] text-slate-200"
                  />
                  <input
                    type="text"
                    value={pubRisk}
                    onChange={(e) => setPubRisk(e.target.value)}
                    placeholder="Risk disclosure"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-[11px] text-slate-200"
                  />
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busy || !pubSymbol.trim() || pubTitle.trim().length < 5}
                    onClick={() => void handleCreateDraft()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Create Draft
                  </button>
                </div>
              </Surface>

              <Surface className="p-4 sm:p-5 space-y-3">
                <SectionHeader
                  title={`Publication Pipeline (${dashboard.publications.length})`}
                  description="Mandatory disclosures and separation-of-duties are enforced on every transition."
                />
                {dashboard.publications.length === 0 ? (
                  <div className="rounded-md border border-slate-800 bg-[#0B0F14] px-4 py-6 text-center text-xs text-slate-400">
                    No research publications in the pipeline yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {dashboard.publications.map((pub) => (
                      <div key={pub.id} className="rounded-md border border-slate-800 bg-[#0B0F14] p-3.5 space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-semibold text-blue-300">{pub.symbol}</span>
                              <span className="text-sm font-medium text-slate-100">{pub.title}</span>
                              <span className={`font-mono text-[11px] ${STATUS_COLOR[pub.status]}`}>{pub.status}</span>
                              <span className="font-mono text-[10px] text-slate-400">{pub.classification}</span>
                            </div>
                            <p className="mt-1 text-xs text-slate-400">{pub.summary}</p>
                            <p className="mt-1 text-[10px] font-mono text-slate-500">{pub.registrationDisclosure}</p>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {pub.status === 'DRAFT' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTransition(pub.id, 'RESEARCH_REVIEW')}
                              className="rounded border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] text-sky-200 hover:bg-sky-500/25"
                            >
                              Submit for Research Review
                            </button>
                          ) : null}
                          {pub.status === 'RESEARCH_REVIEW' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTransition(pub.id, 'COMPLIANCE_REVIEW')}
                              className="rounded border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-500/25"
                            >
                              Send to Compliance Review
                            </button>
                          ) : null}
                          {pub.status === 'COMPLIANCE_REVIEW' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTransition(pub.id, 'APPROVED')}
                              className="rounded border border-blue-500/40 bg-blue-500/15 px-2.5 py-1 text-[11px] text-blue-200 hover:bg-blue-500/25"
                            >
                              Approve (Compliance)
                            </button>
                          ) : null}
                          {pub.status === 'APPROVED' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTransition(pub.id, 'PUBLISHED')}
                              className="rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] text-emerald-200 hover:bg-emerald-500/25"
                            >
                              Publish Research
                            </button>
                          ) : null}
                          {pub.status === 'PUBLISHED' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleTransition(pub.id, 'UPDATED')}
                              className="rounded border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] text-indigo-200 hover:bg-indigo-500/25"
                            >
                              Mark Updated (Re-review)
                            </button>
                          ) : null}
                          {pub.status === 'PUBLISHED' || pub.status === 'APPROVED' || pub.status === 'UPDATED' ? (
                            <div className="flex items-center gap-1.5">
                              <input
                                type="text"
                                placeholder="Withdrawal reason"
                                value={withdrawReasonById[pub.id] ?? ''}
                                onChange={(e) =>
                                  setWithdrawReasonById((prev) => ({ ...prev, [pub.id]: e.target.value }))
                                }
                                className="rounded border border-slate-700 bg-[#111620] px-2 py-1 text-[11px] text-slate-200"
                              />
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() =>
                                  void handleTransition(pub.id, 'WITHDRAWN', withdrawReasonById[pub.id])
                                }
                                className="rounded border border-rose-500/40 bg-rose-950/30 px-2.5 py-1 text-[11px] text-rose-200 hover:bg-rose-900/40"
                              >
                                Withdraw
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </Surface>
            </div>
          ) : null}

          {activeTab === 'compliance' ? (
            <div className="space-y-5">
              <Surface className="p-4 sm:p-5 space-y-3">
                <SectionHeader
                  title="Regulatory Disclosures & Frameworks"
                  description="Clear separation of General Equity Research vs Personalised Investment Advice. No automatic SEBI compliance claim is made."
                />
                <div className="space-y-2.5">
                  {dashboard.disclosures.map((d) => (
                    <div key={d.id} className="rounded-md border border-slate-800 bg-[#0B0F14] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-semibold text-slate-100">{d.title}</div>
                        <span className="font-mono text-[10px] text-slate-400">
                          {d.disclosureType} · v{d.version}
                        </span>
                      </div>
                      <p className="mt-1.5 text-xs text-slate-400 leading-relaxed">{d.content}</p>
                    </div>
                  ))}
                </div>
              </Surface>

              <Surface className="p-4 sm:p-5 space-y-4">
                <SectionHeader
                  title="Investor Grievance Management"
                  description="7-day target resolution SLA with owner-scoped visibility and Compliance triage."
                />
                <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
                  <input
                    type="text"
                    value={grvSubject}
                    onChange={(e) => setGrvSubject(e.target.value)}
                    placeholder="Grievance subject"
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  />
                  <select
                    value={grvCategory}
                    onChange={(e) =>
                      setGrvCategory(e.target.value as InvestorGrievanceRecord['category'])
                    }
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="DISCLOSURE">Disclosure</option>
                    <option value="RESEARCH_ACCURACY">Research Accuracy</option>
                    <option value="PRIVACY">Privacy / Data</option>
                    <option value="NOTIFICATION_CONSENT">Notification Consent</option>
                    <option value="ACCESS">Access / RBAC</option>
                    <option value="OTHER">Other</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy || grvSubject.trim().length < 4 || grvDescription.trim().length < 10}
                    onClick={() => void handleFileGrievance()}
                    className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    Submit Grievance
                  </button>
                </div>
                <textarea
                  rows={2}
                  value={grvDescription}
                  onChange={(e) => setGrvDescription(e.target.value)}
                  placeholder="Describe the issue in detail (min 10 characters)"
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                />

                {dashboard.grievances.length === 0 ? (
                  <div className="rounded-md border border-slate-800 bg-[#0B0F14] px-4 py-5 text-center text-xs text-slate-400">
                    No investor grievances recorded.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-800/70">
                    {dashboard.grievances.map((g) => (
                      <div key={g.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                        <div>
                          <div className="text-slate-100 font-medium">{g.subject}</div>
                          <div className="text-[11px] text-slate-400">{g.description}</div>
                          <div className="text-[10px] font-mono text-slate-500 mt-0.5">
                            {g.category} · SLA due {formatUtc(g.slaDueAt)}
                          </div>
                        </div>
                        {dashboard.currentUser.role === 'SUPER_ADMIN' ||
                        dashboard.currentUser.role === 'COMPLIANCE_REVIEWER' ? (
                          <select
                            value={g.status}
                            disabled={busy}
                            onChange={(e) => {
                              const status = e.target.value as GrievanceStatus;
                              setBusy(true);
                              void updateInvestorGrievanceApi(g.id, { status })
                                .then(() => loadDashboard())
                                .catch((err) =>
                                  setError(err instanceof Error ? err.message : 'Unable to update grievance.'),
                                )
                                .finally(() => setBusy(false));
                            }}
                            className="rounded border border-slate-700 bg-[#0B0F14] px-2 py-1 font-mono text-[11px] text-slate-200"
                          >
                            <option value="OPEN">OPEN</option>
                            <option value="UNDER_REVIEW">UNDER_REVIEW</option>
                            <option value="ESCALATED">ESCALATED</option>
                            <option value="RESOLVED">RESOLVED</option>
                            <option value="CLOSED">CLOSED</option>
                          </select>
                        ) : (
                          <span className="font-mono text-[11px] text-blue-300">{g.status}</span>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </Surface>
            </div>
          ) : null}

          {activeTab === 'governance' ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Surface className="p-4 sm:p-5 space-y-4">
                <SectionHeader
                  title="Administrative Emergency Controls"
                  description="Immediately halt publishing or place the platform in administrative lockdown."
                />
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-3 rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                    <div>
                      <div className="text-sm font-medium text-slate-100">Emergency Lockdown</div>
                      <div className="text-[11px] text-slate-400">Halts new research publication immediately.</div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleGovernancePatch(
                          { emergencyLockdown: !dashboard.governance.emergencyLockdown },
                          `Emergency lockdown ${!dashboard.governance.emergencyLockdown ? 'ACTIVATED' : 'CLEARED'}.`,
                        )
                      }
                      className={`inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium ${
                        dashboard.governance.emergencyLockdown
                          ? 'border-rose-500/50 bg-rose-950/40 text-rose-200'
                          : 'border-slate-700 bg-slate-800 text-slate-200'
                      }`}
                    >
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      {dashboard.governance.emergencyLockdown ? 'Disable Lockdown' : 'Trigger Lockdown'}
                    </button>
                  </div>

                  <div className="flex items-center justify-between gap-3 rounded-md border border-slate-800 bg-[#0B0F14] p-3">
                    <div>
                      <div className="text-sm font-medium text-slate-100">Publication Freeze</div>
                      <div className="text-[11px] text-slate-400">Suspends moving approved ideas to PUBLISHED.</div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void handleGovernancePatch(
                          { publicationFreeze: !dashboard.governance.publicationFreeze },
                          `Publication freeze ${!dashboard.governance.publicationFreeze ? 'ENABLED' : 'LIFTED'}.`,
                        )
                      }
                      className="rounded-md border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-medium text-amber-200"
                    >
                      {dashboard.governance.publicationFreeze ? 'Lift Freeze' : 'Freeze Publishing'}
                    </button>
                  </div>
                </div>
              </Surface>

              <Surface className="p-4 sm:p-5 space-y-4">
                <SectionHeader
                  title="Registration & Retention Configuration"
                  description="Public registration, paid services, and personalised advice remain disabled until documented legal approval."
                />
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">Retention Policy (days)</span>
                    <input
                      type="number"
                      min={30}
                      max={3650}
                      value={retentionDays}
                      onChange={(e) => setRetentionDays(e.target.value)}
                      className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 font-mono text-xs text-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">Legal Approval Reference</span>
                    <input
                      type="text"
                      value={legalRefInput}
                      onChange={(e) => setLegalRefInput(e.target.value)}
                      placeholder="Pending counsel approval"
                      className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">SEBI RA Registration (Optional)</span>
                    <input
                      type="text"
                      value={sebiRaInput}
                      onChange={(e) => setSebiRaInput(e.target.value)}
                      placeholder="Not registered"
                      className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 font-mono text-xs text-slate-100"
                    />
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-slate-300">SEBI IA Registration (Optional)</span>
                    <input
                      type="text"
                      value={sebiIaInput}
                      onChange={(e) => setSebiIaInput(e.target.value)}
                      placeholder="Not registered"
                      className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 font-mono text-xs text-slate-100"
                    />
                  </label>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void handleGovernancePatch(
                        {
                          retentionPolicyDays: Number(retentionDays) || 2555,
                          sebiRaRegistrationNumber: sebiRaInput || null,
                          sebiIaRegistrationNumber: sebiIaInput || null,
                          legalApprovalReference: legalRefInput || null,
                        },
                        'Governance configuration saved.',
                      )
                    }
                    className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                  >
                    Save Policy Settings
                  </button>
                </div>
              </Surface>
            </div>
          ) : null}

          {activeTab === 'privacy' ? (
            <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
              <Surface className="p-4 sm:p-5 space-y-4">
                <SectionHeader
                  title="Consent & Personal Data Export"
                  description="Record explicit versioned consent and download strictly your own platform records."
                />
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={consentType}
                    onChange={(e) =>
                      setConsentType(e.target.value as UserConsentRecord['consentType'])
                    }
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100"
                  >
                    <option value="GENERAL_RESEARCH_DISCLAIMER">General Research Disclaimer</option>
                    <option value="PRIVACY_POLICY">Privacy Policy</option>
                    <option value="DATA_RETENTION">Data Retention Policy</option>
                    <option value="WHATSAPP_ALERTS">WhatsApp Alerts</option>
                  </select>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      void recordUserConsentApi({
                        consentType,
                        policyVersion: '1.0',
                        granted: true,
                        consentText: `Explicitly accepted ${consentType} v1.0.`,
                      })
                        .then(() => {
                          setNotice('Consent recorded.');
                          return loadDashboard();
                        })
                        .catch((err) => setError(err instanceof Error ? err.message : 'Consent save failed.'))
                        .finally(() => setBusy(false));
                    }}
                    className="rounded-md bg-blue-600 px-3 py-2 text-xs font-medium text-white hover:bg-blue-500"
                  >
                    Record Consent
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleExportData()}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Export My Data (JSON)
                  </button>
                </div>

                <div className="divide-y divide-slate-800/70">
                  {dashboard.consents.length === 0 ? (
                    <div className="py-3 text-xs text-slate-400">No consent records saved yet.</div>
                  ) : (
                    dashboard.consents.map((c) => (
                      <div key={c.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                        <span className="font-mono text-[11px] text-slate-300">
                          {c.consentType} v{c.policyVersion}
                        </span>
                        <span className="font-mono text-[11px] text-emerald-300">
                          {c.granted ? 'GRANTED' : 'REVOKED'} · {formatUtc(c.recordedAt)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </Surface>

              <Surface className="p-4 sm:p-5 space-y-4">
                <SectionHeader
                  title="Account Deletion Request"
                  description="Sole SUPER_ADMIN accounts cannot be deleted until ownership is transferred. Retention obligations may apply."
                />
                <input
                  type="text"
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  placeholder='Type "DELETE MY ACCOUNT" to confirm'
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 font-mono text-xs text-slate-100"
                />
                <button
                  type="button"
                  disabled={busy || deleteConfirm.trim() !== 'DELETE MY ACCOUNT'}
                  onClick={() => void handleDeleteRequest()}
                  className="rounded-md border border-rose-500/50 bg-rose-950/30 px-4 py-2 text-xs font-medium text-rose-200 hover:bg-rose-900/40 disabled:opacity-50"
                >
                  Submit Deletion Request
                </button>
              </Surface>
            </div>
          ) : null}

          {activeTab === 'audit' ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <Surface className="p-4">
                  <div className="text-[11px] text-slate-400">WhatsApp Engine</div>
                  <div className="mt-1 font-mono text-sm text-amber-300">
                    {dashboard.platformHealthSummary.whatsappMetaStatus} (Kill Switch ON)
                  </div>
                </Surface>
                <Surface className="p-4">
                  <div className="text-[11px] text-slate-400">Supabase Persistence</div>
                  <div className={`mt-1 font-mono text-sm ${dashboard.platformHealthSummary.supabaseConfigured ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {dashboard.platformHealthSummary.supabaseConfigured ? 'CONFIGURED' : 'UNCONFIGURED'}
                  </div>
                </Surface>
                <Surface className="p-4">
                  <div className="text-[11px] text-slate-400">24h External API Cost</div>
                  <div className="mt-1 font-mono text-sm text-slate-200">
                    {dashboard.platformHealthSummary.estimatedApiCost24hUsd !== null
                      ? `$${dashboard.platformHealthSummary.estimatedApiCost24hUsd.toFixed(4)}`
                      : 'UNTRACKED (Zero fabricated spend)'}
                  </div>
                </Surface>
              </div>

              <Surface className="p-4 sm:p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <SectionHeader
                    title={`Immutable Audit Log (${dashboard.auditLogs.length})`}
                    description="Append-only SHA-256 hash-chained log recording privileged actions, role updates, denied escalations, and governance events."
                  />
                  <span className={`inline-flex items-center gap-1 font-mono text-xs ${dashboard.auditChainValid ? 'text-emerald-300' : 'text-rose-400'}`}>
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Hash Chain: {dashboard.auditChainValid ? 'VERIFIED' : 'INVALID'}
                  </span>
                </div>
                {dashboard.auditLogs.length === 0 ? (
                  <div className="rounded-md border border-slate-800 bg-[#0B0F14] px-4 py-6 text-center text-xs text-slate-400">
                    No audit entries visible for your role.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-800 text-[11px] uppercase tracking-wider text-slate-400">
                          <th className="py-2 pr-3 font-medium">Seq</th>
                          <th className="py-2 pr-3 font-medium">Time</th>
                          <th className="py-2 pr-3 font-medium">Role</th>
                          <th className="py-2 pr-3 font-medium">Action</th>
                          <th className="py-2 pr-3 font-medium">Outcome</th>
                          <th className="py-2 font-medium">Summary / Hash</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70">
                        {dashboard.auditLogs.map((entry) => (
                          <tr key={entry.id} className="align-top">
                            <td className="py-2 pr-3 font-mono text-[11px] tabular-nums text-slate-400">
                              #{entry.seq}
                            </td>
                            <td className="py-2 pr-3 font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap">
                              {formatUtc(entry.recordedAt)}
                            </td>
                            <td className="py-2 pr-3 font-mono text-[11px] text-slate-300 whitespace-nowrap">
                              {entry.actorRole}
                            </td>
                            <td className="py-2 pr-3 font-mono text-[11px] text-blue-300 whitespace-nowrap">
                              {entry.action}
                            </td>
                            <td className={`py-2 pr-3 font-mono text-[11px] ${entry.outcome === 'ALLOWED' ? 'text-emerald-300' : 'text-rose-400'}`}>
                              {entry.outcome}
                            </td>
                            <td className="py-2 text-[11px] text-slate-300 min-w-[240px]">
                              <div>{entry.summary}</div>
                              <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                                {entry.entryHash.slice(0, 16)}…
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Surface>
            </div>
          ) : null}
        </>
      ) : null}
      <div className="sr-only">
        <Users />
      </div>
    </div>
  );
}
