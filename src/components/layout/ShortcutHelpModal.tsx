import { Keyboard, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { PLATFORM_MODULES } from '../../config/modules';
import { MODULE_SHORTCUTS } from '../../utils/commandPalette';

interface ShortcutHelpModalProps {
  open: boolean;
  onClose: () => void;
}

const GLOBAL_SHORTCUTS = [
  { keys: 'Ctrl+K / ⌘K', description: 'Open or close Command Palette (works inside inputs)' },
  { keys: '/', description: 'Open Command Palette for instant stock or module search' },
  { keys: '?', description: 'Show or close this Keyboard Shortcuts reference' },
  { keys: 'Esc', description: 'Close active palette or dialog' },
];

const WORKSPACE_CHORDS = [
  { keys: 'g a', description: 'Open Architecture & Schema Spec (Database Contract)' },
  { keys: 'g e', description: 'Cycle Exchange Scope (All Exchanges → NSE → BSE)' },
  { keys: 'g l', description: 'Toggle Data Mode (Live Feed ↔ DEMO Sample)' },
];

const PALETTE_CONTROLS = [
  { keys: '↑ / ↓', description: 'Move highlight across stocks, modules, and commands' },
  { keys: 'Tab', description: 'Cycle stock destination module (Profile, Financials, Valuation, etc.)' },
  { keys: 'Home / End', description: 'Jump to first or last result in palette' },
  { keys: 'Enter', description: 'Open highlighted stock, module, or command' },
];

export function ShortcutHelpModal({ open, onClose }: ShortcutHelpModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const frameId = window.requestAnimationFrame(() => {
      closeButtonRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frameId);
  }, [open]);

  if (!open) {
    return null;
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center px-3 py-6 sm:px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts Reference"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <button
        type="button"
        aria-label="Close keyboard shortcuts modal"
        onClick={onClose}
        className="fixed inset-0 bg-black/75 backdrop-blur-[2px]"
      />

      <div className="relative z-10 w-full max-w-2xl overflow-hidden rounded-lg border border-slate-700/90 bg-[#111620] shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800/90 bg-[#0D121B] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Keyboard className="h-4 w-4 text-blue-400" aria-hidden="true" />
            <h2 className="font-display text-sm font-semibold text-slate-100">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="flex h-8 w-8 items-center justify-center rounded border border-slate-800 bg-[#111620] text-slate-400 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-blue-500"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[70vh] overflow-y-auto p-5 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <section>
              <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-2.5">
                Global Controls
              </h3>
              <dl className="space-y-2">
                {GLOBAL_SHORTCUTS.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-3 rounded border border-slate-800/80 bg-[#0B0F14] px-3 py-2"
                  >
                    <dt className="text-xs text-slate-300">{item.description}</dt>
                    <dd className="shrink-0">
                      <kbd className="rounded border border-slate-700 bg-[#111620] px-1.5 py-0.5 font-mono text-[11px] text-blue-300 whitespace-nowrap">
                        {item.keys}
                      </kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>

            <section>
              <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-2.5">
                Command Palette &amp; Workspace Chords
              </h3>
              <dl className="space-y-2">
                {PALETTE_CONTROLS.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-3 rounded border border-slate-800/80 bg-[#0B0F14] px-3 py-2"
                  >
                    <dt className="text-xs text-slate-300">{item.description}</dt>
                    <dd className="shrink-0">
                      <kbd className="rounded border border-slate-700 bg-[#111620] px-1.5 py-0.5 font-mono text-[11px] text-slate-200 whitespace-nowrap">
                        {item.keys}
                      </kbd>
                    </dd>
                  </div>
                ))}
                {WORKSPACE_CHORDS.map((item) => (
                  <div
                    key={item.keys}
                    className="flex items-center justify-between gap-3 rounded border border-slate-800/80 bg-[#0B0F14] px-3 py-2"
                  >
                    <dt className="text-xs text-slate-300">{item.description}</dt>
                    <dd className="shrink-0">
                      <kbd className="rounded border border-slate-700 bg-[#111620] px-1.5 py-0.5 font-mono text-[11px] text-blue-300 whitespace-nowrap">
                        {item.keys}
                      </kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>

          <section>
            <h3 className="text-[11px] font-medium uppercase tracking-wider text-slate-400 mb-2.5">
              Module Navigation Chords (Press <span className="font-mono text-slate-200">g</span> then key)
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {MODULE_SHORTCUTS.map((spec) => {
                const mod = PLATFORM_MODULES.find((m) => m.id === spec.moduleId);
                if (!mod) return null;
                return (
                  <div
                    key={spec.moduleId}
                    className="flex items-center justify-between gap-3 rounded border border-slate-800/80 bg-[#0B0F14] px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-[11px] tabular-nums text-slate-500 shrink-0">
                        {mod.index}
                      </span>
                      <span className="text-xs text-slate-200 truncate">{mod.title}</span>
                    </div>
                    <kbd className="rounded border border-slate-700 bg-[#111620] px-1.5 py-0.5 font-mono text-[11px] text-blue-300 whitespace-nowrap shrink-0">
                      {spec.chordLabel}
                    </kbd>
                  </div>
                );
              })}
            </div>
          </section>

          <p className="text-[11px] text-slate-400">
            Single-key and <span className="font-mono text-slate-200">g</span>-chord shortcuts are
            automatically paused while typing inside form inputs or text fields.{' '}
            <span className="font-mono text-slate-200">Ctrl+K / ⌘K</span> works anywhere in the
            authenticated workspace.
          </p>
        </div>
      </div>
    </div>
  );
}
