import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface PaginationBarProps {
  currentPage: number;
  totalPages: number;
  totalItems: number;
  pageSize: number;
  pageSizeOptions: readonly number[];
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
}

const buildPageNumbers = (current: number, total: number): Array<number | 'ellipsis'> => {
  if (total <= 7) {
    return Array.from({ length: total }, (_, idx) => idx + 1);
  }

  const pages: Array<number | 'ellipsis'> = [1];
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);

  if (start > 2) pages.push('ellipsis');
  for (let p = start; p <= end; p++) {
    pages.push(p);
  }
  if (end < total - 1) pages.push('ellipsis');
  pages.push(total);

  return pages;
};

export const PaginationBar: React.FC<PaginationBarProps> = ({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  pageSizeOptions,
  onPageChange,
  onPageSizeChange,
}) => {
  if (totalItems === 0) return null;

  const startItem = (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalItems);
  const pageNumbers = buildPageNumbers(currentPage, totalPages);

  return (
    <div className="px-1 py-2 flex flex-col sm:flex-row items-center justify-between gap-3 select-none">
      {/* Left: Range Info & Page Size Selector */}
      <div className="flex items-center gap-3 text-xs text-slate-400">
        <span>
          Hiển thị{' '}
          <span className="font-mono font-semibold text-slate-200">
            {startItem}–{endItem}
          </span>{' '}
          /{' '}
          <span className="font-mono font-semibold text-slate-200">
            {totalItems}
          </span>{' '}
          dự án
        </span>

        <div className="flex items-center gap-1.5">
          <span className="text-slate-500">•</span>
          <select
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            title="Số dự án mỗi trang"
            className="bg-studio-950 border border-studio-800 rounded-lg px-2 py-1 text-xs font-medium text-slate-200 focus:outline-none focus:border-indigo-500 cursor-pointer"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt} / trang
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Right: Page Controls */}
      {totalPages > 1 && (
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage <= 1}
            title="Trang trước"
            className="p-1.5 rounded-lg bg-studio-950 border border-studio-800 text-slate-300 hover:text-white hover:border-studio-700 disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>

          {pageNumbers.map((item, idx) =>
            item === 'ellipsis' ? (
              <span
                key={`ellipsis-${idx}`}
                className="px-1.5 text-xs text-slate-500"
              >
                ...
              </span>
            ) : (
              <button
                key={item}
                type="button"
                onClick={() => onPageChange(item)}
                className={`min-w-[28px] h-7 px-2 rounded-lg text-xs font-mono font-semibold transition-colors ${
                  item === currentPage
                    ? 'bg-indigo-600 text-white shadow-sm'
                    : 'bg-studio-950 border border-studio-800 text-slate-300 hover:text-white hover:border-studio-700'
                }`}
              >
                {item}
              </button>
            )
          )}

          <button
            type="button"
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage >= totalPages}
            title="Trang sau"
            className="p-1.5 rounded-lg bg-studio-950 border border-studio-800 text-slate-300 hover:text-white hover:border-studio-700 disabled:opacity-40 disabled:pointer-events-none transition-colors"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
};

export default PaginationBar;
