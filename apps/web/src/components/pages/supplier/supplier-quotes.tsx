import { useCallback, useEffect, useState, type ChangeEvent } from "react";
import { Pencil, Search, Tag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getApiErrorMessage } from "@/services/api";
import { supplierAccountService } from "@/services/supplier-account";
import type { SupplierQuote } from "@/services/supplier";
import { formatCurrency } from "../goods-receipt-format";
import { SupplierSection } from "./supplier-shell";
import { SUPPLIER_INPUT } from "./supplier-status";

type Book = { variant_id: string; title: string | null; isbn13: string | null };
const EMPTY = { unit_cost: "", min_order_qty: "1", lead_time_days: "", valid_from: "", note: "" };

/** The supplier's own price list: SmartBook managers compare these across suppliers when ordering. */
export function SupplierQuotesSection() {
  const [quotes, setQuotes] = useState<SupplierQuote[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Book[]>([]);
  const [book, setBook] = useState<Book | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setQuotes(await supplierAccountService.listQuotes());
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Không tải được báo giá"));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const search = async () => {
    if (query.trim().length < 2) return;
    try {
      const rows = await supplierAccountService.searchQuoteVariants(query.trim());
      setResults(rows);
      if (rows.length === 0) toast.info("Không tìm thấy sách phù hợp");
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Tìm sách thất bại"));
    }
  };

  const pick = (next: Book) => {
    setBook(next);
    setResults([]);
    setQuery("");
    const existing = quotes.find((q) => q.variant_id === next.variant_id);
    setForm(existing ? {
      unit_cost: String(existing.unit_cost),
      min_order_qty: String(existing.min_order_qty),
      lead_time_days: existing.lead_time_days == null ? "" : String(existing.lead_time_days),
      valid_from: existing.valid_from || "",
      note: existing.note || "",
    } : EMPTY);
  };

  const save = async () => {
    if (!book) return;
    try {
      setSaving(true);
      await supplierAccountService.saveQuote({
        variant_id: book.variant_id,
        unit_cost: Number(form.unit_cost),
        min_order_qty: form.min_order_qty === "" ? null : Number(form.min_order_qty),
        lead_time_days: form.lead_time_days === "" ? null : Number(form.lead_time_days),
        valid_from: form.valid_from || null,
        note: form.note || null,
      });
      toast.success("Đã gửi báo giá cho SmartBook");
      setBook(null);
      setForm(EMPTY);
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Lưu báo giá thất bại"));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (quote: SupplierQuote) => {
    try {
      await supplierAccountService.deleteQuote(quote.variant_id);
      toast.success("Đã xóa báo giá");
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Xóa báo giá thất bại"));
    }
  };

  const label = "mb-1 block text-[12px] text-muted-foreground";
  const set = (key: keyof typeof EMPTY) => (e: ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [key]: e.target.value }));

  return (
    <SupplierSection title="Báo giá của bạn" icon={Tag} description="Đề xuất giá nhập theo từng đầu sách. Quản lý SmartBook so sánh giá các nhà cung cấp khi lập đơn mua; giá chốt vẫn theo hóa đơn của từng đơn.">
      <div className="space-y-3 border-b border-border p-5">
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter") void search(); }}
            placeholder="Tìm sách theo tên hoặc ISBN để báo giá..."
            aria-label="Tìm sách để báo giá"
            className={SUPPLIER_INPUT}
          />
          <Button type="button" variant="outline" onClick={() => void search()} className="gap-2"><Search className="h-3.5 w-3.5" />Tìm sách</Button>
        </div>
        {results.length > 0 ? (
          <ul className="grid gap-2 sm:grid-cols-2">
            {results.map((r) => (
              <li key={r.variant_id}>
                <button type="button" onClick={() => pick(r)} className="w-full rounded-lg border border-border bg-card p-3 text-left text-[13px] hover:border-primary/35 hover:bg-primary/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
                  <span className="block font-medium text-foreground">{r.title}</span>
                  <span className="block font-mono text-[12px] text-muted-foreground">{r.isbn13}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
        {book ? (
          <div className="rounded-xl border border-primary/30 bg-primary/[0.03] p-4">
            <p className="text-[14px] font-semibold text-foreground">{book.title} <span className="font-mono text-[12px] font-normal text-muted-foreground">{book.isbn13}</span></p>
            <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
              <div><label htmlFor="quote-cost" className={label}>Giá báo, đồng/cuốn *</label><input id="quote-cost" type="number" min={1} value={form.unit_cost} onChange={set("unit_cost")} className={SUPPLIER_INPUT} /></div>
              <div><label htmlFor="quote-moq" className={label}>Đặt tối thiểu, cuốn</label><input id="quote-moq" type="number" min={1} value={form.min_order_qty} onChange={set("min_order_qty")} className={SUPPLIER_INPUT} /></div>
              <div><label htmlFor="quote-lead" className={label}>Thời gian giao, ngày</label><input id="quote-lead" type="number" min={0} value={form.lead_time_days} onChange={set("lead_time_days")} className={SUPPLIER_INPUT} /></div>
              <div><label htmlFor="quote-from" className={label}>Hiệu lực từ ngày</label><input id="quote-from" type="date" value={form.valid_from} onChange={set("valid_from")} className={SUPPLIER_INPUT} /></div>
              <div className="col-span-2 md:col-span-4"><label htmlFor="quote-note" className={label}>Ghi chú (chiết khấu, điều kiện)</label><input id="quote-note" maxLength={500} value={form.note} onChange={set("note")} className={SUPPLIER_INPUT} /></div>
            </div>
            <div className="mt-3 flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => { setBook(null); setForm(EMPTY); }} disabled={saving}>Hủy</Button>
              <Button type="button" onClick={() => void save()} loading={saving}>Gửi báo giá</Button>
            </div>
          </div>
        ) : null}
      </div>
      {loading ? (
        <p className="p-5 text-[13px] text-muted-foreground">Đang tải báo giá...</p>
      ) : quotes.length === 0 ? (
        <p className="p-5 text-[13px] text-muted-foreground">Chưa có báo giá nào. Tìm một đầu sách ở trên để gửi giá đầu tiên.</p>
      ) : (
        <div className="max-h-[480px] overflow-auto">
          <table className="w-full text-[13px]">
            <thead className="sticky top-0 bg-card text-left text-[12px] text-muted-foreground">
              <tr><th className="px-5 py-2 font-normal">Sách</th><th className="px-3 py-2 text-right font-normal">Giá báo</th><th className="px-3 py-2 text-right font-normal">Tối thiểu</th><th className="px-3 py-2 text-right font-normal">Giao</th><th className="px-3 py-2 font-normal">Hiệu lực từ</th><th className="px-5 py-2"><span className="sr-only">Thao tác</span></th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {quotes.map((q) => (
                <tr key={q.variant_id}>
                  <td className="px-5 py-2.5"><span className="block font-medium text-foreground">{q.title}</span><span className="font-mono text-[12px] text-muted-foreground">{q.isbn13}</span>{q.note ? <span className="block text-[12px] text-muted-foreground">{q.note}</span> : null}</td>
                  <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatCurrency(q.unit_cost)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{q.min_order_qty}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{q.lead_time_days == null ? "-" : `${q.lead_time_days} ngày`}</td>
                  <td className="px-3 py-2.5 tabular-nums">{q.valid_from ? new Date(`${q.valid_from}T00:00:00`).toLocaleDateString("vi-VN") : "Ngay"}</td>
                  <td className="whitespace-nowrap px-5 py-2.5 text-right">
                    <Button type="button" variant="ghost" size="sm" onClick={() => pick({ variant_id: q.variant_id, title: q.title, isbn13: q.isbn13 })} aria-label={`Sửa báo giá ${q.title}`}><Pencil className="h-3.5 w-3.5" />Sửa</Button>
                    <Button type="button" variant="ghost" size="sm" onClick={() => void remove(q)} aria-label={`Xóa báo giá ${q.title}`} className="text-muted-foreground hover:text-red-700"><Trash2 className="h-3.5 w-3.5" />Xóa</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SupplierSection>
  );
}
