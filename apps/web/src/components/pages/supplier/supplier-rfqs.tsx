import { useCallback, useEffect, useState } from "react";
import { FileQuestion } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/utils";
import { getApiErrorMessage } from "@/services/api";
import { RFQ_INVITE_LABEL, rfqService, type SupplierRfqDetail, type SupplierRfqRow } from "@/services/rfq";
import { SupplierSection } from "./supplier-shell";
import { SUPPLIER_INPUT } from "./supplier-status";

type Line = { unit_cost: string; available_qty: string; lead_time_days: string; valid_until: string; note: string };

const fmt = (value: string) => new Date(value).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

function outcome(row: SupplierRfqRow) {
  if (row.status === "AWARDED") return row.awarded_to_me ? "Được chọn, xem đơn mua ở trên" : "Không được chọn";
  if (row.status === "CANCELLED") return "SmartBook đã hủy";
  if (new Date(row.response_deadline) < new Date()) return "Đã quá hạn";
  return RFQ_INVITE_LABEL[row.invite_status];
}

/** Requests for quotation this supplier was invited to; answers are sealed from other suppliers. */
export function SupplierRfqsSection() {
  const [rows, setRows] = useState<SupplierRfqRow[]>([]);
  const [detail, setDetail] = useState<SupplierRfqDetail | null>(null);
  const [lines, setLines] = useState<Record<string, Line>>({});
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setRows(await rfqService.supplierList());
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Không tải được yêu cầu báo giá"));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const open = async (id: string) => {
    try {
      const data = await rfqService.supplierGet(id);
      setDetail(data);
      setReason("");
      setLines(Object.fromEntries(data.rfq_items.map((item) => {
        const q = item.rfq_quotes[0];
        return [item.id, {
          unit_cost: q ? String(Number(q.unit_cost)) : "",
          available_qty: String(q ? q.available_qty : item.quantity),
          lead_time_days: q?.lead_time_days == null ? "" : String(q.lead_time_days),
          valid_until: q?.valid_until ? q.valid_until.slice(0, 10) : "",
          note: q?.note || "",
        }];
      })));
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Không mở được yêu cầu báo giá"));
    }
  };

  const editable = detail ? detail.status === "OPEN" && new Date(detail.response_deadline) >= new Date() : false;
  const set = (itemId: string, key: keyof Line, value: string) => setLines((current) => ({ ...current, [itemId]: { ...current[itemId], [key]: value } }));

  const submit = async (decline: boolean) => {
    if (!detail) return;
    try {
      setSaving(true);
      if (decline) {
        await rfqService.supplierDecline(detail.id, reason.trim() || undefined);
        toast.success("Đã gửi từ chối báo giá");
      } else {
        // a line without a price is a book this supplier does not quote
        const answer = Object.entries(lines).filter(([, l]) => l.unit_cost.trim() !== "").map(([itemId, l]) => ({
          rfq_item_id: itemId,
          unit_cost: Number(l.unit_cost),
          available_qty: Number(l.available_qty),
          lead_time_days: l.lead_time_days === "" ? null : Number(l.lead_time_days),
          valid_until: l.valid_until || null,
          note: l.note.trim() || null,
        }));
        await rfqService.supplierAnswer(detail.id, answer);
        toast.success("Đã gửi báo giá cho SmartBook");
      }
      await Promise.all([load(), open(detail.id)]);
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Gửi thất bại"));
    } finally {
      setSaving(false);
    }
  };

  const label = "mb-1 block text-[12px] text-muted-foreground";

  return (
    <SupplierSection title="Yêu cầu báo giá" icon={FileQuestion} description="SmartBook mời báo giá cho từng đợt nhập. Mỗi nhà cung cấp chỉ thấy câu trả lời của mình; bạn sửa được đến hạn trả lời.">
      {rows.length === 0 ? (
        <p className="p-5 text-[13px] text-muted-foreground">Chưa có yêu cầu báo giá nào.</p>
      ) : (
        <ul className="divide-y divide-border">
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => void open(row.id)}
                aria-expanded={detail?.id === row.id}
                className={cn("flex w-full flex-wrap items-center justify-between gap-2 px-5 py-3 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary/40", detail?.id === row.id && "bg-primary/[0.04]")}
              >
                <span>
                  <span className="block font-mono text-[14px] font-semibold text-foreground">{row.rfq_number}</span>
                  <span className="block text-[12px] text-muted-foreground">{row.item_count} đầu sách, hạn {fmt(row.response_deadline)}</span>
                </span>
                <span className="text-[13px] text-foreground">{outcome(row)}</span>
              </button>
              {detail?.id === row.id ? (
                <div className="space-y-3 border-t border-border bg-muted/20 p-5">
                  {detail.note ? <p className="text-[13px] text-muted-foreground">Ghi chú của SmartBook: {detail.note}</p> : null}
                  <p className="text-[13px] text-muted-foreground">Giao về kho {detail.warehouses.code} - {detail.warehouses.name}. Để trống giá nếu không cung cấp đầu sách đó.</p>
                  {detail.rfq_items.map((item) => {
                    const l = lines[item.id];
                    return (
                      <fieldset key={item.id} disabled={!editable || saving} className="rounded-xl border border-border bg-card p-3">
                        <legend className="px-1 text-[13px] font-medium text-foreground">
                          {item.book_variants.books.title} <span className="font-mono text-[12px] font-normal text-muted-foreground">{item.book_variants.isbn13}</span> <span className="font-normal text-muted-foreground">cần {item.quantity} cuốn</span>
                          {item.rfq_quotes[0]?.awarded ? <span className="ml-1 font-semibold text-emerald-700 dark:text-emerald-400">được chọn</span> : null}
                        </legend>
                        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
                          <div><label htmlFor={`rfq-cost-${item.id}`} className={label}>Giá, đồng/cuốn</label><input id={`rfq-cost-${item.id}`} type="number" min={1} value={l?.unit_cost ?? ""} onChange={(e) => set(item.id, "unit_cost", e.target.value)} className={SUPPLIER_INPUT} /></div>
                          <div><label htmlFor={`rfq-qty-${item.id}`} className={label}>Cung cấp được, cuốn</label><input id={`rfq-qty-${item.id}`} type="number" min={1} value={l?.available_qty ?? ""} onChange={(e) => set(item.id, "available_qty", e.target.value)} className={SUPPLIER_INPUT} /></div>
                          <div><label htmlFor={`rfq-lead-${item.id}`} className={label}>Giao trong, ngày</label><input id={`rfq-lead-${item.id}`} type="number" min={0} value={l?.lead_time_days ?? ""} onChange={(e) => set(item.id, "lead_time_days", e.target.value)} className={SUPPLIER_INPUT} /></div>
                          <div><label htmlFor={`rfq-valid-${item.id}`} className={label}>Giữ giá đến</label><input id={`rfq-valid-${item.id}`} type="date" value={l?.valid_until ?? ""} onChange={(e) => set(item.id, "valid_until", e.target.value)} className={SUPPLIER_INPUT} /></div>
                          <div className="col-span-2 md:col-span-1"><label htmlFor={`rfq-note-${item.id}`} className={label}>Ghi chú</label><input id={`rfq-note-${item.id}`} maxLength={500} value={l?.note ?? ""} onChange={(e) => set(item.id, "note", e.target.value)} className={SUPPLIER_INPUT} /></div>
                        </div>
                      </fieldset>
                    );
                  })}
                  {editable ? (
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 flex-1 gap-2">
                        <input value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Lý do từ chối (không bắt buộc)" aria-label="Lý do từ chối" className={cn(SUPPLIER_INPUT, "sm:max-w-xs")} />
                        <Button type="button" variant="outline" onClick={() => void submit(true)} disabled={saving}>Từ chối</Button>
                      </div>
                      <Button type="button" onClick={() => void submit(false)} loading={saving} data-testid="rfq-answer-button">Gửi báo giá</Button>
                    </div>
                  ) : (
                    <p className="text-[13px] text-muted-foreground">Yêu cầu đã đóng hoặc quá hạn, không sửa được nữa. Trạng thái của bạn: {RFQ_INVITE_LABEL[detail.invite.status]}.</p>
                  )}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </SupplierSection>
  );
}
