import { FileSpreadsheet, X } from 'lucide-react';
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import type { ExchangeCode } from '../../types/market';
import type {
  CreatePortfolioPayload,
  CreateTransactionPayload,
  PortfolioCompanyOption,
  PortfolioCsvImportPreviewResponse,
  PortfolioRecord,
  PortfolioTransactionType,
} from '../../types/portfolio';
import { computeNetCashFlowInr } from '../../utils/portfolioEngine';

interface PortfolioFormModalProps {
  mode: 'create' | 'rename';
  initialPortfolio: PortfolioRecord | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (payload: CreatePortfolioPayload) => Promise<void>;
}

export function PortfolioFormModal({
  mode,
  initialPortfolio,
  submitting,
  error,
  onClose,
  onSubmit,
}: PortfolioFormModalProps) {
  const [name, setName] = useState(initialPortfolio?.name ?? '');
  const [description, setDescription] = useState(initialPortfolio?.description ?? '');
  const [isDefault, setIsDefault] = useState(initialPortfolio?.isDefault ?? false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void onSubmit({
      name,
      description: description.trim() || null,
      isDefault,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="portfolio-modal-title"
    >
      <div className="w-full max-w-md rounded-lg border border-slate-800 bg-[#111620] p-5 shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 id="portfolio-modal-title" className="font-display text-sm font-semibold text-slate-100">
            {mode === 'create' ? 'Create New Portfolio' : 'Rename / Edit Portfolio'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close portfolio dialog"
            className="p-1.5 rounded text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label htmlFor="portfolio-name-input" className="block text-xs font-medium text-slate-300">
              Portfolio Name
            </label>
            <input
              id="portfolio-name-input"
              type="text"
              required
              maxLength={80}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Core Compounders"
              className="mt-1.5 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="portfolio-desc-input" className="block text-xs font-medium text-slate-300">
              Mandate / Description (Optional)
            </label>
            <textarea
              id="portfolio-desc-input"
              rows={2}
              maxLength={280}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Long-term compounding NSE/BSE equity sleeve"
              className="mt-1.5 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => setIsDefault(e.target.checked)}
              className="rounded border-slate-600 bg-[#0B0F14] text-blue-600"
            />
            Set as default portfolio
          </label>

          {error ? (
            <div className="rounded-md border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {submitting
                ? 'Saving...'
                : mode === 'create'
                  ? 'Create Portfolio'
                  : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface RecordTransactionModalProps {
  portfolios: PortfolioRecord[];
  defaultPortfolioId: string;
  companies: PortfolioCompanyOption[];
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (portfolioId: string, payload: CreateTransactionPayload) => Promise<void>;
}

const TRANSACTION_TYPES: PortfolioTransactionType[] = [
  'BUY',
  'SELL',
  'DIVIDEND',
  'SPLIT',
  'BONUS',
  'RIGHTS',
];

export function RecordTransactionModal({
  portfolios,
  defaultPortfolioId,
  companies,
  submitting,
  error,
  onClose,
  onSubmit,
}: RecordTransactionModalProps) {
  const initialPortfolioId =
    defaultPortfolioId !== 'ALL' && portfolios.some((p) => p.id === defaultPortfolioId)
      ? defaultPortfolioId
      : (portfolios[0]?.id ?? '');

  const [portfolioId, setPortfolioId] = useState(initialPortfolioId);
  const [companyId, setCompanyId] = useState(companies[0]?.id ?? '');
  const selectedCompany = companies.find((c) => c.id === companyId) ?? null;

  const [exchange, setExchange] = useState<ExchangeCode>(selectedCompany?.primaryExchange ?? 'NSE');
  const [transactionType, setTransactionType] = useState<PortfolioTransactionType>('BUY');
  const [transactionDate, setTransactionDate] = useState('2026-11-26');
  const [quantity, setQuantity] = useState('10');
  const [priceInr, setPriceInr] = useState(
    selectedCompany?.lastPriceInr ? String(selectedCompany.lastPriceInr) : '',
  );
  const [brokerageInr, setBrokerageInr] = useState('20');
  const [taxesInr, setTaxesInr] = useState('35');
  const [grossAmountInr, setGrossAmountInr] = useState('');
  const [ratioNum, setRatioNum] = useState('2');
  const [ratioDen, setRatioDen] = useState('1');
  const [notes, setNotes] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleCompanyChange = (newId: string) => {
    setCompanyId(newId);
    const comp = companies.find((c) => c.id === newId);
    if (comp) {
      setExchange(comp.primaryExchange);
      if (comp.lastPriceInr !== null && (transactionType === 'BUY' || transactionType === 'SELL')) {
        setPriceInr(String(comp.lastPriceInr));
      }
    }
  };

  const numOrNull = (s: string): number | null => {
    if (!s.trim()) return null;
    const v = Number(s);
    return Number.isFinite(v) ? v : null;
  };

  const previewNetCashFlow = computeNetCashFlowInr({
    transactionType,
    quantity: numOrNull(quantity),
    priceInr: numOrNull(priceInr),
    brokerageInr: numOrNull(brokerageInr) ?? 0,
    taxesAndChargesInr: numOrNull(taxesInr) ?? 0,
    grossAmountInr: numOrNull(grossAmountInr),
  });

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void onSubmit(portfolioId, {
      companyId,
      exchange,
      transactionType,
      transactionDate,
      quantity: numOrNull(quantity),
      priceInr: numOrNull(priceInr),
      brokerageInr: numOrNull(brokerageInr) ?? 0,
      taxesAndChargesInr: numOrNull(taxesInr) ?? 0,
      grossAmountInr: numOrNull(grossAmountInr),
      splitRatioNumerator: numOrNull(ratioNum),
      splitRatioDenominator: numOrNull(ratioDen),
      notes: notes.trim() || null,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tx-modal-title"
    >
      <div className="w-full max-w-lg rounded-lg border border-slate-800 bg-[#111620] p-5 shadow-xl my-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <h2 id="tx-modal-title" className="font-display text-sm font-semibold text-slate-100">
            Record Equity Transaction or Corporate Action
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close transaction dialog"
            className="p-1.5 rounded text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tx-portfolio-select" className="block text-xs font-medium text-slate-300">
                Target Portfolio
              </label>
              <select
                id="tx-portfolio-select"
                value={portfolioId}
                onChange={(e) => setPortfolioId(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {portfolios.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="tx-type-select" className="block text-xs font-medium text-slate-300">
                Transaction Type
              </label>
              <select
                id="tx-type-select"
                value={transactionType}
                onChange={(e) => setTransactionType(e.target.value as PortfolioTransactionType)}
                className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {TRANSACTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-[1fr_110px] gap-3">
            <div>
              <label htmlFor="tx-company-select" className="block text-xs font-medium text-slate-300">
                NSE / BSE Security
              </label>
              <select
                id="tx-company-select"
                value={companyId}
                onChange={(e) => handleCompanyChange(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                {companies.length === 0 ? (
                  <option value="">No companies loaded in database</option>
                ) : (
                  companies.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nseSymbol ?? c.bseScripCode ?? c.isin} — {c.companyName}
                    </option>
                  ))
                )}
              </select>
            </div>

            <div>
              <label htmlFor="tx-exchange-select" className="block text-xs font-medium text-slate-300">
                Exchange
              </label>
              <select
                id="tx-exchange-select"
                value={exchange}
                onChange={(e) => setExchange(e.target.value as ExchangeCode)}
                className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs text-slate-100 focus:border-blue-500 focus:outline-none"
              >
                <option value="NSE">NSE</option>
                <option value="BSE">BSE</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="tx-date-input" className="block text-xs font-medium text-slate-300">
                Transaction Date
              </label>
              <input
                id="tx-date-input"
                type="date"
                required
                value={transactionDate}
                onChange={(e) => setTransactionDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs font-mono text-slate-100 focus:border-blue-500 focus:outline-none"
              />
            </div>

            {transactionType === 'BUY' || transactionType === 'SELL' || transactionType === 'RIGHTS' ? (
              <>
                <div>
                  <label htmlFor="tx-qty-input" className="block text-xs font-medium text-slate-300">
                    Quantity (Shares)
                  </label>
                  <input
                    id="tx-qty-input"
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    required
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="tx-price-input" className="block text-xs font-medium text-slate-300">
                    Price (INR)
                  </label>
                  <input
                    id="tx-price-input"
                    type="number"
                    step="0.01"
                    min={transactionType === 'RIGHTS' ? '0' : '0.01'}
                    required
                    value={priceInr}
                    onChange={(e) => setPriceInr(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </>
            ) : transactionType === 'DIVIDEND' ? (
              <div className="sm:col-span-2">
                <label htmlFor="tx-gross-input" className="block text-xs font-medium text-slate-300">
                  Gross Dividend Amount (INR)
                </label>
                <input
                  id="tx-gross-input"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={grossAmountInr}
                  onChange={(e) => setGrossAmountInr(e.target.value)}
                  placeholder="e.g. 2500"
                  className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            ) : (
              <>
                <div>
                  <label htmlFor="tx-ratio-num" className="block text-xs font-medium text-slate-300">
                    {transactionType === 'SPLIT' ? 'New Shares (Num)' : 'Bonus Shares (Num)'}
                  </label>
                  <input
                    id="tx-ratio-num"
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    required
                    value={ratioNum}
                    onChange={(e) => setRatioNum(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="tx-ratio-den" className="block text-xs font-medium text-slate-300">
                    Per Held Shares (Den)
                  </label>
                  <input
                    id="tx-ratio-den"
                    type="number"
                    step="0.0001"
                    min="0.0001"
                    required
                    value={ratioDen}
                    onChange={(e) => setRatioDen(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                  />
                </div>
              </>
            )}
          </div>

          {transactionType !== 'SPLIT' && transactionType !== 'BONUS' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="tx-brokerage-input" className="block text-xs font-medium text-slate-300">
                  Brokerage (INR)
                </label>
                <input
                  id="tx-brokerage-input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={brokerageInr}
                  onChange={(e) => setBrokerageInr(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="tx-taxes-input" className="block text-xs font-medium text-slate-300">
                  {transactionType === 'DIVIDEND'
                    ? 'TDS & Deductions (INR)'
                    : 'STT, Stamp & GST Charges (INR)'}
                </label>
                <input
                  id="tx-taxes-input"
                  type="number"
                  step="0.01"
                  min="0"
                  value={taxesInr}
                  onChange={(e) => setTaxesInr(e.target.value)}
                  className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs font-mono tabular-nums text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
          ) : null}

          <div>
            <label htmlFor="tx-notes-input" className="block text-xs font-medium text-slate-300">
              Notes (Optional)
            </label>
            <input
              id="tx-notes-input"
              type="text"
              maxLength={400}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Q3 earnings accumulation or corporate split"
              className="mt-1 w-full rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>

          <div className="rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-2 flex items-center justify-between text-xs">
            <span className="text-slate-400">Net Cash Flow Impact</span>
            <span className="font-mono tabular-nums font-semibold text-slate-100">
              {previewNetCashFlow === 0
                ? '₹0.00 (Non-cash corporate action)'
                : `${previewNetCashFlow < 0 ? '-' : '+'}₹${Math.abs(previewNetCashFlow).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
            </span>
          </div>

          {error ? (
            <div className="rounded-md border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || companies.length === 0 || !portfolioId}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-50"
            >
              {submitting ? 'Recording...' : `Record ${transactionType}`}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface CsvImportModalProps {
  portfolios: PortfolioRecord[];
  defaultPortfolioId: string;
  preview: PortfolioCsvImportPreviewResponse | null;
  previewing: boolean;
  committing: boolean;
  error: string | null;
  onClose: () => void;
  onPreview: (portfolioId: string, csvText: string) => Promise<void>;
  onCommit: (portfolioId: string, csvText: string) => Promise<void>;
}

const SAMPLE_IMPORT_CSV = `ticker,exchange,type,date,quantity,price,brokerage,taxes,gross_amount,ratio,notes
TCS,NSE,BUY,2025-08-12,5,3920,20,38,,,Imported core tranche
532268,BSE,DIVIDEND,2026-09-12,,,0,100,1000,,Imported BSE dividend`;

export function CsvImportModal({
  portfolios,
  defaultPortfolioId,
  preview,
  previewing,
  committing,
  error,
  onClose,
  onPreview,
  onCommit,
}: CsvImportModalProps) {
  const initialPortfolioId =
    defaultPortfolioId !== 'ALL' && portfolios.some((p) => p.id === defaultPortfolioId)
      ? defaultPortfolioId
      : (portfolios[0]?.id ?? '');

  const [portfolioId, setPortfolioId] = useState(initialPortfolioId);
  const [csvText, setCsvText] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setCsvText(reader.result);
      }
    };
    reader.readAsText(file);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="csv-import-title"
    >
      <div className="w-full max-w-2xl rounded-lg border border-slate-800 bg-[#111620] p-5 shadow-xl my-auto">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-blue-400" aria-hidden="true" />
            <h2 id="csv-import-title" className="font-display text-sm font-semibold text-slate-100">
              Import Transactions from CSV
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close CSV import dialog"
            className="p-1.5 rounded text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label htmlFor="csv-target-portfolio" className="text-xs font-medium text-slate-300">
                Portfolio:
              </label>
              <select
                id="csv-target-portfolio"
                value={portfolioId}
                onChange={(e) => setPortfolioId(e.target.value)}
                className="rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-100"
              >
                {portfolios.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setCsvText(SAMPLE_IMPORT_CSV)}
                className="text-xs text-blue-400 hover:text-blue-300 hover:underline"
              >
                Load Sample CSV
              </button>
              <label className="cursor-pointer rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200 hover:border-slate-600">
                Upload .csv
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={handleFileChange}
                  className="sr-only"
                />
              </label>
            </div>
          </div>

          <div>
            <label htmlFor="csv-import-textarea" className="block text-[11px] text-slate-400 mb-1">
              Expected columns: ticker (or ISIN), exchange, type (BUY/SELL/DIVIDEND/SPLIT/BONUS/RIGHTS), date (YYYY-MM-DD), quantity, price, brokerage, taxes, gross_amount, ratio, notes
            </label>
            <textarea
              id="csv-import-textarea"
              rows={5}
              value={csvText}
              onChange={(e) => setCsvText(e.target.value)}
              placeholder={SAMPLE_IMPORT_CSV}
              className="w-full rounded-md border border-slate-700 bg-[#0B0F14] p-2.5 font-mono text-[11px] text-slate-100 placeholder:text-slate-600 focus:border-blue-500 focus:outline-none"
            />
          </div>

          {error ? (
            <div className="rounded-md border border-red-500/40 bg-red-950/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          ) : null}

          {preview ? (
            <div className="border border-slate-800 rounded-md bg-[#0B0F14] p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-medium text-slate-200">
                  Validation Preview ({preview.totalRows} row{preview.totalRows === 1 ? '' : 's'})
                </span>
                <div className="font-mono tabular-nums space-x-3">
                  <span className="text-emerald-400">{preview.validRowsCount} valid</span>
                  {preview.invalidRowsCount > 0 ? (
                    <span className="text-red-400">{preview.invalidRowsCount} invalid</span>
                  ) : null}
                </div>
              </div>

              <div className="max-h-48 overflow-y-auto overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400">
                      <th className="py-1.5 pr-2">Row</th>
                      <th className="py-1.5 px-2">Ticker</th>
                      <th className="py-1.5 px-2">Type</th>
                      <th className="py-1.5 px-2">Date</th>
                      <th className="py-1.5 pl-2">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/70">
                    {preview.rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="py-1.5 pr-2 font-mono text-slate-500">{r.rowNumber}</td>
                        <td className="py-1.5 px-2 font-mono text-slate-200">
                          {r.matchedTicker ?? (r.rawTickerOrIsin || '—')}
                        </td>
                        <td className="py-1.5 px-2 font-mono text-slate-300">
                          {r.transactionType ?? '—'}
                        </td>
                        <td className="py-1.5 px-2 font-mono text-slate-300">
                          {r.transactionDate ?? '—'}
                        </td>
                        <td className="py-1.5 pl-2">
                          {r.valid ? (
                            <span className="text-emerald-400">Ready</span>
                          ) : (
                            <span className="text-red-300">{r.errors.join(' ')}</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-300 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={previewing || !csvText.trim() || !portfolioId}
              onClick={() => void onPreview(portfolioId, csvText)}
              className="rounded-md border border-blue-500/40 bg-blue-950/30 px-3.5 py-2 text-xs font-medium text-blue-300 hover:bg-blue-950/50 disabled:opacity-40"
            >
              {previewing ? 'Validating...' : 'Preview CSV'}
            </button>
            <button
              type="button"
              disabled={
                committing ||
                !preview ||
                preview.validRowsCount === 0 ||
                !portfolioId
              }
              onClick={() => void onCommit(portfolioId, csvText)}
              className="rounded-md bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-500 disabled:opacity-40"
            >
              {committing
                ? 'Importing...'
                : `Import ${preview?.validRowsCount ?? 0} Valid Row(s)`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
