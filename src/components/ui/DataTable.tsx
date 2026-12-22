import type { ReactNode } from 'react';

export interface DataColumn<T> {
  key: string;
  header: string;
  align?: 'left' | 'right';
  widthClass?: string;
  render: (row: T) => ReactNode;
}

interface DataTableProps<T> {
  columns: ReadonlyArray<DataColumn<T>>;
  rows: ReadonlyArray<T>;
  getRowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  isLoading?: boolean;
  skeletonRowCount?: number;
  emptyState?: ReactNode;
  caption?: string;
  compact?: boolean;
}

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  onRowClick,
  isLoading = false,
  skeletonRowCount = 4,
  emptyState,
  caption,
  compact = false,
}: DataTableProps<T>) {
  if (!isLoading && rows.length === 0 && emptyState) {
    return <div>{emptyState}</div>;
  }

  const cellPad = compact ? 'py-2 px-2.5' : 'py-2.5 px-4';

  return (
    <div className="w-full overflow-x-auto">
      <table className="w-full border-collapse text-left">
        {caption ? <caption className="sr-only">{caption}</caption> : null}
        <thead>
          <tr className="border-b border-slate-800/90 text-xs font-medium text-slate-400">
            {columns.map((col) => (
              <th
                key={col.key}
                scope="col"
                className={`${cellPad} font-medium whitespace-nowrap ${
                  col.align === 'right' ? 'text-right' : 'text-left'
                } ${col.widthClass ?? ''}`}
              >
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className={`divide-y divide-slate-800/60 ${compact ? 'text-xs' : 'text-sm'}`}>
          {isLoading
            ? Array.from({ length: skeletonRowCount }).map((_, idx) => (
                <tr key={`skeleton-${idx}`} className="h-11">
                  {columns.map((col) => (
                    <td key={col.key} className={cellPad}>
                      <div className="h-3.5 w-3/4 rounded bg-slate-800/80 animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            : rows.map((row) => {
                const clickable = Boolean(onRowClick);
                return (
                  <tr
                    key={getRowKey(row)}
                    onClick={onRowClick ? () => onRowClick(row) : undefined}
                    className={`h-11 transition-colors duration-150 ${
                      clickable
                        ? 'cursor-pointer hover:bg-slate-800/40'
                        : 'hover:bg-slate-800/20'
                    }`}
                  >
                    {columns.map((col) => (
                      <td
                        key={col.key}
                        className={`${cellPad} align-middle ${
                          col.align === 'right'
                            ? 'text-right font-mono tabular-nums text-slate-200'
                            : 'text-left text-slate-200'
                        }`}
                      >
                        {col.render(row)}
                      </td>
                    ))}
                  </tr>
                );
              })}
        </tbody>
      </table>
    </div>
  );
}
