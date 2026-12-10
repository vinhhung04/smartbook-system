import { useCallback, useEffect, useState } from "react";
import { Link, NavLink, useParams } from "react-router";
import { ArrowLeft, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/status-badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { LoadingOverlay } from "@/components/ui/loading-state";
import { cn } from "@/components/ui/utils";
import { getApiErrorMessage } from "@/services/api";
import { formatDateTime, RFQ_INVITE_LABEL, RFQ_STATUS_LABEL, RFQ_STATUS_VARIANT, rfqService, type RfqDetail } from "@/services/rfq";
import { formatCurrency } from "./goods-receipt-format";

const NONE = "";

function toLocalInput(value: string) {
  const d = new Date(value);
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
}

/** Compare the sealed answers per book and turn the chosen quotes into purchase orders. */
export function RfqDetailPage() {
  const { id = "" } = useParams();
  const [rfq, setRfq] = useState<RfqDetail | null>(null);
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [deadline, setDeadline] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(false);

  const load = useCallback(async () => {
    try {
      const data = await rfqService.get(id);
      setRfq(data);
      setDeadline(toLocalInput(data.response_deadline));
      // preselect the cheapest quote that covers the requested quantity, else the cheapest
      setChoice(Object.fromEntries(data.rfq_items.map((item) => {
        const quotes = [...item.rfq_quotes].sort((a, b) => Number(a.unit_cost) - Number(b.unit_cost));
        const best = quotes.find((q) => q.available_qty >= item.quantity) || quotes[0];
        const awarded = item.rfq_quotes.find((q) => q.awarded);
        return [item.id, (awarded || best)?.supplier_id || NONE];
      })));
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Không tải được yêu cầu báo giá"));
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  if (!rfq) return <div className="mx-auto max-w-7xl p-5 sm:p-6 lg:p-8"><LoadingOverlay /></div>;

  const isOpen = rfq.status === "OPEN";
  const late = new Date(rfq.response_deadline) < new Date();
  const invites = rfq.rfq_suppliers;
  const responded = invites.filter((i) => i.status === "RESPONDED").length;
  const awards = rfq.rfq_items.filter((item) => choice[item.id]).map((item) => ({ rfq_item_id: item.id, supplier_id: choice[item.id] }));
  const total = rfq.rfq_items.reduce((sum, item) => {
    const q = item.rfq_quotes.find((x) => x.supplier_id === choice[item.id]);
    return sum + (q ? Number(q.unit_cost) * item.quantity : 0);
  }, 0);
  const standing = (supplierId: string, variantId: string) => rfq.standing_prices.find((p) => p.supplier_id === supplierId && p.variant_id === variantId)?.default_cost;

  const run = async (action: () => Promise<void>) => {
    try {
      setBusy(true);
      await action();
      await load();
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Thao tác thất bại"));
    } finally {
      setBusy(false);
    }
  };

  const award = () => run(async () => {
    const result = await rfqService.award(rfq.id, awards);
    toast.success(`Đã tạo ${result.orders.length} đơn mua nháp: ${result.orders.map((o) => o.po_number).join(", ")}`);
  });

  return (
    <div className="mx-auto max-w-7xl space-y-5 p-5 sm:p-6 lg:p-8">
      <div>
        <NavLink to="/rfqs" className="inline-flex items-center gap-1.5 rounded-md text-[13px] text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40">
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />Yêu cầu báo giá
        </NavLink>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-[26px] font-semibold tracking-tight text-foreground">{rfq.rfq_number}</h1>
          <StatusBadge label={RFQ_STATUS_LABEL[rfq.status]} variant={RFQ_STATUS_VARIANT[rfq.status]} dot />
          <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={busy} className="ml-auto gap-1.5"><RefreshCw className="h-3.5 w-3.5" />Làm mới</Button>
        </div>
        <p className="mt-1 text-[14px] text-muted-foreground">
          Kho {rfq.warehouses.code}, {rfq.rfq_items.length} đầu sách, {responded}/{invites.length} nhà cung cấp đã báo giá. Hạn trả lời {formatDateTime(rfq.response_deadline)}{isOpen && late ? " (đã quá hạn, nhà cung cấp không sửa được nữa)" : ""}.
        </p>
        {rfq.note ? <p className="mt-1 text-[13px] text-muted-foreground">Ghi chú: {rfq.note}</p> : null}
      </div>

      <section aria-label="So sánh báo giá" className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-[13px]">
            <thead>
              <tr className="border-b border-border align-bottom">
                <th scope="col" className="w-[260px] px-4 py-3 text-left text-[12px] font-normal text-muted-foreground">Đầu sách</th>
                {invites.map((inv) => (
                  <th key={inv.id} scope="col" className="min-w-[170px] px-3 py-3 text-left font-normal">
                    <span className="block font-semibold text-foreground">{inv.suppliers.name}</span>
                    <span className={cn("block text-[12px]", inv.status === "DECLINED" ? "text-red-700 dark:text-red-400" : "text-muted-foreground")}>
                      {RFQ_INVITE_LABEL[inv.status]}{inv.decline_reason ? `: ${inv.decline_reason}` : ""}
                    </span>
                    {inv.email_error ? <span className="block text-[12px] text-amber-700 dark:text-amber-300" title={inv.email_error}>Email chưa gửi được</span> : null}
                  </th>
                ))}
                {isOpen ? <th scope="col" className="w-[90px] px-3 py-3 text-left text-[12px] font-normal text-muted-foreground">Không đặt</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rfq.rfq_items.map((item) => {
                const cheapest = Math.min(...item.rfq_quotes.map((q) => Number(q.unit_cost)));
                return (
                  <tr key={item.id} className="align-top">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      <span className="block font-medium text-foreground">{item.book_variants.books.title}</span>
                      <span className="block font-mono text-[12px] text-muted-foreground">{item.book_variants.isbn13}</span>
                      <span className="block text-[12px] text-muted-foreground">Cần {item.quantity} cuốn{item.purchase_requests ? `, từ ${item.purchase_requests.request_number}` : ""}</span>
                      {item.purchase_orders ? (
                        <Link to={`/purchase-orders/${item.purchase_orders.id}`} className="font-mono text-[12px] text-primary hover:underline">{item.purchase_orders.po_number}</Link>
                      ) : null}
                    </th>
                    {invites.map((inv) => {
                      const q = item.rfq_quotes.find((x) => x.supplier_id === inv.supplier_id);
                      const ref = standing(inv.supplier_id, item.variant_id);
                      const chosen = choice[item.id] === inv.supplier_id;
                      return (
                        <td key={inv.id} className={cn("px-3 py-3", chosen && "bg-primary/[0.06]", q?.awarded && "bg-emerald-50 dark:bg-emerald-500/10")}>
                          {q ? (
                            <label className={cn("flex gap-2", isOpen && "cursor-pointer")}>
                              {isOpen ? <input type="radio" name={`award-${item.id}`} checked={chosen} onChange={() => setChoice((c) => ({ ...c, [item.id]: inv.supplier_id }))} className="mt-0.5 h-4 w-4 accent-primary" aria-label={`Chọn ${inv.suppliers.name} cho ${item.book_variants.books.title}`} /> : null}
                              <span>
                                <span className="block font-mono font-semibold tabular-nums text-foreground">{formatCurrency(Number(q.unit_cost))}</span>
                                {Number(q.unit_cost) === cheapest && item.rfq_quotes.length > 1 ? <span className="block text-[12px] text-emerald-700 dark:text-emerald-400">rẻ nhất</span> : null}
                                {q.awarded ? <span className="block text-[12px] font-medium text-emerald-700 dark:text-emerald-400">được chọn</span> : null}
                                <span className={cn("block text-[12px]", q.available_qty < item.quantity ? "text-amber-700 dark:text-amber-300" : "text-muted-foreground")}>có {q.available_qty} cuốn</span>
                                <span className="block text-[12px] text-muted-foreground">
                                  {q.lead_time_days != null ? `giao ${q.lead_time_days} ngày` : "chưa rõ ngày giao"}
                                  {q.valid_until ? `, giá đến ${new Date(`${q.valid_until.slice(0, 10)}T00:00:00`).toLocaleDateString("vi-VN")}` : ""}
                                </span>
                                {q.note ? <span className="block max-w-[200px] text-[12px] text-muted-foreground">{q.note}</span> : null}
                              </span>
                            </label>
                          ) : (
                            <span className="text-[12px] text-muted-foreground">Chưa báo giá</span>
                          )}
                          {ref != null ? <span className="mt-1 block text-[11px] text-muted-foreground">Bảng giá: {formatCurrency(ref)}</span> : null}
                        </td>
                      );
                    })}
                    {isOpen ? (
                      <td className="px-3 py-3">
                        <input type="radio" name={`award-${item.id}`} checked={!choice[item.id]} onChange={() => setChoice((c) => ({ ...c, [item.id]: NONE }))} className="h-4 w-4 accent-primary" aria-label={`Không đặt ${item.book_variants.books.title}`} />
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {isOpen ? (
          <div className="flex flex-col gap-3 border-t border-border px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-[13px] text-muted-foreground">
              Chọn {awards.length}/{rfq.rfq_items.length} đầu sách, ước tính <span className="font-mono tabular-nums text-foreground">{formatCurrency(total)}</span>. Mỗi nhà cung cấp được chọn có một đơn mua nháp; giá chốt vẫn theo hóa đơn của họ. Đầu sách không đặt thì đề xuất quay về trạng thái đã duyệt.
            </p>
            <Button type="button" onClick={() => void award()} loading={busy} disabled={awards.length === 0} data-testid="rfq-award-button" className="shrink-0">Tạo đơn mua</Button>
          </div>
        ) : null}
      </section>

      {isOpen ? (
        <section aria-label="Hạn trả lời" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="rfq-extend" className="mb-1 block text-[13px] font-medium text-foreground">Gia hạn trả lời</label>
              <input id="rfq-extend" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} className="h-9 rounded-md border border-input bg-input-background px-3 text-[13px] outline-none focus-visible:ring-2 focus-visible:ring-ring/50 dark:bg-muted/40" />
            </div>
            <Button type="button" variant="outline" size="sm" disabled={busy || !deadline} onClick={() => void run(async () => { await rfqService.extend(rfq.id, new Date(deadline).toISOString()); toast.success("Đã gia hạn"); })}>Lưu hạn mới</Button>
          </div>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setConfirmCancel(true)} className="text-muted-foreground hover:text-red-700">Hủy yêu cầu báo giá</Button>
        </section>
      ) : null}

      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Hủy yêu cầu báo giá?"
        description="Nhà cung cấp không trả lời được nữa. Các đề xuất nhập vẫn ở trạng thái đã duyệt, có thể chuyển thành đơn mua hoặc mời báo giá lại."
        variant="destructive"
        confirmLabel="Hủy yêu cầu"
        loading={busy}
        onConfirm={() => { setConfirmCancel(false); void run(async () => { await rfqService.cancel(rfq.id); toast.success("Đã hủy yêu cầu báo giá"); }); }}
      />
    </div>
  );
}
