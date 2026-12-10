import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { getApiErrorMessage } from "@/services/api";
import type { PurchaseRequest } from "@/services/purchase-requests";
import { supplierService, type Supplier } from "@/services/supplier";
import { rfqService } from "@/services/rfq";

const INPUT = "h-10 w-full rounded-md border border-input bg-input-background px-3 text-[14px] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-muted/40";

/** datetime-local value (local time) three days from now. */
function defaultDeadline() {
  const d = new Date(Date.now() + 3 * 24 * 3600 * 1000);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/** Invite suppliers to quote the books of some approved purchase requests (one warehouse). */
export function RfqInviteDialog({ requests, suppliers, open, onOpenChange, onCreated }: {
  requests: PurchaseRequest[];
  suppliers: Supplier[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (rfqId: string) => void;
}) {
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [withPrice, setWithPrice] = useState<Set<string>>(new Set());
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const variantKey = requests.map((r) => r.book_variant_id).filter(Boolean).join(",");

  // Suggest the suppliers that already keep a price for these books.
  useEffect(() => {
    if (!open) return;
    setDeadline(defaultDeadline());
    setNote("");
    supplierService.getQuotes(variantKey ? variantKey.split(",") : [])
      .then((rows) => {
        const ids = new Set(rows.map((q) => q.supplier_id));
        setWithPrice(ids);
        setChosen(ids);
      })
      .catch(() => { setWithPrice(new Set()); setChosen(new Set()); });
  }, [open, variantKey]);

  const toggle = (id: string) => setChosen((current) => {
    const next = new Set(current);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const warehouses = new Set(requests.map((r) => r.warehouse_id));
  const problem = requests.length === 0 ? "Chưa chọn đề xuất nào"
    : warehouses.size > 1 ? "Các đề xuất phải cùng một kho"
      : chosen.size === 0 ? "Chọn ít nhất một nhà cung cấp" : null;

  const submit = async () => {
    try {
      setSaving(true);
      const created = await rfqService.create({
        purchase_request_ids: requests.map((r) => r.id),
        supplier_ids: [...chosen],
        response_deadline: new Date(deadline).toISOString(),
        note: note.trim() || null,
      });
      toast.success(`Đã gửi yêu cầu báo giá ${created.rfq_number}`);
      onCreated(created.id);
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Tạo yêu cầu báo giá thất bại"));
    } finally {
      setSaving(false);
    }
  };

  const sorted = [...suppliers].sort((a, b) => Number(withPrice.has(b.id)) - Number(withPrice.has(a.id)) || a.name.localeCompare(b.name, "vi"));

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Mời nhà cung cấp báo giá</DialogTitle>
          <DialogDescription>
            {requests.length} đầu sách. Mỗi nhà cung cấp được mời nhận email và thấy yêu cầu trong cổng nhà cung cấp; họ không thấy giá của nhau.
          </DialogDescription>
        </DialogHeader>
        <div className="min-w-0 space-y-4">
          <ul className="max-h-32 space-y-1 overflow-y-auto text-[13px]">
            {requests.map((r) => (
              <li key={r.id} className="flex justify-between gap-3">
                <span className="min-w-0 truncate text-foreground">{r.book_variants?.books?.title || r.book_title_hint}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">{r.quantity_requested} cuốn</span>
              </li>
            ))}
          </ul>
          <fieldset>
            <legend className="mb-1.5 text-[13px] font-medium text-foreground">Nhà cung cấp được mời</legend>
            <div className="max-h-52 space-y-1 overflow-y-auto rounded-md border border-border p-2">
              {sorted.map((s) => (
                <label key={s.id} className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-[13px] hover:bg-muted/50">
                  <input type="checkbox" checked={chosen.has(s.id)} onChange={() => toggle(s.id)} className="h-4 w-4 accent-primary" />
                  <span className="min-w-0 flex-1 truncate text-foreground">{s.name}</span>
                  {withPrice.has(s.id) ? <span className="shrink-0 text-[12px] text-muted-foreground">có bảng giá</span> : null}
                  {!s.email ? <span className="shrink-0 text-[12px] text-amber-700 dark:text-amber-300">chưa có email</span> : null}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="rfq-deadline" className="text-[13px] font-medium text-foreground">Hạn trả lời</label>
              <input id="rfq-deadline" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} className={INPUT} />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rfq-note" className="text-[13px] font-medium text-foreground">Ghi chú cho nhà cung cấp</label>
              <input id="rfq-note" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="Không bắt buộc" className={INPUT} />
            </div>
          </div>
          {problem ? <p className="text-[12px] text-amber-700 dark:text-amber-300">{problem}</p> : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Hủy</Button>
          <Button type="button" onClick={() => void submit()} loading={saving} disabled={Boolean(problem) || !deadline} data-testid="rfq-send-button">
            Gửi yêu cầu báo giá
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
