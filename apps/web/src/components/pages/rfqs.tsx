import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router";
import { FileQuestion, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { PageWrapper, FadeItem } from "../motion-utils";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";
import { EmptyState } from "@/components/ui/empty-state";
import { StatusBadge } from "@/components/status-badge";
import { RowsSkeleton } from "@/components/ops/ops-kit";
import { FilterBar } from "@/components/ui/filter-bar";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getApiErrorMessage } from "@/services/api";
import { formatDateTime, RFQ_STATUS_LABEL, RFQ_STATUS_VARIANT, rfqService, type RfqListRow, type RfqStatus } from "@/services/rfq";
import { DateRangeFilter } from "./borrow-shared/date-range-filter";
import { useDateRange } from "./borrow-shared/use-date-range";

export function RfqsPage() {
  const [rows, setRows] = useState<RfqListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<RfqStatus | "ALL">("ALL");
  const dateRange = useDateRange();
  const inDateRange = dateRange.contains;

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setRows(await rfqService.list());
    } catch (error) {
      toast.error(getApiErrorMessage(error, "Không tải được yêu cầu báo giá"));
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const open = rows.filter((r) => r.status === "OPEN").length;
  // shortcut: filters the 100 newest RFQs the API returns; move to query params if that ever cuts history.
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => (status === "ALL" || r.status === status)
      && inDateRange(r.created_at)
      && (!q || [r.rfq_number, r.warehouses?.code, r.warehouses?.name].some((v) => String(v || "").toLowerCase().includes(q))));
  }, [rows, search, status, inDateRange]);

  return (
    <PageWrapper className="space-y-6">
      <FadeItem>
        <PageHeader
          icon={FileQuestion}
          title="Yêu cầu báo giá"
          description={loading ? "Mời nhiều nhà cung cấp báo giá cùng đầu sách rồi chọn giá tốt." : `${rows.length} yêu cầu, ${open} đang mở. Tạo mới từ trang Yêu cầu mua hàng: chọn các đề xuất đã duyệt rồi bấm "Mời báo giá".`}
          actions={(
            <Button type="button" variant="outline" size="sm" onClick={() => void load()} disabled={loading}>
              <RefreshCw className={`h-3.5 w-3.5 motion-reduce:animate-none ${loading ? "animate-spin" : ""}`} /> Làm mới
            </Button>
          )}
        />
      </FadeItem>
      <FadeItem>
        <section aria-label="Danh sách yêu cầu báo giá" className="@container min-w-0 overflow-hidden rounded-2xl border border-border bg-card">
          {rows.length > 0 && (
            <div className="border-b border-border px-4 py-3">
              <FilterBar
                searchValue={search}
                onSearchChange={setSearch}
                searchPlaceholder="Mã yêu cầu hoặc kho"
                showSearchClear
                filters={(
                  <>
                    <Select value={status} onValueChange={(v) => setStatus(v as RfqStatus | "ALL")}>
                      <SelectTrigger size="sm" className="w-[150px]" aria-label="Lọc theo trạng thái">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="ALL">Tất cả trạng thái</SelectItem>
                        {(Object.keys(RFQ_STATUS_LABEL) as RfqStatus[]).map((key) => <SelectItem key={key} value={key}>{RFQ_STATUS_LABEL[key]}</SelectItem>)}
                      </SelectContent>
                    </Select>
                    <DateRangeFilter range={dateRange} label="Ngày tạo" />
                  </>
                )}
              />
            </div>
          )}
          {loading ? <RowsSkeleton rows={4} /> : rows.length === 0 ? (
            <div className="px-5 py-10">
              <EmptyState icon={FileQuestion} variant="no-data" title="Chưa có yêu cầu báo giá" description="Chọn các đề xuất đã duyệt ở trang Yêu cầu mua hàng để mời nhà cung cấp báo giá." className="py-0" />
            </div>
          ) : filtered.length === 0 ? (
            <div className="px-5 py-10">
              <EmptyState variant="no-results" title="Không có yêu cầu báo giá khớp bộ lọc" description="Thử đổi từ khóa hoặc bộ lọc." className="py-0" />
            </div>
          ) : (
            <Table className="table-fixed">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-5 text-[12px] font-normal text-muted-foreground">Yêu cầu</TableHead>
                  <TableHead className="hidden w-[120px] text-[12px] font-normal text-muted-foreground @2xl:table-cell">Kho</TableHead>
                  <TableHead className="hidden w-[150px] text-right text-[12px] font-normal text-muted-foreground @2xl:table-cell">Đã trả lời</TableHead>
                  <TableHead className="w-[140px] pr-5 text-right text-[12px] font-normal text-muted-foreground">Trạng thái</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((r) => (
                  <TableRow key={r.id} className="hover:bg-muted/30">
                    <TableCell className="whitespace-normal py-3.5 pl-5 align-top">
                      <Link to={`/rfqs/${r.id}`} className="font-mono text-[14px] font-semibold text-primary underline-offset-2 hover:underline">{r.rfq_number}</Link>
                      <p className="mt-0.5 text-[13px] text-muted-foreground">{r.item_count} đầu sách, hạn trả lời {formatDateTime(r.response_deadline)}</p>
                      <p className="mt-0.5 text-[12px] text-muted-foreground @2xl:hidden">{r.warehouses?.code}, {r.responded_count}/{r.invited_count} nhà cung cấp đã trả lời</p>
                    </TableCell>
                    <TableCell className="hidden py-3.5 align-top text-[13px] @2xl:table-cell">{r.warehouses?.code}</TableCell>
                    <TableCell className="hidden py-3.5 text-right align-top text-[13px] tabular-nums @2xl:table-cell">{r.responded_count}/{r.invited_count} nhà cung cấp</TableCell>
                    <TableCell className="py-3.5 pr-5 text-right align-top">
                      <StatusBadge label={RFQ_STATUS_LABEL[r.status]} variant={RFQ_STATUS_VARIANT[r.status]} dot />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </section>
      </FadeItem>
    </PageWrapper>
  );
}
