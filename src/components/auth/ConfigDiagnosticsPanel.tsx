import { CheckCircle2, MinusCircle, RefreshCw, ShieldAlert, XCircle } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';

export type DiagnosticCheckStatus = 'PASS' | 'FAIL' | 'MISSING';

export interface SafeConfigDiagnosticItem {
  name: string;
  group: 'Core' | 'Auth' | 'Supabase' | 'AI' | 'Market Data' | 'WhatsApp';
  required: boolean;
  status: DiagnosticCheckStatus;
  note: string;
}

export interface SafeConfigDiagnosticsResponse {
  overallStatus: 'PASS' | 'FAIL';
  summary: {
    passCount: number;
    failCount: number;
    missingCount: number;
    requiredBlockingCount: number;
  };
  envSourcesNote: string;
  items: SafeConfigDiagnosticItem[];
  checkedAt: string;
}

const STATUS_BADGE: Record<DiagnosticCheckStatus, string> = {
  PASS: 'border-emerald-500/40 bg-emerald-950/30 text-emerald-300',
  FAIL: 'border-rose-500/40 bg-rose-950/30 text-rose-300',
  MISSING: 'border-amber-500/40 bg-amber-950/25 text-amber-300',
};

const GROUPS: ReadonlyArray<SafeConfigDiagnosticItem['group']> = [
  'Core',
  'Auth',
  'Supabase',
  'AI',
  'Market Data',
  'WhatsApp',
];

export function ConfigDiagnosticsPanel() {
  const [data, setData] = useState<SafeConfigDiagnosticsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/diagnostics/config', {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        throw new Error(`Diagnostics endpoint returned HTTP ${res.status}`);
      }
      setData((await res.json()) as SafeConfigDiagnosticsResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load configuration diagnostics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3.5 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-slate-100">
            Configuration Diagnostics
          </div>
          <div className="text-[11px] text-slate-400">
            Live PASS / FAIL / MISSING status (secret values are never exposed)
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          aria-label="Refresh configuration diagnostics"
          className="inline-flex items-center gap-1 rounded border border-slate-700 bg-[#111620] px-2.5 py-1 text-[11px] text-slate-300 hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          <span>Refresh</span>
        </button>
      </div>

      {error ? (
        <div role="alert" className="rounded border border-rose-800/60 bg-rose-950/30 p-2.5 text-[11px] text-rose-300">
          {error}
        </div>
      ) : null}

      {data ? (
        <>
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded border border-emerald-500/30 bg-emerald-950/15 py-1.5">
              <div className="font-mono text-sm font-semibold text-emerald-300 tabular-nums">
                {data.summary.passCount}
              </div>
              <div className="text-[10px] text-slate-400">PASS</div>
            </div>
            <div className="rounded border border-rose-500/30 bg-rose-950/15 py-1.5">
              <div className="font-mono text-sm font-semibold text-rose-300 tabular-nums">
                {data.summary.failCount}
              </div>
              <div className="text-[10px] text-slate-400">FAIL</div>
            </div>
            <div className="rounded border border-amber-500/30 bg-amber-950/15 py-1.5">
              <div className="font-mono text-sm font-semibold text-amber-300 tabular-nums">
                {data.summary.missingCount}
              </div>
              <div className="text-[10px] text-slate-400">MISSING</div>
            </div>
          </div>

          <div className="max-h-72 overflow-y-auto space-y-2.5 pr-1">
            {GROUPS.map((group) => {
              const items = data.items.filter((i) => i.group === group);
              if (items.length === 0) return null;
              return (
                <div key={group} className="space-y-1">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    {group}
                  </div>
                  {items.map((item) => (
                    <div
                      key={item.name}
                      className="flex items-start justify-between gap-2 rounded border border-slate-800/90 bg-[#111620] px-2.5 py-1.5"
                    >
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] text-slate-200 truncate">
                          {item.name}
                          {!item.required ? (
                            <span className="ml-1.5 text-[10px] text-slate-500">optional</span>
                          ) : null}
                        </div>
                        <div className="text-[10px] text-slate-400 leading-snug mt-0.5">
                          {item.note}
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] shrink-0 ${STATUS_BADGE[item.status]}`}
                      >
                        {item.status === 'PASS' ? (
                          <CheckCircle2 className="h-2.5 w-2.5" aria-hidden="true" />
                        ) : item.status === 'FAIL' ? (
                          <XCircle className="h-2.5 w-2.5" aria-hidden="true" />
                        ) : item.required ? (
                          <ShieldAlert className="h-2.5 w-2.5" aria-hidden="true" />
                        ) : (
                          <MinusCircle className="h-2.5 w-2.5" aria-hidden="true" />
                        )}
                        {item.status}
                      </span>
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          <div className="text-[10px] text-slate-500 leading-relaxed">
            {data.envSourcesNote}
          </div>
        </>
      ) : loading ? (
        <div className="py-4 text-center text-[11px] text-slate-400">
          Checking environment configuration...
        </div>
      ) : null}
    </div>
  );
}
