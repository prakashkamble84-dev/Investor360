import { Bookmark, Check, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import type { SavedScreenRecord, ScreenerFilterState } from '../../types/screener';
import { SectionHeader } from '../ui/SectionHeader';

interface SavedScreensBarProps {
  screens: SavedScreenRecord[];
  activeScreenId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  currentFilters: ScreenerFilterState;
  onApplyScreen: (screen: SavedScreenRecord) => void;
  onSaveNewScreen: (name: string, description: string | null) => Promise<void>;
  onUpdateActiveScreen: (screen: SavedScreenRecord) => Promise<void>;
  onDeleteScreen: (screen: SavedScreenRecord) => Promise<void>;
}

export function SavedScreensBar({
  screens,
  activeScreenId,
  loading,
  saving,
  error,
  onApplyScreen,
  onSaveNewScreen,
  onUpdateActiveScreen,
  onDeleteScreen,
}: SavedScreensBarProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const activeScreen = screens.find((s) => s.id === activeScreenId) ?? null;

  async function handleSaveSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLocalError(null);
    const trimmed = name.trim();
    if (trimmed.length < 2) {
      setLocalError('Enter a screen name of at least 2 characters.');
      return;
    }
    try {
      await onSaveNewScreen(trimmed, description.trim() || null);
      setName('');
      setDescription('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to save screen.');
    }
  }

  return (
    <div className="divide-y divide-slate-800/80">
      <div className="px-4 py-3 sm:px-5 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xs font-semibold text-slate-200">Personal Saved Screens</h2>
            <span className="text-xs text-slate-500">
              · {screens.length} saved · isolated via public.screener_queries
            </span>
          </div>
          {activeScreen ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void onUpdateActiveScreen(activeScreen)}
              className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-md border border-blue-500/40 bg-blue-600/15 px-2.5 py-1 text-xs font-medium text-blue-300 hover:bg-blue-600/25 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Update "{activeScreen.name}"
            </button>
          ) : null}
        </div>

        <form onSubmit={handleSaveSubmit} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <div className="sm:col-span-4">
            <label htmlFor="saved-screen-name" className="sr-only">
              Saved screen name
            </label>
            <input
              id="saved-screen-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Screen name (e.g. High ROCE Compounders)"
              className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-5">
            <label htmlFor="saved-screen-desc" className="sr-only">
              Saved screen description (optional)
            </label>
            <input
              id="saved-screen-desc"
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional thesis note (e.g. ROCE >= 25, D/E <= 0.3)"
              className="w-full rounded-md border border-slate-800 bg-[#0B0F14] px-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-700 bg-[#0B0F14] px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-500"
            >
              <Bookmark className="h-3.5 w-3.5 text-blue-400" aria-hidden="true" />
              {saving ? 'Saving...' : 'Save Current Screen'}
            </button>
          </div>
        </form>

        {localError || error ? (
          <p className="text-xs text-red-300" role="alert">
            {localError ?? error}
          </p>
        ) : null}
      </div>

      {loading ? (
        <div className="px-4 py-2.5 sm:px-5 text-xs text-slate-400">
          Loading saved personal screens...
        </div>
      ) : screens.length === 0 ? (
        <div className="px-4 py-2 sm:px-5 text-xs text-slate-500">
          No saved personal screens yet. Configure filters below and save a template for fast reuse.
        </div>
      ) : (
        <div className="divide-y divide-slate-800/70">
          {screens.map((screen) => {
            const isSelected = screen.id === activeScreenId;
            return (
              <div
                key={screen.id}
                className={`px-4 py-3 sm:px-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 transition-colors ${
                  isSelected ? 'bg-blue-950/20' : 'hover:bg-slate-800/20'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onApplyScreen(screen)}
                      className="font-medium text-slate-100 hover:text-blue-300 text-left transition-colors"
                    >
                      {screen.name}
                    </button>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-[11px] text-slate-400">
                      {screen.exchangeScope}
                    </span>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {screen.storageMode === 'supabase' ? 'Supabase RLS' : 'Workspace Session'}
                    </span>
                    {isSelected ? (
                      <>
                        <span className="text-slate-600" aria-hidden="true">
                          ·
                        </span>
                        <span className="text-[11px] font-medium text-blue-400">Active</span>
                      </>
                    ) : null}
                  </div>
                  {screen.description ? (
                    <p className="mt-0.5 text-xs text-slate-400 truncate">
                      {screen.description}
                    </p>
                  ) : null}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onApplyScreen(screen)}
                    aria-label={`Apply saved screen ${screen.name}`}
                    className="rounded-md border border-slate-700 bg-[#0B0F14] px-2.5 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800 transition-colors whitespace-nowrap"
                  >
                    Load
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteScreen(screen)}
                    aria-label={`Delete saved screen ${screen.name}`}
                    className="inline-flex items-center gap-1 rounded-md border border-slate-800 bg-[#0B0F14] px-2.5 py-1 text-xs text-slate-400 hover:border-red-900/60 hover:text-red-300 transition-colors whitespace-nowrap"
                  >
                    <Trash2 className="h-3 w-3" aria-hidden="true" />
                    Delete
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
