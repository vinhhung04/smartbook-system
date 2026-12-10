import type { SupplierQuote } from "@/services/supplier";
import { formatCurrency } from "@/components/pages/goods-receipt-format";
import { cn } from "@/components/ui/utils";

/** Supplier price quotes for one book (cheapest first); clicking one picks that supplier. */
export function SupplierQuoteChips({ quotes, selectedSupplierId, onSelect, orderedQty }: {
  quotes: SupplierQuote[];
  selectedSupplierId: string;
  onSelect: (supplierId: string) => void;
  orderedQty?: number;
}) {
  if (quotes.length === 0) return null;
  return (
    <div>
      <p className="mb-1 text-[12px] text-muted-foreground">Báo giá của nhà cung cấp (rẻ nhất trước), bấm để chọn nhà cung cấp cho đơn:</p>
      <ul className="flex flex-wrap gap-1.5">
        {quotes.map((q, i) => (
          <li key={q.supplier_id}>
            <button
              type="button"
              onClick={() => onSelect(q.supplier_id)}
              aria-pressed={q.supplier_id === selectedSupplierId}
              title={q.note || undefined}
              className={cn(
                "rounded-lg border px-2.5 py-1.5 text-left text-[12px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40",
                q.supplier_id === selectedSupplierId ? "border-primary/40 bg-primary/[0.08]" : "border-border bg-card hover:bg-muted/60",
              )}
            >
              <span className="font-medium text-foreground">{q.supplier_name}</span>{" "}
              <span className="font-mono tabular-nums text-foreground">{formatCurrency(q.unit_cost)}</span>
              {i === 0 && quotes.length > 1 ? <span className="ml-1 text-emerald-700 dark:text-emerald-400">rẻ nhất</span> : null}
              <span className="block text-muted-foreground">
                tối thiểu {q.min_order_qty} cuốn{q.lead_time_days != null ? `, giao ${q.lead_time_days} ngày` : ""}
                {q.valid_from ? `, từ ${new Date(`${q.valid_from}T00:00:00`).toLocaleDateString("vi-VN")}` : ""}
                {orderedQty && orderedQty > 0 && orderedQty < q.min_order_qty ? <span className="text-amber-700 dark:text-amber-300"> (đang đặt ít hơn)</span> : null}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
