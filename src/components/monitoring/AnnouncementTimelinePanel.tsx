import {
  Check,
  CheckCheck,
  ExternalLink,
  Search,
  Sparkles,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type {
  AlertImportance,
  CorporateAnnouncementRecord,
  MonitoringCompanyOption,
  MonitoringEventCategory,
  MonitoringScopeFilter,
} from '../../types/monitoring';
import {
  filterAnnouncements,
  MONITORING_CATEGORIES,
} from '../../utils/monitoringEngine';
import { EmptyState } from '../ui/EmptyState';
import { Surface } from '../ui/Surface';

interface AnnouncementTimelinePanelProps {
  announcements: CorporateAnnouncementRecord[];
  companies: MonitoringCompanyOption[];
  selectedCompanyId: string;
  onSelectCompanyId: (companyId: string) => void;
  onToggleRead: (eventId: string, isRead: boolean) => void;
  onMarkAllRead: () => void;
  onSummarizeWithAi: (eventId: string) => void;
  summarizingEventId: string | null;
  busyEventId: string | null;
  onOpenCompanyResearch?: (companyId: string) => void;
}

const IMPORTANCE_STYLES: Record<AlertImportance, string> = {
  CRITICAL: 'border-red-500/40 bg-red-500/10 text-red-300',
  HIGH: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
  MEDIUM: 'border-blue-500/40 bg-blue-500/10 text-blue-300',
  LOW: 'border-slate-700 bg-slate-800/70 text-slate-300',
};

const CATEGORY_LABEL_MAP = new Map(MONITORING_CATEGORIES.map((c) => [c.key, c.label]));

export function AnnouncementTimelinePanel({
  announcements,
  companies,
  selectedCompanyId,
  onSelectCompanyId,
  onToggleRead,
  onMarkAllRead,
  onSummarizeWithAi,
  summarizingEventId,
  busyEventId,
  onOpenCompanyResearch,
}: AnnouncementTimelinePanelProps) {
  const [scope, setScope] = useState<MonitoringScopeFilter>('ALL');
  const [category, setCategory] = useState<MonitoringEventCategory | 'ALL'>('ALL');
  const [importance, setImportance] = useState<AlertImportance | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const filtered = useMemo(
    () =>
      filterAnnouncements(announcements, {
        scope,
        exchange: 'ALL',
        companyId: selectedCompanyId,
        category,
        importance,
        search: searchQuery,
      }),
    [announcements, scope, selectedCompanyId, category, importance, searchQuery],
  );

  const unreadCount = useMemo(
    () => announcements.filter((a) => !a.isRead).length,
    [announcements],
  );

  return (
    <div className="space-y-4">
      <Surface className="p-4">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'ALL', label: 'All Filings' },
                  { id: 'PORTFOLIO', label: 'Portfolio Holdings' },
                  { id: 'WATCHLIST', label: 'Watchlist' },
                  { id: 'UNREAD', label: `Unread (${unreadCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setScope(tab.id)}
                  className={`whitespace-nowrap shrink-0 rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    scope === tab.id
                      ? 'border-blue-500/50 bg-blue-500/15 text-blue-200'
                      : 'border-slate-800 bg-[#0B0F14] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800/80"
              >
                <CheckCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>Mark All Read</span>
              </button>
            ) : null}
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search headline or ticker..."
                aria-label="Search corporate announcements"
                className="w-full rounded-md border border-slate-800 bg-[#0B0F14] py-1.5 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <select
              value={selectedCompanyId}
              onChange={(e) => onSelectCompanyId(e.target.value)}
              aria-label="Filter by company"
              className="rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL">All Companies ({companies.length})</option>
              {companies.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.companyName} ({c.nseSymbol ?? c.bseScripCode ?? c.isin})
                </option>
              ))}
            </select>

            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as MonitoringEventCategory | 'ALL')}
              aria-label="Filter by announcement category"
              className="rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL">All 12 Filing Categories</option>
              {MONITORING_CATEGORIES.map((cat) => (
                <option key={cat.key} value={cat.key}>
                  {cat.label}
                </option>
              ))}
            </select>

            <select
              value={importance}
              onChange={(e) => setImportance(e.target.value as AlertImportance | 'ALL')}
              aria-label="Filter by importance"
              className="rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1.5 text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
            >
              <option value="ALL">All Importance Levels</option>
              <option value="CRITICAL">Critical Only</option>
              <option value="HIGH">High</option>
              <option value="MEDIUM">Medium</option>
              <option value="LOW">Low</option>
            </select>
          </div>
        </div>
      </Surface>

      {filtered.length === 0 ? (
        <Surface>
          <EmptyState
            title="No matching announcements"
            description="No NSE/BSE filings matched your active scope, company, or importance filters. Adjust filters or switch to DEMO Sample to inspect all 12 disclosure categories."
          />
        </Surface>
      ) : (
        <div className="space-y-3">
          {filtered.map((ann) => {
            const catLabel = CATEGORY_LABEL_MAP.get(ann.category) ?? ann.category;
            const isSummarizing = summarizingEventId === ann.id;
            const isBusy = busyEventId === ann.id;

            return (
              <Surface
                key={ann.id}
                className={`p-4 transition-colors ${
                  ann.isRead ? 'border-slate-800/80 bg-[#111620]/80' : 'border-blue-500/35 bg-[#111620]'
                }`}
              >
                <div className="flex flex-col gap-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span
                          className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-semibold tracking-wide ${IMPORTANCE_STYLES[ann.importance]}`}
                        >
                          {ann.importance}
                        </span>
                        <span className="font-mono text-[11px] text-slate-400">
                          {ann.exchange}:{ann.tickerLabel}
                        </span>
                        <span className="text-slate-300 font-medium">{ann.companyName}</span>
                        <span className="text-slate-500">·</span>
                        <span className="text-slate-400">{catLabel}</span>
                        {ann.isPortfolioHolding ? (
                          <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                            Holding
                          </span>
                        ) : null}
                        {ann.isWatchlist ? (
                          <span className="rounded border border-sky-500/30 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                            Watchlist
                          </span>
                        ) : null}
                        {!ann.isRead ? (
                          <span className="rounded border border-blue-500/40 bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-blue-300">
                            Unread
                          </span>
                        ) : null}
                      </div>

                      <h3 className="font-display text-sm font-semibold text-slate-100 leading-snug">
                        {ann.headline}
                      </h3>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => onToggleRead(ann.id, !ann.isRead)}
                        className="inline-flex items-center gap-1 whitespace-nowrap shrink-0 rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1 text-xs font-medium text-slate-300 hover:bg-slate-800 disabled:opacity-50"
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{ann.isRead ? 'Mark Unread' : 'Mark Read'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Official Exchange Filing Facts Box */}
                  <div className="rounded-md border border-slate-800 bg-[#0B0F14] p-3 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
                      <span className="font-semibold uppercase tracking-wider text-emerald-400">
                        Official Exchange Fact · {ann.sourceName}
                      </span>
                      <span className="font-mono tabular-nums">
                        Published {ann.publishedDate} · Dedup {ann.dedupHash.slice(0, 10)}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {ann.officialSummary}
                    </p>
                  </div>

                  {/* Separated AI Summary Box */}
                  {ann.aiSummary ? (
                    <div className="rounded-md border border-violet-500/30 bg-violet-950/20 p-3 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-violet-300">
                        <span className="inline-flex items-center gap-1 font-semibold uppercase tracking-wider">
                          <Sparkles className="h-3 w-3" />
                          <span>AI Analytical Interpretation ({ann.aiModel ?? 'gemini'})</span>
                        </span>
                        {ann.aiGeneratedAt ? (
                          <span className="font-mono text-violet-300/80">
                            {ann.aiGeneratedAt.slice(0, 10)}
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-slate-200 leading-relaxed">{ann.aiSummary}</p>
                    </div>
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <div className="flex flex-wrap items-center gap-3">
                      {ann.filingUrl ? (
                        <a
                          href={ann.filingUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-400 hover:text-blue-300 hover:underline"
                        >
                          <span>Original Exchange Filing</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <span className="text-slate-500">Original filing URL unavailable</span>
                      )}

                      {onOpenCompanyResearch ? (
                        <button
                          type="button"
                          onClick={() => onOpenCompanyResearch(ann.companyId)}
                          className="text-slate-400 hover:text-slate-200"
                        >
                          Open Company Dossier →
                        </button>
                      ) : null}
                    </div>

                    <button
                      type="button"
                      disabled={isSummarizing}
                      onClick={() => onSummarizeWithAi(ann.id)}
                      className="inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-md border border-violet-500/40 bg-violet-500/10 px-2.5 py-1 text-xs font-medium text-violet-200 hover:bg-violet-500/20 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>
                        {isSummarizing
                          ? 'Summarizing Filing...'
                          : ann.aiSummary
                            ? 'Refresh AI Summary'
                            : 'Summarize with Gemini'}
                      </span>
                    </button>
                  </div>
                </div>
              </Surface>
            );
          })}
        </div>
      )}
    </div>
  );
}
