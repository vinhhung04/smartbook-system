import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Archive, PackagePlus, RefreshCw, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { useNavigate, useSearchParams } from 'react-router';
import { Button } from '@/components/ui/button';
import { WarehouseFilter } from '@/components/analytics/warehouse-filter';
import { useWarehouseFilter } from '@/hooks/useWarehouseFilter';
import {
  analyticsService,
  type RiskModelData,
} from '@/services/analytics';
import { getApiErrorMessage } from '@/services/api';
import { hasPermission } from '@/services/http-clients';
import { authService } from '@/services/auth';
import { canAccess, ROUTE_ACCESS } from '@/lib/rbac';
import { askChatbot } from '@/lib/chatbot-bus';
import { EASE_OUT, MOTION_OK, gsap, useGSAP } from '@/lib/gsap';
import { countByUrgency, formatCount, formatDateTime, type PlanLine } from '@/lib/reorder-intelligence';
import { DomainNavigation, type DomainTab } from '@/components/reorder-intelligence/domain-navigation';
import { panelId, tabId, type DomainId } from '@/components/reorder-intelligence/meta';
import { ReorderWorkspace } from '@/components/reorder-intelligence/reorder-workspace';
import { WeedingWorkspace } from '@/components/reorder-intelligence/weeding-workspace';
import { RiskWorkspace, type RiskDomainConfig } from '@/components/reorder-intelligence/risk-workspace';
import { LATE_RETURN, NO_SHOW } from '@/components/reorder-intelligence/risk-domains';
import type { PurchaseOrderPrefill } from './purchase-order-form';

function useWarehouseAnalysis<T>(
  warehouseId: string,
  fetchData: (warehouseId?: string) => Promise<T>,
  errorMessage: string,
  enabled = true,
  notifyError = false,
) {
  const latestRequest = useRef(0);
  const [result, setResult] = useState<{
    warehouseId: string;
    data: T | null;
    loading: boolean;
    error: string | null;
  } | null>(null);

  const reload = useCallback(async () => {
    const request = ++latestRequest.current;
    setResult((previous) => ({
      warehouseId,
      data: previous?.warehouseId === warehouseId ? previous.data : null,
      loading: true,
      error: null,
    }));
    try {
      const data = await fetchData(warehouseId || undefined);
      if (request === latestRequest.current) setResult({ warehouseId, data, loading: false, error: null });
    } catch (err) {
      if (request !== latestRequest.current) return;
      const error = getApiErrorMessage(err, errorMessage);
      setResult((previous) => ({
        warehouseId,
        data: previous?.warehouseId === warehouseId ? previous.data : null,
        loading: false,
        error,
      }));
      if (notifyError) toast.error(error);
    }
  }, [warehouseId, fetchData, errorMessage, notifyError]);

  useEffect(() => {
    if (!enabled) return;
    const scheduled = window.setTimeout(reload, 0);
    return () => {
      window.clearTimeout(scheduled);
      latestRequest.current += 1;
    };
  }, [enabled, reload]);

  // The previous warehouse's results must disappear as soon as the selection changes.
  const current = enabled && result?.warehouseId === warehouseId ? result : null;
  return { data: current?.data ?? null, loading: current?.loading ?? enabled, error: current?.error ?? null, reload };
}

const fetchWeeding = (warehouseId?: string) => analyticsService.getWeedingSuggestions({ warehouseId, days: 180, limit: 50 });
const fetchLateReturn = (warehouseId?: string) => analyticsService.getLateReturnRisk({ warehouseId, limit: 100 });
const fetchNoShow = (warehouseId?: string) => analyticsService.getReservationNoShowRisk({ warehouseId, limit: 100 });

export function ReorderSuggestionsPage() {
  const navigate = useNavigate();
  const canCreatePo = canAccess(authService.getCurrentUser(), ROUTE_ACCESS.purchaseWrite);
  // Borrow-domain risk models are gated by analytics.borrow.read; accounts without it get 403.
  const canViewBorrowRisk = hasPermission('analytics.borrow.read');
  const [searchParams] = useSearchParams();
  const { warehouses, warehouseId, setWarehouseId } = useWarehouseFilter(analyticsService.getWarehouseOptions);
  // /dashboard's AI risk block links straight to a risk tab with ?tab=.
  const [activeTab, setActiveTab] = useState<DomainId>(() => {
    const requested = searchParams.get('tab');
    return canViewBorrowRisk && (requested === 'late-return' || requested === 'no-show') ? requested : 'reorder';
  });

  const [days, setDays] = useState(30);
  const [limit, setLimit] = useState(20);
  const [budgetVnd, setBudgetVnd] = useState<number | ''>('');
  const fetchReorder = useCallback((id?: string) => analyticsService.getReorderSuggestions({
    warehouseId: id,
    days,
    priority: 'ALL',
    limit,
    budgetVnd: budgetVnd === '' ? undefined : budgetVnd,
  }), [days, limit, budgetVnd]);
  const { data, loading, error, reload: loadData } = useWarehouseAnalysis(
    warehouseId, fetchReorder, 'Không thể tải gợi ý nhập thêm sách', true, true,
  );
  const { data: weeding, loading: weedingLoading, error: weedingError, reload: loadWeedingSuggestions } = useWarehouseAnalysis(
    warehouseId, fetchWeeding, 'Không thể tải danh sách sách nên thanh lý',
  );
  const { data: lateReturn, loading: lateReturnLoading, error: lateReturnError, reload: loadLateReturnRisk } = useWarehouseAnalysis(
    warehouseId, fetchLateReturn, 'Không thể tải dữ liệu rủi ro trả trễ', canViewBorrowRisk,
  );
  const { data: noShow, loading: noShowLoading, error: noShowError, reload: loadNoShowRisk } = useWarehouseAnalysis(
    warehouseId, fetchNoShow, 'Không thể tải dữ liệu rủi ro bỏ lỡ đặt chỗ', canViewBorrowRisk,
  );

  const urgency = useMemo(
    () => countByUrgency(Array.isArray(data?.items) ? data.items : [], data?.range.leadTimeDays ?? 14),
    [data],
  );

  const createPurchaseOrder = (lines: PlanLine[]) => {
    const prefill: PurchaseOrderPrefill = {
      note: `Tạo từ đề xuất nhập thêm (${days} ngày qua, ${new Date().toLocaleDateString('vi-VN')})`,
      lines: lines.filter((line) => line.qty !== null).map((line) => ({
        variant_id: line.item.variant_id,
        title: line.item.title,
        isbn13: line.item.isbn || null,
        ordered_qty: line.qty as number,
        unit_cost: line.item.unit_cost || 0,
      })),
    };
    navigate('/purchase-orders/new', { state: { prefill } });
  };

  const askAiPrompts: Record<DomainId, string> = {
    reorder: `Giải thích danh sách đề xuất nhập thêm sách hiện tại (nhu cầu ${days} ngày qua): sách nào cần đặt gấp và vì sao?`,
    weeding: 'Giải thích danh sách sách nên thanh lý hoặc chuyển kho hiện tại.',
    'late-return': 'Giải thích các khoản mượn có nguy cơ trả trễ cao và đề xuất cách xử lý.',
    'no-show': 'Giải thích các đặt chỗ có nguy cơ bỏ lỡ cao và đề xuất cách xử lý.',
  };

  const handleAskAi = async () => {
    const prompt = askAiPrompts[activeTab];
    if (askChatbot(prompt)) return;
    // Roles with the full assistant page have no floating chatbot; hand the question over there.
    if (canAccess(authService.getCurrentUser(), ROUTE_ACCESS.aiAssistant)) {
      navigate('/ai-assistant', { state: { prompt } });
      return;
    }
    try {
      await navigator.clipboard.writeText(prompt);
      toast.success('Đã sao chép prompt để hỏi AI chatbot');
    } catch {
      toast.info(prompt);
    }
  };

  const handleRefreshActiveTab = () => {
    if (activeTab === 'reorder') void loadData();
    else if (activeTab === 'weeding') void loadWeedingSuggestions();
    else if (activeTab === 'late-return') void loadLateReturnRisk();
    else void loadNoShowRisk();
  };

  const activeLoading =
    activeTab === 'reorder' ? loading
      : activeTab === 'weeding' ? weedingLoading
      : activeTab === 'late-return' ? lateReturnLoading
      : noShowLoading;
  const activeGeneratedAt =
    activeTab === 'reorder' ? data?.generated_at
      : activeTab === 'weeding' ? weeding?.generated_at
      : activeTab === 'late-return' ? lateReturn?.generated_at
      : noShow?.generated_at;

  const riskTab = (
    id: DomainId,
    config: RiskDomainConfig,
    model: RiskModelData<{ risk_band: string }> | null,
    isLoading: boolean,
    isError: string | null,
  ): DomainTab => {
    if (isError && !model) return { id, label: config.title, icon: config.icon, value: null, caption: 'Không tải được' };
    if (!model) return { id, label: config.title, icon: config.icon, value: null, caption: 'Đang chấm điểm…', busy: isLoading };
    if (model.status === 'INSUFFICIENT_DATA') return { id, label: config.title, icon: config.icon, value: null, caption: 'Chưa đủ dữ liệu' };
    return {
      id,
      label: config.title,
      icon: config.icon,
      value: model.items.filter((item) => item.risk_band === 'HIGH').length,
      caption: `nguy cơ cao / ${formatCount(model.items.length)}`,
      busy: isLoading,
    };
  };

  const tabs: DomainTab[] = [
    {
      id: 'reorder',
      label: 'Nhập thêm sách',
      icon: PackagePlus,
      value: data ? urgency.OUT + urgency.BEFORE_RESTOCK : null,
      caption: data ? `cần xem xét gấp · ${formatCount(data.summary.total_candidates)} đầu sách` : error ? 'Không tải được' : 'Đang phân tích…',
      alert: urgency.OUT > 0,
      busy: loading,
    },
    {
      id: 'weeding',
      label: 'Thanh lý / chuyển kho',
      icon: Archive,
      value: weeding ? weeding.summary.total_items : null,
      caption: weeding ? 'dòng tồn lâu, không hoạt động' : weedingError ? 'Không tải được' : 'Đang kiểm tra…',
      busy: weedingLoading,
    },
    ...(canViewBorrowRisk ? [
      riskTab('late-return', LATE_RETURN, lateReturn, lateReturnLoading, lateReturnError),
      riskTab('no-show', NO_SHOW, noShow, noShowLoading, noShowError),
    ] : []),
  ];

  const rootRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  // Entrance once; afterwards only the switched-in workspace moves, so the eye
  // lands on the new content. Transform/opacity only, skipped for reduced motion.
  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      gsap.from('[data-reveal]', { autoAlpha: 0, y: 10, duration: 0.6, stagger: 0.06, ease: EASE_OUT });
    });
    return () => mm.revert();
  }, { scope: rootRef });

  useGSAP(() => {
    const mm = gsap.matchMedia();
    mm.add(MOTION_OK, () => {
      if (panelRef.current) gsap.from(panelRef.current, { autoAlpha: 0, y: 8, duration: 0.4, ease: EASE_OUT, clearProps: 'all' });
    });
    return () => mm.revert();
  }, { dependencies: [activeTab], revertOnUpdate: true });

  return (
    <div ref={rootRef} className="mx-auto max-w-[1440px] space-y-5 p-5 pb-10 sm:p-6 lg:p-8">
      <header data-reveal className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-[28px] font-semibold leading-tight tracking-tight text-foreground sm:text-[32px]">
            Đề xuất và cảnh báo rủi ro
          </h1>
          <p className="max-w-[72ch] text-[14px] leading-relaxed text-muted-foreground">
            Sách nào cần nhập, vì sao và trong ngân sách nào. Cùng với đó là tồn kho tồn đọng và các khoản mượn, đặt chỗ có nguy cơ.
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end">
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => void handleAskAi()} title="Mở trợ lý AI với câu hỏi về mục đang xem, bạn vẫn quyết định có gửi hay không">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Hỏi AI về mục này
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleRefreshActiveTab} disabled={activeLoading}>
              <RefreshCw className={`h-3.5 w-3.5 motion-reduce:animate-none ${activeLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Làm mới
            </Button>
          </div>
          <WarehouseFilter warehouses={warehouses} value={warehouseId} onChange={setWarehouseId} showSingle />
          <p className="text-[12px] text-muted-foreground" aria-live="polite">
            {activeLoading ? 'Đang cập nhật…' : activeGeneratedAt ? `Cập nhật ${formatDateTime(activeGeneratedAt)}` : ' '}
          </p>
        </div>
      </header>

      <div data-reveal className="@container/page space-y-5">
        <nav aria-label="Lĩnh vực phân tích">
          <DomainNavigation tabs={tabs} active={activeTab} onChange={setActiveTab} />
        </nav>

          <div ref={panelRef} id={panelId(activeTab)} role="tabpanel" aria-labelledby={tabId(activeTab)} tabIndex={-1} className="min-w-0 outline-none">
        {activeTab === 'reorder' && (
          <ReorderWorkspace
            key={warehouseId}
            data={data}
            loading={loading}
            error={error}
            onRetry={() => void loadData()}
            days={days}
            onDaysChange={setDays}
            limit={limit}
            onLimitChange={setLimit}
            budgetVnd={budgetVnd}
            onBudgetChange={setBudgetVnd}
            canCreatePo={canCreatePo}
            onCreatePurchaseOrder={createPurchaseOrder}
          />
        )}
        {activeTab === 'weeding' && (
          <WeedingWorkspace data={weeding} loading={weedingLoading} error={weedingError} onRetry={() => void loadWeedingSuggestions()} />
        )}
        {activeTab === 'late-return' && canViewBorrowRisk && (
          <RiskWorkspace
            key="late-return"
            config={LATE_RETURN}
            data={lateReturn}
            loading={lateReturnLoading}
            error={lateReturnError}
            onRetry={() => void loadLateReturnRisk()}
            rows={(lateReturn?.items ?? []).map((item) => ({
              key: item.loan_item_id,
              customer: item.customer_name || 'Chưa xác định',
              title: item.title || 'Chưa xác định',
              from: item.borrow_date,
              to: item.due_date,
              score: item.risk_score,
              band: item.risk_band,
              factors: item.top_factors,
            }))}
          />
        )}
        {activeTab === 'no-show' && canViewBorrowRisk && (
          <RiskWorkspace
            key="no-show"
            config={NO_SHOW}
            data={noShow}
            loading={noShowLoading}
            error={noShowError}
            onRetry={() => void loadNoShowRisk()}
            rows={(noShow?.items ?? []).map((item) => ({
              key: item.reservation_id,
              customer: item.customer_name || 'Chưa xác định',
              title: item.title || 'Chưa xác định',
              from: item.reserved_at,
              to: item.expires_at,
              score: item.risk_score,
              band: item.risk_band,
              factors: item.top_factors,
            }))}
          />
        )}
          </div>
      </div>
    </div>
  );
}
