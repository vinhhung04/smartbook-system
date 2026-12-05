import { useCallback, useEffect, useState, useMemo, type ReactNode } from 'react';
import {
  AlertTriangle, ArrowDownRight, ArrowUpRight, BarChart3, FileSpreadsheet, FileText, Minus, RefreshCw,
} from 'lucide-react';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, ReferenceLine,
} from 'recharts';
import { PageWrapper, FadeItem } from '../motion-utils';
import { PageHeader } from '@/components/ui/page-header';
import { Button } from '@/components/ui/button';
import { SegmentedControl } from '@/components/ui/segmented-control';
import { EmptyState } from '@/components/ui/empty-state';
import { FilterBar } from '@/components/ui/filter-bar';
import { StatusBadge } from '@/components/ui/status-badge';
import { Skeleton } from '@/components/ui/loading-state';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination';
import { getPaginationRange } from '@/lib/pagination';
import { cn } from '@/components/ui/utils';
import { getBorrowLabel, getStatusVariant } from '@/lib/status-registry';
import { borrowService, type LoanReportExportRow, type FineReportExportRow, type ReportListParams } from '@/services/borrow';
import { bookService } from '@/services/book';
import { getApiErrorMessage } from '@/services/api';
import { authService } from '@/services/auth';
import { canAccess, hasAnyPermission, ROUTE_ACCESS } from '@/lib/rbac';
import { getBorrowReport, getStockFlowReport, getWarehouseOptions } from '@/services/analytics';
import { collectReportRows, reportDay, reportPeriod } from './reports-analytics';
import { WarehouseFilter } from '@/components/analytics/warehouse-filter';
import { useWarehouseFilter } from '@/hooks/useWarehouseFilter';
import { exportToCsv, exportToPdf, exportSummaryReport, type ExportColumn } from '@/lib/export-utils';
import { toast } from 'sonner';

type DateRange = '7d' | '30d' | '90d' | 'all';

const DATE_RANGE_OPTIONS: { value: DateRange; label: string }[] = [
  { value: '7d', label: '7 ngày' },
  { value: '30d', label: '30 ngày' },
  { value: '90d', label: '90 ngày' },
  { value: 'all', label: 'Tất cả' },
];

const RANGE_DAYS: Record<Exclude<DateRange, 'all'>, number> = { '7d': 7, '30d': 30, '90d': 90 };

const LOAN_STATUS_LABELS: Record<string, string> = {
  RESERVED: 'Đã đặt trước',
  BORROWED: 'Đang mượn',
  RETURNED: 'Đã trả',
  OVERDUE: 'Quá hạn',
  LOST: 'Mất sách',
  DAMAGED: 'Hư hỏng',
  CANCELLED: 'Đã hủy',
};

const FINE_STATUS_LABELS: Record<string, string> = {
  UNPAID: 'Chưa trả',
  PARTIALLY_PAID: 'Trả một phần',
  PAID: 'Đã trả',
  WAIVED: 'Đã miễn',
};

// Owed money in red/amber, settled in the brand hue, waived in slate.
const FINE_STATUS_COLORS: Record<string, string> = {
  UNPAID: '#b91c1c',
  PARTIALLY_PAID: '#b45309',
  PAID: 'var(--primary)',
  WAIVED: '#94a3b8',
};
const FINE_STATUS_ORDER = ['UNPAID', 'PARTIALLY_PAID', 'PAID', 'WAIVED'];

const LOAN_COLOR = 'var(--primary)';
const INBOUND_COLOR = 'var(--primary)';
const OUTBOUND_COLOR = '#94a3b8';
const GRID_STROKE = 'rgba(148, 163, 184, 0.22)';

const TABLE_PAGE_SIZE = 10;
const DAY_MS = 86_400_000;

function formatCompactCurrency(value: number): string {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', notation: 'compact', maximumFractionDigits: 1 }).format(value);
}

function formatCurrency(value: number): string {
  return `${Math.round(value).toLocaleString('vi-VN')} ₫`;
}

function formatShare(part: number, total: number): string {
  if (!total || part <= 0) return '0%';
  const pct = (part / total) * 100;
  return pct < 1 ? '<1%' : `${Math.round(pct)}%`;
}

const exportDay = (value?: string | null) => (value ? reportDay(value).split('-').reverse().join('/') : '');

function formatAxisDate(value: string): string {
  const d = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
}

function formatCellDate(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN');
}

function buildBuckets(startDay: string, endDay: string): { keys: string[]; bucketOf: (day: string) => string; unit: 'day' | 'week' } {
  const end = Date.parse(endDay + 'T00:00:00Z');
  const first = Date.parse(startDay + 'T00:00:00Z');
  const spanDays = Math.max(1, Math.round((end - first) / DAY_MS) + 1);
  const unit = spanDays > 92 ? 'week' : 'day';
  const step = unit === 'week' ? 7 : 1;
  const keys: string[] = [];
  for (let t = first; t <= end; t += step * DAY_MS) keys.push(new Date(t).toISOString().slice(0, 10));
  const bucketOf = (day: string) => {
    if (unit === 'day') return day;
    const offset = Math.floor((Date.parse(`${day}T00:00:00Z`) - first) / (7 * DAY_MS));
    return keys[Math.min(keys.length - 1, Math.max(0, offset))];
  };
  return { keys, bucketOf, unit };
}

const EMPTY_ROWS: never[] = [];
const EMPTY_TOTALS = { total: 0, returned: 0, overdue: 0, fineAmount: 0, settledAmount: 0, outstanding: 0 };

function useReportRequest<T>(load: () => Promise<T>, enabled = true) {
  const [result, setResult] = useState<{ load: typeof load; data?: T; error?: string }>();
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void load().then(
      (data) => { if (!cancelled) setResult({ load, data }); },
      (error) => { if (!cancelled) setResult({ load, error: getApiErrorMessage(error, 'Vui lòng thử lại.') }); },
    );
    return () => { cancelled = true; };
  }, [enabled, load]);
  const current = enabled && result?.load === load ? result : undefined;
  return { data: current?.data, error: current?.error, loading: enabled && !current };
}

function useReportSearch(value: string) {
  const [term, setTerm] = useState('');
  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(value.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [value]);
  return term;
}

function useReportPage(scope: string) {
  const [page, setPage] = useState({ scope, value: 1 });
  return [page.scope === scope ? page.value : 1, (value: number) => setPage({ scope, value })] as const;
}

type Delta = { text: string; direction: 'up' | 'down' | 'flat'; good: boolean | null };

function percentDelta(current: number, previous: number, higherIsGood: boolean): Delta | null {
  if (previous === 0) return current === 0 ? { text: 'Không đổi', direction: 'flat', good: null } : null;
  const change = ((current - previous) / previous) * 100;
  if (Math.abs(change) < 0.5) return { text: 'Không đổi', direction: 'flat', good: null };
  const up = change > 0;
  return { text: `${up ? '+' : '−'}${Math.abs(change).toFixed(Math.abs(change) < 10 ? 1 : 0)}%`, direction: up ? 'up' : 'down', good: up === higherIsGood };
}

function pointDelta(current: number, previous: number, higherIsGood: boolean): Delta {
  const change = current - previous;
  if (Math.abs(change) < 0.5) return { text: 'Không đổi', direction: 'flat', good: null };
  const up = change > 0;
  return { text: `${up ? '+' : '−'}${Math.abs(change).toFixed(0)} điểm`, direction: up ? 'up' : 'down', good: up === higherIsGood };
}

function Metric({ label, value, detail, delta, compareLabel }: {
  label: string;
  value: string;
  detail?: ReactNode;
  delta?: Delta | null;
  compareLabel?: string;
}) {
  const Icon = delta?.direction === 'up' ? ArrowUpRight : delta?.direction === 'down' ? ArrowDownRight : Minus;
  return (
    <div className="min-w-0 px-5 py-4">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      <dd className="mt-1.5 font-display text-[30px] font-semibold leading-none tracking-tight text-foreground">{value}</dd>
      {delta ? (
        <p className="mt-2 flex items-center gap-1 text-[12px]">
          <span className={cn(
            'inline-flex items-center gap-0.5 font-semibold',
            delta.good === null ? 'text-muted-foreground' : delta.good ? 'text-primary' : 'text-red-700 dark:text-red-400',
          )}>
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {delta.text}
          </span>
          <span className="text-muted-foreground">{compareLabel}</span>
        </p>
      ) : null}
      {detail ? <p className="mt-1 text-[12px] leading-5 text-muted-foreground">{detail}</p> : null}
    </div>
  );
}

function Panel({ title, summary, legend, className, children }: {
  title: string;
  summary?: ReactNode;
  legend?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cn('min-w-0 rounded-2xl border border-border bg-card p-5', className)}>
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <h3 className="font-display text-[17px] font-semibold tracking-tight text-foreground">{title}</h3>
          {summary ? <p className="mt-1 text-[13px] text-muted-foreground">{summary}</p> : null}
        </div>
        {legend}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function LegendItem({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
      <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: color }} aria-hidden="true" />
      {label}
    </span>
  );
}

function ChartTooltip({ active, payload, label, unit }: {
  active?: boolean;
  payload?: { name?: string; value?: number; color?: string }[];
  label?: string;
  unit: 'day' | 'week';
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-[12px] shadow-[0_6px_16px_-6px_rgba(15,23,42,0.25)]">
      <p className="mb-1 font-medium text-foreground">{unit === 'week' ? `Tuần từ ${formatAxisDate(label || '')}` : formatAxisDate(label || '')}</p>
      {payload.map((entry) => (
        <p key={entry.name} className="flex items-center justify-between gap-4 text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: entry.color }} aria-hidden="true" />
            {entry.name}
          </span>
          <span className="font-semibold tabular-nums text-foreground">{Math.abs(Number(entry.value || 0)).toLocaleString('vi-VN')}</span>
        </p>
      ))}
    </div>
  );
}

const axisTick = { fontSize: 11, fill: '#94a3b8' };

export function ReportsPage() {
  const [range, setRange] = useState<DateRange>('30d');
  const [detailTab, setDetailTab] = useState<'loans' | 'fines'>('loans');
  const [loanQuery, setLoanQuery] = useState('');
  const [fineQuery, setFineQuery] = useState('');
  const [asOf, setAsOf] = useState(() => new Date());
  const [exporting, setExporting] = useState(false);
  const { warehouses, warehouseId, setWarehouseId, selected: selectedWarehouse } = useWarehouseFilter(getWarehouseOptions);
  const user = authService.getCurrentUser();
  const canReadDetails = canAccess(user, ROUTE_ACCESS.borrowRead);
  const borrowDenied = !canReadDetails && !hasAnyPermission(user, ['analytics.borrow.read']);
  const days = range === 'all' ? null : RANGE_DAYS[range];
  const bounds = useMemo(() => reportPeriod(days, asOf), [days, asOf]);
  const dayEnd = reportDay(new Date(Date.parse(bounds.to) - DAY_MS));
  const period = bounds.from;
  const periodLabel = period ? `${reportDay(period).split('-').reverse().join('/')} – ${dayEnd.split('-').reverse().join('/')}` : 'Toàn bộ dữ liệu';
  const compareLabel = days ? `so với ${days} ngày trước` : undefined;
  const scopeParams = useMemo<ReportListParams>(() => ({
    from: bounds.from,
    to: bounds.to,
    warehouseId: warehouseId || undefined,
  }), [bounds, warehouseId]);

  const fetchSummary = useCallback(() => getBorrowReport({ ...scopeParams, previousFrom: bounds.previousFrom }), [scopeParams, bounds]);
  const report = useReportRequest(fetchSummary, !borrowDenied);
  const fetchWarehouse = useCallback(async () => {
    const [books, movements] = await Promise.allSettled([
      bookService.getAll(),
      getStockFlowReport(scopeParams),
    ]);
    if (movements.status === 'rejected') throw movements.reason;
    return {
      bookCount: books.status === 'fulfilled' && Array.isArray(books.value) ? books.value.length : undefined,
      movements: movements.value,
    };
  }, [scopeParams]);
  const warehouse = useReportRequest(fetchWarehouse);
  const bookCount = warehouse.data?.bookCount;
  const movements = warehouse.data?.movements ?? EMPTY_ROWS;

  const loanTerm = useReportSearch(loanQuery);
  const fineTerm = useReportSearch(fineQuery);
  const [loansCurrentPage, setLoansPage] = useReportPage(JSON.stringify([range, warehouseId, loanTerm]));
  const [finesCurrentPage, setFinesPage] = useReportPage(JSON.stringify([range, warehouseId, fineTerm]));
  const fetchLoans = useCallback(() => borrowService.getLoans({
    ...scopeParams, page: loansCurrentPage, pageSize: TABLE_PAGE_SIZE, q: loanTerm || undefined,
  }), [scopeParams, loansCurrentPage, loanTerm]);
  const fetchFines = useCallback(() => borrowService.getFines({
    ...scopeParams, page: finesCurrentPage, pageSize: TABLE_PAGE_SIZE, q: fineTerm || undefined,
  }), [scopeParams, finesCurrentPage, fineTerm]);
  const loanRequest = useReportRequest(fetchLoans, canReadDetails);
  const fineRequest = useReportRequest(fetchFines, canReadDetails);
  const pagedLoans = loanRequest.data?.data ?? EMPTY_ROWS;
  const pagedFines = fineRequest.data?.data ?? EMPTY_ROWS;
  const loanTotal = loanRequest.data?.meta.total;
  const fineTotal = fineRequest.data?.meta.total;
  const loansTotalPages = loanRequest.data?.meta.totalPages ?? 1;
  const finesTotalPages = fineRequest.data?.meta.totalPages ?? 1;

  const current = report.data?.current ?? EMPTY_TOTALS;
  const previous = report.data?.previous;
  const returnRate = current.total ? 100 * current.returned / current.total : 0;
  const previousReturnRate = previous?.total ? 100 * previous.returned / previous.total : 0;
  const loanDays = report.data?.trend ?? EMPTY_ROWS;

  const buckets = useMemo(() => {
    if (period) return buildBuckets(reportDay(period), dayEnd);
    const dates = [...loanDays.map((row) => row.day), ...movements.map((movement) => movement.day)].sort();
    return buildBuckets(dates[0] || dayEnd, dayEnd);
  }, [period, dayEnd, loanDays, movements]);

  const borrowTrend = useMemo(() => {
    const counts = new Map(buckets.keys.map((k) => [k, 0]));
    let total = 0;
    for (const { day, count } of loanDays) {
      const key = buckets.bucketOf(day);
      if (counts.has(key)) { counts.set(key, (counts.get(key) || 0) + count); total += count; }
    }
    const data = buckets.keys.map((date) => ({ date, count: counts.get(date) || 0 }));
    const peak = data.reduce((best, row) => (row.count > best.count ? row : best), { date: '', count: 0 });
    const average = data.length ? total / data.length : 0;
    return { data, peak, average, total };
  }, [buckets, loanDays]);

  const movementTrend = useMemo(() => {
    const inMap = new Map(buckets.keys.map((k) => [k, 0]));
    const outMap = new Map(buckets.keys.map((k) => [k, 0]));
    let totalIn = 0;
    let totalOut = 0;
    for (const movement of movements) {
      const key = buckets.bucketOf(movement.day);
      if (!inMap.has(key)) continue;
      inMap.set(key, (inMap.get(key) || 0) + movement.inbound);
      outMap.set(key, (outMap.get(key) || 0) + movement.outbound);
      totalIn += movement.inbound;
      totalOut += movement.outbound;
    }
    const data = buckets.keys.map((date) => ({ date, inbound: inMap.get(date) || 0, outbound: -(outMap.get(date) || 0) }));
    return { data, totalIn, totalOut, hasAny: totalIn + totalOut > 0 };
  }, [buckets, movements]);

  const fineBreakdown = useMemo(() => {
    const byStatus = new Map((report.data?.fines ?? []).map((row) => [row.status, row]));
    const rows = [...new Set([...FINE_STATUS_ORDER, ...byStatus.keys()])].flatMap((status) => {
      const row = byStatus.get(status);
      return row ? [row] : [];
    });
    return { rows, total: current.fineAmount };
  }, [report.data, current.fineAmount]);
  const topBooks = report.data?.top ?? EMPTY_ROWS;

  const loanColumns: ExportColumn[] = [
    { header: 'Mã phiếu', key: 'loan_number', width: 18 },
    { header: 'Khách hàng', key: 'customer_name', width: 22 },
    { header: 'Ngày mượn', key: 'borrow_date', width: 14 },
    { header: 'Hạn trả', key: 'due_date', width: 14 },
    { header: 'Trạng thái', key: 'status', width: 12 },
    { header: 'Số lượng', key: 'total_items', width: 10 },
  ];

  const fineColumns: ExportColumn[] = [
    { header: 'Khách hàng', key: 'customer_name', width: 22 },
    { header: 'Loại phạt', key: 'fine_type', width: 16 },
    { header: 'Số tiền (VNĐ)', key: 'amount', width: 14 },
    { header: 'Trạng thái', key: 'status', width: 12 },
    { header: 'Ngày phạt', key: 'issued_at', width: 14 },
  ];

  const prepareLoanExportData = (data: LoanReportExportRow[]) =>
    data.map((l) => ({
      loan_number: l.loan_number,
      customer_name: l.customers?.full_name || l.customer_id,
      borrow_date: exportDay(l.borrow_date),
      due_date: exportDay(l.due_date),
      status: LOAN_STATUS_LABELS[l.status] || l.status,
      total_items: l.total_items,
    }));

  // PDF prints the amount formatted; CSV keeps the bare number so it can be summed.
  const prepareFineExportData = (data: FineReportExportRow[], format: 'csv' | 'pdf') =>
    data.map((f) => ({
      customer_name: f.customers?.full_name || f.customer_id,
      fine_type: getBorrowLabel('fineType', f.fine_type),
      amount: format === 'pdf' ? Number(f.amount).toLocaleString('vi-VN') : Number(f.amount),
      status: FINE_STATUS_LABELS[f.status] || f.status,
      issued_at: exportDay(f.issued_at),
    }));

  const runExport = async (save: () => Promise<void>) => {
    setExporting(true);
    try {
      await save();
      toast.success('Đã xuất báo cáo');
    } catch (error) {
      toast.error('Không xuất được báo cáo: ' + getApiErrorMessage(error, 'Vui lòng thử lại.'));
    } finally {
      setExporting(false);
    }
  };

  const exportLoanRows = (q?: string) => collectReportRows((cursor) => borrowService.getLoanExportPage({ ...scopeParams, q, cursor }));
  const exportFineRows = (q?: string) => collectReportRows((cursor) => borrowService.getFineExportPage({ ...scopeParams, q, cursor }));

  const exportDetails = (format: 'csv' | 'pdf') => runExport(async () => {
    const isLoan = detailTab === 'loans';
    const rows = isLoan
      ? prepareLoanExportData(await exportLoanRows(loanQuery.trim() || undefined))
      : prepareFineExportData(await exportFineRows(fineQuery.trim() || undefined), format);
    const columns = isLoan ? loanColumns : fineColumns;
    const filename = `bao-cao-${isLoan ? 'muon-tra' : 'phat'}-${range}`;
    if (format === 'csv') exportToCsv(rows, columns, filename);
    else await exportToPdf(rows, columns, isLoan ? 'Báo cáo Mượn/Trả Sách' : 'Báo cáo Phạt', filename);
  });

  const handleExportSummaryReport = () => runExport(async () => {
    const [loanRows, fineRows] = canReadDetails
      ? await Promise.all([exportLoanRows(), exportFineRows()])
      : [[], []];
    await exportSummaryReport({
      title: 'Báo cáo Tổng hợp Thư viện SmartBook',
      dateRange: `Khoảng thời gian: ${periodLabel}${selectedWarehouse ? ` · kho ${selectedWarehouse.name}` : ''}`,
      kpis: [
        { label: 'Tổng đầu sách', value: bookCount ?? '—' },
        ...(report.data ? [
          { label: 'Phiếu mượn', value: current.total },
          { label: 'Đã trả', value: current.returned },
          { label: 'Quá hạn', value: current.overdue },
          { label: 'Tiền phạt phát sinh', value: formatCurrency(current.fineAmount) },
          { label: 'Còn phải thu', value: formatCurrency(current.outstanding) },
        ] : []),
        { label: 'Biến động kho', value: movements.reduce((count, movement) => count + movement.count, 0) },
      ],
      sections: canReadDetails ? [
        { title: 'Phiếu mượn trong kỳ', columns: loanColumns, data: prepareLoanExportData(loanRows) },
        { title: 'Khoản phạt trong kỳ', columns: fineColumns, data: prepareFineExportData(fineRows, 'pdf') },
      ] : [],
    });
  });

  const renderTablePagination = (currentPage: number, totalPages: number, onChange: (page: number) => void) => {
    if (totalPages <= 1) return null;
    return (
      <div className="flex justify-end border-t border-border px-5 py-3">
        <Pagination className="mx-0 w-auto justify-end">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious
                href="#"
                aria-disabled={currentPage === 1}
                tabIndex={currentPage === 1 ? -1 : undefined}
                onClick={(event) => { event.preventDefault(); onChange(Math.max(1, currentPage - 1)); }}
                className={cn('cursor-pointer', currentPage === 1 && 'pointer-events-none opacity-50')}
              />
            </PaginationItem>
            {getPaginationRange(currentPage, totalPages).map((item, i) => (
              <PaginationItem key={typeof item === 'number' ? item : `${item}-${i}`}>
                {typeof item === 'number' ? (
                  <PaginationLink
                    href="#"
                    isActive={item === currentPage}
                    onClick={(event) => { event.preventDefault(); onChange(item); }}
                    className="cursor-pointer"
                  >
                    {item}
                  </PaginationLink>
                ) : (
                  <PaginationEllipsis />
                )}
              </PaginationItem>
            ))}
            <PaginationItem>
              <PaginationNext
                href="#"
                aria-disabled={currentPage === totalPages}
                tabIndex={currentPage === totalPages ? -1 : undefined}
                onClick={(event) => { event.preventDefault(); onChange(Math.min(totalPages, currentPage + 1)); }}
                className={cn('cursor-pointer', currentPage === totalPages && 'pointer-events-none opacity-50')}
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      </div>
    );
  };

  const unitLabel = buckets.unit === 'week' ? 'tuần' : 'ngày';
  const topMax = topBooks[0]?.count || 1;
  const loading = warehouse.loading;
  const borrowLoading = report.loading;
  const scopeNote = selectedWarehouse ? ` Đang xem riêng ${selectedWarehouse.name}.` : '';
  const canExportDetails = detailTab === 'loans'
    ? Boolean(loanTotal) && loanTerm === loanQuery.trim()
    : Boolean(fineTotal) && fineTerm === fineQuery.trim();
  const lede = borrowLoading
    ? 'Đang tổng hợp số liệu mượn trả và tiền phạt.'
    : report.error
      ? `${periodLabel}. Không tải được số liệu mượn/trả và tiền phạt.`
      : borrowDenied
        ? `${periodLabel}. Vai trò của bạn xem được luồng kho và danh mục sách.`
        : `${periodLabel}: ${current.total.toLocaleString('vi-VN')} lượt mượn, ${Math.round(returnRate)}% đã trả, ${current.overdue.toLocaleString('vi-VN')} phiếu quá hạn, ${formatCurrency(current.fineAmount)} tiền phạt phát sinh.`;
  const ledeWithScope = borrowLoading ? lede : lede + scopeNote;
  const sections = [
    { id: 'summary-heading', label: 'Tóm tắt kỳ' },
    { id: 'activity-heading', label: `Hoạt động theo ${unitLabel}` },
    ...(borrowDenied || report.error ? [] : [{ id: 'books-fines-heading', label: 'Sách và tiền phạt' }]),
    ...(!canReadDetails ? [] : [{ id: 'detail-heading', label: 'Chi tiết và xuất file' }]),
  ];
  const jumpTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <PageWrapper className="space-y-5">
      <FadeItem>
        <PageHeader
          icon={BarChart3}
          title="Báo cáo và thống kê"
          description={ledeWithScope}
          actions={
            <>
              <WarehouseFilter warehouses={warehouses} value={warehouseId} onChange={setWarehouseId} className="h-8 w-full sm:w-72" />
              <Button size="sm" onClick={() => void handleExportSummaryReport()} disabled={loading || borrowLoading || exporting || Boolean(report.error || warehouse.error)} className="gap-2">
                <FileText className="h-3.5 w-3.5" />
                {exporting ? 'Đang xuất…' : 'Báo cáo tổng hợp'}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setAsOf(new Date())} disabled={loading || borrowLoading || exporting} className="gap-2">
                <RefreshCw className={cn('h-3.5 w-3.5 motion-reduce:animate-none', loading && 'animate-spin')} />
                Làm mới
              </Button>
            </>
          }
        />
      </FadeItem>

      {report.error || warehouse.error ? (
        <FadeItem>
          <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-[13px] text-foreground dark:border-amber-500/25 dark:bg-amber-500/[0.06]">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" aria-hidden="true" />
            <span role="alert">{report.error ? `Không tải được số liệu mượn/trả: ${report.error}` : `Không tải được dữ liệu kho: ${warehouse.error}`}</span>
          </p>
        </FadeItem>
      ) : null}

      <FadeItem>
        <div className="@container/page">
          <div className="grid grid-cols-1 items-start gap-5 @4xl/page:grid-cols-[232px_minmax(0,1fr)]">
            <nav aria-label="Kỳ báo cáo và mục lục" className="hidden rounded-2xl border border-border bg-card p-3 @4xl/page:sticky @4xl/page:top-4 @4xl/page:block">
              <p id="range-rail-label" className="px-3 pb-1.5 text-[12px] font-medium text-muted-foreground">Kỳ báo cáo</p>
              <div role="group" aria-labelledby="range-rail-label">
                {DATE_RANGE_OPTIONS.map((option) => {
                  const active = range === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setRange(option.value)}
                      className={cn(
                        'flex w-full items-center rounded-lg px-3 py-2 text-left text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40',
                        active ? 'bg-primary/[0.08] font-semibold text-primary' : 'font-medium text-foreground hover:bg-muted/60',
                      )}
                    >
                      {option.value === 'all' ? 'Toàn bộ dữ liệu' : `${option.label} gần nhất`}
                    </button>
                  );
                })}
              </div>
              <p className="px-3 pt-1.5 text-[12px] leading-relaxed text-muted-foreground">{period ? `${periodLabel}, ${compareLabel}` : periodLabel}</p>

              <p className="mt-3 border-t border-border px-3 pb-1.5 pt-3 text-[12px] font-medium text-muted-foreground">Trong báo cáo</p>
              <ol className="space-y-0.5">
                {sections.map((section, index) => (
                  <li key={section.id}>
                    <button
                      type="button"
                      onClick={() => jumpTo(section.id)}
                      className="flex w-full items-baseline gap-2.5 rounded-lg px-3 py-1.5 text-left text-[13px] text-foreground transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                    >
                      <span className="w-3 shrink-0 tabular-nums text-muted-foreground">{index + 1}</span>
                      {section.label}
                    </button>
                  </li>
                ))}
              </ol>
            </nav>

            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 @4xl/page:hidden">
              <div className="max-w-full overflow-x-auto">
                <SegmentedControl options={DATE_RANGE_OPTIONS} value={range} onChange={setRange} layoutId="reports-range" className="w-max" />
              </div>
              <p className="text-[13px] text-muted-foreground">{period ? compareLabel : periodLabel}</p>
            </div>

            <div className="@container min-w-0 space-y-8">
              <section aria-labelledby="summary-heading" className="scroll-mt-4 space-y-3">
                <h2 id="summary-heading" className="font-display text-[20px] font-semibold tracking-tight text-foreground">Tóm tắt kỳ</h2>
                <div className="overflow-hidden rounded-2xl border border-border bg-card">
                  {borrowLoading ? (
                    <div className="p-5"><Skeleton className="h-[76px] w-full" /></div>
                  ) : borrowDenied ? (
                    <dl className="grid grid-cols-1">
                      <Metric label="Đầu sách trong catalog" value={bookCount?.toLocaleString('vi-VN') ?? '—'} detail="Số liệu mượn/trả và phạt không khả dụng với vai trò của bạn." />
                    </dl>
                  ) : report.error ? (
                    <p className="p-5 text-sm text-muted-foreground">Số liệu kỳ báo cáo chưa khả dụng.</p>
                  ) : (
                    <dl className="grid grid-cols-1 divide-y divide-border @xl:grid-cols-2 @xl:divide-y-0 @4xl:grid-cols-4 [&>*]:border-border @xl:[&>*:nth-child(even)]:border-l @xl:[&>*:nth-child(n+3)]:border-t @4xl:[&>*:nth-child(3)]:border-l @4xl:[&>*:nth-child(n+3)]:border-t-0">
                      <Metric
                        label="Lượt mượn"
                        value={current.total.toLocaleString('vi-VN')}
                        delta={previous ? percentDelta(current.total, previous.total, true) : null}
                        compareLabel={compareLabel}
                        detail={`Trung bình ${borrowTrend.average.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} lượt mỗi ${unitLabel}`}
                      />
                      <Metric
                        label="Tỷ lệ đã trả"
                        value={`${Math.round(returnRate)}%`}
                        delta={previous && previous.total > 0 ? pointDelta(returnRate, previousReturnRate, true) : null}
                        compareLabel={compareLabel}
                        detail={`${current.returned.toLocaleString('vi-VN')} trên ${current.total.toLocaleString('vi-VN')} phiếu mượn trong kỳ`}
                      />
                      <Metric
                        label="Còn quá hạn"
                        value={current.overdue.toLocaleString('vi-VN')}
                        delta={previous ? percentDelta(current.overdue, previous.overdue, false) : null}
                        compareLabel={compareLabel}
                        detail={current.total ? `${((current.overdue / current.total) * 100).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}% số phiếu mượn trong kỳ` : undefined}
                      />
                      <Metric
                        label="Tiền phạt phát sinh"
                        value={formatCompactCurrency(current.fineAmount)}
                        delta={previous ? percentDelta(current.fineAmount, previous.fineAmount, false) : null}
                        compareLabel={compareLabel}
                        detail={current.fineAmount ? `${formatCurrency(current.fineAmount)}, đã tất toán ${formatShare(current.settledAmount, current.fineAmount)}` : undefined}
                      />
                    </dl>
                  )}
                </div>
              </section>

              <section aria-labelledby="activity-heading" className="scroll-mt-4 space-y-3">
                <h2 id="activity-heading" className="font-display text-[20px] font-semibold tracking-tight text-foreground">Hoạt động theo {unitLabel}</h2>
                <div className="grid grid-cols-1 gap-5 @4xl:grid-cols-2">
                  {!borrowDenied && !report.error && (
                    <Panel
                      title="Lượt mượn"
                      summary={borrowLoading ? undefined : borrowTrend.peak.count > 0
                        ? <>Cao nhất <span className="font-semibold text-foreground">{borrowTrend.peak.count.toLocaleString('vi-VN')}</span> lượt {buckets.unit === 'week' ? 'tuần từ' : 'ngày'} {formatAxisDate(borrowTrend.peak.date)}, trung bình {borrowTrend.average.toLocaleString('vi-VN', { maximumFractionDigits: 1 })} mỗi {unitLabel}</>
                        : 'Chưa có lượt mượn trong kỳ'}
                    >
                      {borrowLoading ? (
                        <Skeleton className="h-[240px] w-full" />
                      ) : borrowTrend.total === 0 ? (
                        <EmptyState variant="no-data" title="Chưa có dữ liệu" description="Không có lượt mượn trong khoảng thời gian này." />
                      ) : (
                        <ResponsiveContainer width="100%" height={240}>
                          <BarChart data={borrowTrend.data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap={2}>
                            <CartesianGrid stroke={GRID_STROKE} vertical={false} />
                            <XAxis dataKey="date" tickFormatter={formatAxisDate} tick={axisTick} axisLine={false} tickLine={false} minTickGap={24} />
                            <YAxis tick={axisTick} axisLine={false} tickLine={false} width={36} allowDecimals={false} />
                            <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip unit={buckets.unit} />} />
                            <Bar dataKey="count" name="Lượt mượn" fill={LOAN_COLOR} radius={[4, 4, 0, 0]} maxBarSize={28} />
                          </BarChart>
                        </ResponsiveContainer>
                      )}
                    </Panel>
                  )}

                  <Panel
                    title="Luồng kho"
                    summary={loading ? undefined : movementTrend.hasAny
                      ? <>Nhập <span className="font-semibold text-foreground">{movementTrend.totalIn.toLocaleString('vi-VN')}</span>, xuất <span className="font-semibold text-foreground">{movementTrend.totalOut.toLocaleString('vi-VN')}</span>, chênh lệch <span className="font-semibold text-foreground">{(movementTrend.totalIn - movementTrend.totalOut).toLocaleString('vi-VN', { signDisplay: 'exceptZero' })}</span> cuốn</>
                      : bookCount === undefined ? undefined : `${bookCount.toLocaleString('vi-VN')} đầu sách trong catalog`}
                    legend={<div className="flex flex-wrap items-center gap-x-4 gap-y-1"><LegendItem color={INBOUND_COLOR} label="Nhập kho, trả sách" /><LegendItem color={OUTBOUND_COLOR} label="Xuất kho, cho mượn" /></div>}
                  >
                    {loading ? (
                      <Skeleton className="h-[240px] w-full" />
                    ) : !movementTrend.hasAny ? (
                      <EmptyState variant="no-data" title="Chưa có dữ liệu" description="Không có biến động kho trong khoảng thời gian này." />
                    ) : (
                      <ResponsiveContainer width="100%" height={240}>
                        <BarChart data={movementTrend.data} stackOffset="sign" margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap={2}>
                          <CartesianGrid stroke={GRID_STROKE} vertical={false} />
                          <XAxis dataKey="date" tickFormatter={formatAxisDate} tick={axisTick} axisLine={false} tickLine={false} minTickGap={24} />
                          <YAxis tick={axisTick} axisLine={false} tickLine={false} width={36} allowDecimals={false} tickFormatter={(v: number) => Math.abs(v).toLocaleString('vi-VN')} />
                          <Tooltip cursor={{ fill: 'rgba(148,163,184,0.12)' }} content={<ChartTooltip unit={buckets.unit} />} />
                          <ReferenceLine y={0} stroke="#94a3b8" strokeWidth={1} />
                          <Bar dataKey="inbound" name="Nhập" stackId="flow" fill={INBOUND_COLOR} radius={[4, 4, 0, 0]} maxBarSize={28} />
                          <Bar dataKey="outbound" name="Xuất" stackId="flow" fill={OUTBOUND_COLOR} radius={[4, 4, 0, 0]} maxBarSize={28} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </Panel>
                </div>
              </section>

              {!borrowDenied && !report.error && (
                <section aria-labelledby="books-fines-heading" className="scroll-mt-4 space-y-3">
                  <h2 id="books-fines-heading" className="font-display text-[20px] font-semibold tracking-tight text-foreground">Sách và tiền phạt</h2>
                  <div className="grid grid-cols-1 gap-5 @4xl:grid-cols-5">
                    <Panel title="Sách được mượn nhiều nhất" summary="Xếp hạng theo lượt mượn trong kỳ" className="@4xl:col-span-3">
                      {borrowLoading ? (
                        <Skeleton className="h-[260px] w-full" />
                      ) : topBooks.length === 0 ? (
                        <EmptyState variant="no-data" title="Chưa có dữ liệu" description="Chưa có lượt mượn để thống kê." />
                      ) : (
                        <ol className="space-y-3">
                          {topBooks.map((book, index) => (
                            <li key={book.key} className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5">
                              <span className="text-[12px] font-semibold tabular-nums text-muted-foreground">{index + 1}</span>
                              <span className="truncate text-[13px] font-medium text-foreground" title={book.title}>
                                {book.title || <span className="text-muted-foreground">{book.title === '' ? 'Không tìm thấy tên sách' : 'Đang tải tên sách…'}</span>}
                              </span>
                              <span className="text-[13px] font-semibold tabular-nums text-foreground">{book.count.toLocaleString('vi-VN')}</span>
                              <span className="col-start-2 col-end-4 h-1.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                                <span className="block h-full rounded-full" style={{ width: `${(book.count / topMax) * 100}%`, background: LOAN_COLOR }} />
                              </span>
                            </li>
                          ))}
                        </ol>
                      )}
                    </Panel>

                    <Panel
                      title="Tiền phạt theo trạng thái"
                      summary={borrowLoading || fineBreakdown.total === 0 ? undefined : <>Còn phải thu <span className="font-semibold text-foreground">{formatCurrency(current.outstanding)}</span> từ các khoản phát sinh trong kỳ</>}
                      className="@4xl:col-span-2"
                    >
                      {borrowLoading ? (
                        <Skeleton className="h-[260px] w-full" />
                      ) : fineBreakdown.rows.length === 0 ? (
                        <EmptyState variant="no-data" title="Chưa có dữ liệu" description="Không có khoản phạt trong khoảng thời gian này." />
                      ) : (
                        <>
                          <div className="flex h-3 w-full gap-[2px] overflow-hidden rounded-full" role="img" aria-label="Tỷ trọng tiền phạt theo trạng thái">
                            {fineBreakdown.rows.map((row) => (
                              <span
                                key={row.status}
                                className="h-full first:rounded-l-full last:rounded-r-full"
                                style={{ width: `${fineBreakdown.total ? (row.amount / fineBreakdown.total) * 100 : 0}%`, minWidth: row.amount > 0 ? 4 : 0, background: FINE_STATUS_COLORS[row.status] }}
                                title={`${FINE_STATUS_LABELS[row.status]}: ${formatCurrency(row.amount)}`}
                              />
                            ))}
                          </div>
                          <table className="mt-5 w-full text-[13px]">
                            <thead className="sr-only">
                              <tr><th>Trạng thái</th><th>Số khoản</th><th>Số tiền</th><th>Tỷ trọng</th></tr>
                            </thead>
                            <tbody>
                              {fineBreakdown.rows.map((row) => (
                                <tr key={row.status} className="border-b border-border last:border-0">
                                  <td className="py-2.5">
                                    <span className="inline-flex items-center gap-2 text-foreground">
                                      <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: FINE_STATUS_COLORS[row.status] }} aria-hidden="true" />
                                      {FINE_STATUS_LABELS[row.status] || row.status}
                                    </span>
                                  </td>
                                  <td className="py-2.5 text-right tabular-nums text-muted-foreground">{row.count === null ? '—' : `${row.count.toLocaleString('vi-VN')} khoản`}</td>
                                  <td className="py-2.5 pl-4 text-right font-semibold tabular-nums text-foreground">{formatCompactCurrency(row.amount)}</td>
                                  <td className="w-12 py-2.5 text-right tabular-nums text-muted-foreground">{formatShare(row.amount, fineBreakdown.total)}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </>
                      )}
                    </Panel>
                  </div>
                </section>
              )}

              {canReadDetails && (
                <section aria-labelledby="detail-heading" className="scroll-mt-4 space-y-3">
                  <h2 id="detail-heading" className="font-display text-[20px] font-semibold tracking-tight text-foreground">Chi tiết và xuất file</h2>
                  <Tabs value={detailTab} onValueChange={(value) => setDetailTab(value as 'loans' | 'fines')} className="@container gap-0 overflow-hidden rounded-2xl border border-border bg-card">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
                      <TabsList className="h-9">
                        <TabsTrigger value="loans" className="px-3 text-[13px]">
                          Phiếu mượn <span className="ml-1 tabular-nums text-muted-foreground">{loanTotal?.toLocaleString('vi-VN') ?? '—'}</span>
                        </TabsTrigger>
                        <TabsTrigger value="fines" className="px-3 text-[13px]">
                          Khoản phạt <span className="ml-1 tabular-nums text-muted-foreground">{fineTotal?.toLocaleString('vi-VN') ?? '—'}</span>
                        </TabsTrigger>
                      </TabsList>
                      <div className="flex items-center gap-2">
                        <Button size="sm" variant="outline" onClick={() => void exportDetails('csv')} disabled={exporting || !canExportDetails}>
                          <FileSpreadsheet className="h-3.5 w-3.5" /> Xuất CSV
                        </Button>
                        <Button size="sm" variant="outline" onClick={() => void exportDetails('pdf')} disabled={exporting || !canExportDetails}>
                          <FileText className="h-3.5 w-3.5" /> Xuất PDF
                        </Button>
                      </div>
                    </div>
                    <p className="border-b border-border px-5 py-2.5 text-[12px] text-muted-foreground">
                      Xuất file lấy đúng danh sách đang lọc của tab đang mở, trong kỳ {period ? periodLabel : 'toàn bộ dữ liệu'}.
                    </p>

                    <TabsContent value="loans" className="mt-0">
                      <div className="border-b border-border px-5 py-3">
                        <FilterBar searchValue={loanQuery} onSearchChange={setLoanQuery} searchPlaceholder="Tìm theo mã phiếu hoặc tên khách hàng..." />
                      </div>
                      {loanRequest.loading || loanTerm !== loanQuery.trim() ? (
                        <div className="p-5"><Skeleton className="h-[200px] w-full" /></div>
                      ) : loanRequest.error ? (
                        <p className="p-5 text-sm text-muted-foreground" role="alert">Không tải được danh sách: {loanRequest.error}</p>
                      ) : !loanTotal ? (
                        <div className="p-5"><EmptyState variant={loanTerm ? 'no-results' : 'no-data'} title="Không tìm thấy phiếu mượn" description="Thử đổi bộ lọc hoặc kỳ báo cáo." /></div>
                      ) : (
                            <>
                              <table className="w-full table-fixed">
                                <thead>
                                  <tr className="border-b border-border">
                                    <th className="px-5 py-2.5 text-left text-[12px] font-normal text-muted-foreground">Phiếu mượn</th>
                                    <th className="hidden w-[132px] px-3 py-2.5 text-left text-[12px] font-normal text-muted-foreground @2xl:table-cell">Ngày mượn</th>
                                    <th className="hidden w-[132px] px-3 py-2.5 text-left text-[12px] font-normal text-muted-foreground @2xl:table-cell">Hạn trả</th>
                                    <th className="hidden w-[88px] px-3 py-2.5 text-right text-[12px] font-normal text-muted-foreground @2xl:table-cell">Số cuốn</th>
                                    <th className="w-[132px] px-5 py-2.5 text-right text-[12px] font-normal text-muted-foreground">Trạng thái</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {pagedLoans.map((loan) => (
                                    <tr key={loan.id} className="border-b border-border transition-colors last:border-0 hover:bg-muted/30">
                                      <td className="px-5 py-3 align-top">
                                        <p className="truncate text-[14px] font-medium text-foreground">{loan.customers?.full_name || loan.customer_id?.slice(0, 8)}</p>
                                        <p className="truncate font-mono text-[12px] text-muted-foreground">{loan.loan_number}</p>
                                        {/* Columns the container hides move here, so no field is dropped. */}
                                        <p className="text-[12px] tabular-nums text-muted-foreground @2xl:hidden">
                                          Mượn {formatCellDate(loan.borrow_date)}, hạn{' '}
                                          <span className={loan.status === 'OVERDUE' ? 'font-medium text-red-700 dark:text-red-400' : undefined}>{formatCellDate(loan.due_date)}</span>, {loan.total_items} cuốn
                                        </p>
                                      </td>
                                      <td className="hidden px-3 py-3 align-top text-[13px] tabular-nums text-muted-foreground @2xl:table-cell">{formatCellDate(loan.borrow_date)}</td>
                                      <td className={cn('hidden px-3 py-3 align-top text-[13px] tabular-nums @2xl:table-cell', loan.status === 'OVERDUE' ? 'font-medium text-red-700 dark:text-red-400' : 'text-muted-foreground')}>{formatCellDate(loan.due_date)}</td>
                                      <td className="hidden px-3 py-3 text-right align-top text-[13px] tabular-nums @2xl:table-cell">{loan.total_items}</td>
                                      <td className="px-5 py-3 text-right align-top">
                                        <StatusBadge label={LOAN_STATUS_LABELS[loan.status] || loan.status} variant={getStatusVariant('loan', loan.status)} dot />
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                              {renderTablePagination(loansCurrentPage, loansTotalPages, setLoansPage)}
                            </>
                      )}
                    </TabsContent>

                    <TabsContent value="fines" className="mt-0">
                      <div className="border-b border-border px-5 py-3">
                        <FilterBar searchValue={fineQuery} onSearchChange={setFineQuery} searchPlaceholder="Tìm theo tên khách hàng..." />
                      </div>
                      {fineRequest.loading || fineTerm !== fineQuery.trim() ? (
                        <div className="p-5"><Skeleton className="h-[200px] w-full" /></div>
                      ) : fineRequest.error ? (
                        <p className="p-5 text-sm text-muted-foreground" role="alert">Không tải được danh sách: {fineRequest.error}</p>
                      ) : !fineTotal ? (
                        <div className="p-5"><EmptyState variant={fineTerm ? 'no-results' : 'no-data'} title="Không tìm thấy khoản phạt" description="Thử đổi bộ lọc hoặc kỳ báo cáo." /></div>
                      ) : (
                            <>
                              <table className="w-full table-fixed">
                                <thead>
                                  <tr className="border-b border-border">
                                    <th className="px-5 py-2.5 text-left text-[12px] font-normal text-muted-foreground">Khách hàng</th>
                                    <th className="hidden w-[132px] px-3 py-2.5 text-left text-[12px] font-normal text-muted-foreground @2xl:table-cell">Ngày phạt</th>
                                    <th className="w-[132px] px-3 py-2.5 text-right text-[12px] font-normal text-muted-foreground">Số tiền, đ</th>
                                    <th className="w-[132px] px-5 py-2.5 text-right text-[12px] font-normal text-muted-foreground">Trạng thái</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {pagedFines.map((fine) => (
                                    <tr key={fine.id} className="border-b border-border transition-colors last:border-0 hover:bg-muted/30">
                                      <td className="px-5 py-3 align-top">
                                        <p className="truncate text-[14px] font-medium text-foreground">{fine.customers?.full_name || fine.customer_id?.slice(0, 8)}</p>
                                        <p className="text-[12px] text-muted-foreground">{getBorrowLabel('fineType', fine.fine_type)}</p>
                                        <p className="text-[12px] tabular-nums text-muted-foreground @2xl:hidden">Phạt ngày {formatCellDate(fine.issued_at)}</p>
                                      </td>
                                      <td className="hidden px-3 py-3 align-top text-[13px] tabular-nums text-muted-foreground @2xl:table-cell">{formatCellDate(fine.issued_at)}</td>
                                      <td className="px-3 py-3 text-right align-top text-[13px] font-medium tabular-nums">{Math.round(Number(fine.amount)).toLocaleString('vi-VN')}</td>
                                      <td className="px-5 py-3 text-right align-top">
                                        <StatusBadge label={FINE_STATUS_LABELS[fine.status] || fine.status} variant={getStatusVariant('fine', fine.status)} dot />
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                              {renderTablePagination(finesCurrentPage, finesTotalPages, setFinesPage)}
                            </>
                      )}
                    </TabsContent>
                  </Tabs>
                </section>
              )}
            </div>
          </div>
        </div>
      </FadeItem>
    </PageWrapper>
  );
}
