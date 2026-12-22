import { Clock, X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type {
  OpportunityRecord,
  OpportunityStatus,
  TransitionOpportunityPayload,
} from '../../types/opportunityDesk';
import { ALLOWED_STATUS_TRANSITIONS, STATUS_LABELS } from '../../utils/opportunityDeskEngine';

interface OpportunityStatusModalProps {
  opportunity: OpportunityRecord;
  benchmarkSymbol: string;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: TransitionOpportunityPayload) => Promise<void>;
}

function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function OpportunityStatusModal({
  opportunity,
  benchmarkSymbol,
  submitting,
  error,
  onClose,
  onSubmit,
}: OpportunityStatusModalProps) {
  const allowedTargets = ALLOWED_STATUS_TRANSITIONS[opportunity.status];
  const [toStatus, setToStatus] = useState<OpportunityStatus>(
    allowedTargets[0] ?? 'UNDER_REVIEW',
  );
  const [rationale, setRationale] = useState('');
  const [entryPrice, setEntryPrice] = useState(
    opportunity.lastPriceInr !== null ? String(opportunity.lastPriceInr) : '',
  );
  const [exitPrice, setExitPrice] = useState(
    opportunity.lastPriceInr !== null ? String(opportunity.lastPriceInr) : '',
  );
  const [benchmarkPrice, setBenchmarkPrice] = useState('');

  const isPublishing = toStatus === 'ACTIVE' && !opportunity.isPublished;
  const isExiting = toStatus === 'EXITED';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onSubmit({
      toStatus,
      rationale: rationale.trim(),
      entryPriceInr: isPublishing && entryPrice.trim() ? Number(entryPrice) : undefined,
      exitPriceInr: isExiting && exitPrice.trim() ? Number(exitPrice) : undefined,
      benchmarkPrice: benchmarkPrice.trim() ? Number(benchmarkPrice) : undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Update status for ${opportunity.companyName}`}
    >
      <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-lg border border-slate-800 bg-[#111620] p-5 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              {opportunity.status === 'NEW' && !opportunity.isPublished
                ? 'Owner Approval & Publishing'
                : 'Transition Opportunity Status'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {opportunity.companyName} · Current status:{' '}
              <span className="text-slate-200 font-medium">
                {STATUS_LABELS[opportunity.status]}
              </span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close status dialog"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="opp-target-status" className="block text-xs font-medium text-slate-300">
              New Status
            </label>
            <select
              id="opp-target-status"
              value={toStatus}
              onChange={(e) => setToStatus(e.target.value as OpportunityStatus)}
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            >
              {allowedTargets.map((status) => (
                <option key={status} value={status}>
                  {STATUS_LABELS[status]}
                  {status === 'ACTIVE' && !opportunity.isPublished
                    ? ' — Publish & Lock Track Record'
                    : ''}
                </option>
              ))}
            </select>
          </div>

          {isPublishing ? (
            <div className="rounded-md border border-blue-500/25 bg-blue-500/5 px-3 py-2.5 text-xs text-blue-200/90 leading-relaxed">
              Approving and publishing locks the original entry price, timestamp, and rationale in
              the permanent track record. Published ideas can never be silently deleted.
            </div>
          ) : null}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {isPublishing ? (
              <div className="space-y-1">
                <label htmlFor="opp-entry-price" className="block text-xs font-medium text-slate-300">
                  Verified Entry Price (INR)
                </label>
                <input
                  id="opp-entry-price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={entryPrice}
                  onChange={(e) => setEntryPrice(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            ) : null}

            {isExiting ? (
              <div className="space-y-1">
                <label htmlFor="opp-exit-price" className="block text-xs font-medium text-slate-300">
                  Verified Exit Price (INR)
                </label>
                <input
                  id="opp-exit-price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={exitPrice}
                  onChange={(e) => setExitPrice(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            ) : null}

            {isPublishing || isExiting ? (
              <div className="space-y-1">
                <label htmlFor="opp-benchmark-price" className="block text-xs font-medium text-slate-300">
                  {benchmarkSymbol} Level (Optional)
                </label>
                <input
                  id="opp-benchmark-price"
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="Leave blank if unavailable"
                  value={benchmarkPrice}
                  onChange={(e) => setBenchmarkPrice(e.target.value)}
                  className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm font-mono tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="opp-rationale" className="block text-xs font-medium text-slate-300">
              Research Rationale (Required for Audit Trail)
            </label>
            <textarea
              id="opp-rationale"
              required
              minLength={8}
              rows={3}
              value={rationale}
              onChange={(e) => setRationale(e.target.value)}
              placeholder="Explain why you are approving, reviewing, downgrading, exiting, or marking this thesis broken..."
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {error ? (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-700 bg-[#0B0F14] px-4 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || rationale.trim().length < 8}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : isPublishing ? 'Approve & Publish' : 'Record Transition'}
            </button>
          </div>
        </form>

        {/* Immutable Status Audit History */}
        <div className="border-t border-slate-800 pt-4 space-y-2.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
            <Clock className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
            <span>Status History ({opportunity.statusHistory.length})</span>
          </div>
          {opportunity.statusHistory.length === 0 ? (
            <p className="text-xs text-slate-500">No transitions logged yet.</p>
          ) : (
            <ol className="space-y-2.5">
              {opportunity.statusHistory.map((entry) => (
                <li
                  key={entry.id}
                  className="rounded-md border border-slate-800/80 bg-[#0B0F14] px-3 py-2 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-slate-300">
                    <span className="font-medium">
                      {entry.fromStatus ? `${STATUS_LABELS[entry.fromStatus]} → ` : ''}
                      {STATUS_LABELS[entry.toStatus]}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                      {formatDateTime(entry.changedAt)}
                    </span>
                  </div>
                  <p className="text-slate-400 leading-relaxed">{entry.rationale}</p>
                  <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                    {entry.priceAtTransitionInr !== null
                      ? `Price: ₹${entry.priceAtTransitionInr.toLocaleString('en-IN')}`
                      : 'Price: Unavailable'}
                    {entry.changedByEmail ? ` · By: ${entry.changedByEmail}` : ''}
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  );
}
