import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center text-center px-6 py-7 ${className}`}
    >
      {icon ? (
        <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-md border border-slate-800 bg-[#0B0F14] text-slate-400">
          {icon}
        </div>
      ) : null}
      <h3 className="font-display text-sm font-semibold text-slate-200">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs sm:text-sm text-slate-400 leading-relaxed">
        {description}
      </p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
