import { X } from 'lucide-react';
import type { useDateRange } from './use-date-range';

const inputClass =
  'min-w-0 flex-1 sm:flex-none rounded-full border border-border bg-background px-3 py-2 text-[13px] outline-none focus:border-primary/40 focus:ring-2 focus:ring-primary/10';

export function DateRangeFilter({ range, label = 'Ngày' }: { range: ReturnType<typeof useDateRange>; label?: string }) {
  return (
    <div className="flex w-full flex-wrap items-center gap-2 text-[13px] text-muted-foreground sm:w-auto sm:flex-nowrap">
      <span className="w-full whitespace-nowrap sm:w-auto">{label}</span>
      <input
        type="date"
        aria-label={`${label} từ`}
        value={range.from}
        max={range.to || undefined}
        onChange={(e) => range.setFrom(e.target.value)}
        className={inputClass}
      />
      <span>–</span>
      <input
        type="date"
        aria-label={`${label} đến`}
        value={range.to}
        min={range.from || undefined}
        onChange={(e) => range.setTo(e.target.value)}
        className={inputClass}
      />
      {range.active && (
        <button
          type="button"
          onClick={() => { range.setFrom(''); range.setTo(''); }}
          aria-label="Xóa lọc ngày"
          className="flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}
