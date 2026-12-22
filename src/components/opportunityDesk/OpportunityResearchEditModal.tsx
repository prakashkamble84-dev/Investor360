import { X } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type {
  InvestmentHorizon,
  OpportunityRecord,
  UpdateOpportunityResearchPayload,
} from '../../types/opportunityDesk';
import { HORIZON_LABELS } from '../../utils/opportunityDeskEngine';

interface OpportunityResearchEditModalProps {
  opportunity: OpportunityRecord;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSave: (payload: UpdateOpportunityResearchPayload) => Promise<void>;
}

const HORIZONS: InvestmentHorizon[] = [
  '0_3_MONTHS',
  '3_12_MONTHS',
  '1_3_YEARS',
  '3_5_YEARS',
  '5_PLUS_YEARS',
];

function linesToList(text: string): string[] {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

export function OpportunityResearchEditModal({
  opportunity,
  submitting,
  error,
  onClose,
  onSave,
}: OpportunityResearchEditModalProps) {
  const [thesisSummary, setThesisSummary] = useState(opportunity.thesisSummary);
  const [horizon, setHorizon] = useState<InvestmentHorizon>(opportunity.horizon);
  const [evidenceText, setEvidenceText] = useState(opportunity.supportingEvidence.join('\n'));
  const [triggersText, setTriggersText] = useState(opportunity.growthTriggers.join('\n'));
  const [risksText, setRisksText] = useState(opportunity.keyRisks.join('\n'));
  const [invalidationText, setInvalidationText] = useState(
    opportunity.invalidationConditions.join('\n'),
  );

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await onSave({
      thesisSummary: thesisSummary.trim(),
      horizon,
      supportingEvidence: linesToList(evidenceText),
      growthTriggers: linesToList(triggersText),
      keyRisks: linesToList(risksText),
      invalidationConditions: linesToList(invalidationText),
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`Edit thesis for ${opportunity.companyName}`}
    >
      <div className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-lg border border-slate-800 bg-[#111620] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-100">
              Edit Research Thesis — {opportunity.companyName}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Original published entry prices and transition history remain permanently immutable.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close edit thesis dialog"
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label htmlFor="edit-thesis-summary" className="block text-xs font-medium text-slate-300">
                Investment Thesis Summary
              </label>
              <textarea
                id="edit-thesis-summary"
                rows={3}
                value={thesisSummary}
                onChange={(e) => setThesisSummary(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-horizon" className="block text-xs font-medium text-slate-300">
                Investment Horizon
              </label>
              <select
                id="edit-horizon"
                value={horizon}
                onChange={(e) => setHorizon(e.target.value as InvestmentHorizon)}
                className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-sm text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {HORIZONS.map((h) => (
                  <option key={h} value={h}>
                    {HORIZON_LABELS[h]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="edit-evidence" className="block text-xs font-medium text-slate-300">
                Supporting Evidence (one per line)
              </label>
              <textarea
                id="edit-evidence"
                rows={3}
                value={evidenceText}
                onChange={(e) => setEvidenceText(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-triggers" className="block text-xs font-medium text-slate-300">
                Growth Triggers (one per line)
              </label>
              <textarea
                id="edit-triggers"
                rows={3}
                value={triggersText}
                onChange={(e) => setTriggersText(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-risks" className="block text-xs font-medium text-slate-300">
                Key Risks (one per line)
              </label>
              <textarea
                id="edit-risks"
                rows={3}
                value={risksText}
                onChange={(e) => setRisksText(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor="edit-invalidation" className="block text-xs font-medium text-slate-300">
                Invalidation Conditions (one per line)
              </label>
              <textarea
                id="edit-invalidation"
                rows={3}
                value={invalidationText}
                onChange={(e) => setInvalidationText(e.target.value)}
                className="w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>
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
              disabled={submitting}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {submitting ? 'Saving...' : 'Save Thesis Updates'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
