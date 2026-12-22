import type { ReactNode } from 'react';

interface SurfaceProps {
  children: ReactNode;
  className?: string;
}

export function Surface({ children, className = '' }: SurfaceProps) {
  return (
    <section
      className={`min-w-0 overflow-hidden bg-[#111620] border border-slate-800/90 rounded-lg ${className}`}
    >
      {children}
    </section>
  );
}
