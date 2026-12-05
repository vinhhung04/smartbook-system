import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { vi } from 'date-fns/locale';
import {
  AlertTriangle, Bell, BookOpen, ChevronDown, ChevronRight, ClipboardList, FileText, Inbox, MessagesSquare, RefreshCw, ShoppingCart, Sparkles,
} from 'lucide-react';
import { StatusBadge } from '@/components/status-badge';
import { getStatusVariant } from '@/lib/status-registry';
import { AI_ACTION_TYPE_LABEL, AI_ACTION_STATUS_LABEL, AI_ACTION_RISK_LABEL, AI_AUDIT_EVENT_LABEL } from '@/lib/ai-action-labels';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Textarea } from '@/components/ui/textarea';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/components/ui/utils';
import { ActionCard } from '@/components/ai-action-card';
import { ReportDocument } from '@/components/ai-report';
import { NewBriefingButton } from '@/components/ai-briefing-button';
import { aiService, type AiActionListItem, type AiActionDetail, type AiAuditLogEntry } from '@/services/ai';
import { getApiErrorMessage } from '@/services/http-clients';
import { authService } from '@/services/auth';
import { toast } from 'sonner';
import { useSocket } from '@/lib/socket';
import { useAIActionRealtime } from '@/hooks/useAIActionRealtime';

// Action Center — lists AI-drafted actions (pending/executed/cancelled/failed/expired)
// with their audit trail. Complements the inline ActionCard shown in the chat itself
// (components/ai-action-card.tsx): that's for acting on an action right when the AI
// proposes it, this is for browsing what happened across the whole history.
// Wide screens get list + detail side by side; narrower ones open the detail in a sheet.

// What needs someone first, then outcomes; "Tất cả" sits apart at the end of the rail.
const STATUS_FILTERS: { value: string; label: string }[] = [
  { value: 'PENDING_CONFIRMATION', label: 'Chờ xác nhận' },
  { value: 'RECONCILE_REQUIRED', label: 'Chờ đối chiếu' },
  { value: 'EXECUTED', label: 'Đã thực thi' },
  { value: 'FAILED', label: 'Thất bại' },
  { value: 'EXPIRED', label: 'Hết hạn' },
  { value: 'CANCELLED', label: 'Đã hủy' },
  { value: '', label: 'Tất cả' },
];
const ATTENTION_STATUSES = new Set(['PENDING_CONFIRMATION', 'RECONCILE_REQUIRED']);

// UI gate only — ai-service re-checks ADMIN (from auth-service, not the token) on every call.
function currentUserIsAdmin(): boolean {
  const me = authService.getCurrentUser();
  return Boolean(me?.is_superuser || me?.roles?.includes('ADMIN'));
}

const RECONCILE_NOTE_MIN = 10;

const TYPE_ICON: Record<string, typeof Sparkles> = {
  CREATE_REORDER_DRAFT: ShoppingCart,
  CREATE_REPORT_DRAFT: FileText,
  CREATE_RESERVATION_DRAFT: BookOpen,
  CREATE_STOCK_ALERT: Bell,
  CREATE_STAFF_TASK_DRAFT: ClipboardList,
};

const WIDE_QUERY = '(min-width: 1024px)';

function useMediaQuery(query: string): boolean {
  const subscribe = useCallback((onChange: () => void) => {
    const media = window.matchMedia(query);
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [query]);
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('vi-VN');
}

function relative(iso: string | null | undefined): string {
  if (!iso) return '—';
  return formatDistanceToNow(new Date(iso), { addSuffix: true, locale: vi });
}

function TypeTile({ type, className }: { type: string; className?: string }) {
  const Icon = TYPE_ICON[type] ?? Sparkles;
  return (
    <span className={cn('mt-0.5 grid shrink-0 place-items-center text-muted-foreground', className)} aria-hidden="true">
      <Icon className="h-4 w-4" />
    </span>
  );
}

function JsonBlock({ title, value }: { title: string; value: unknown }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open}
        className="flex cursor-pointer items-center gap-1 rounded text-[12.5px] font-medium text-muted-foreground hover:text-foreground focus-visible:outline-2 focus-visible:outline-ring">
        <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} aria-hidden="true" />
        {title}
      </button>
      {open && (
        <pre className="mt-1.5 max-h-60 overflow-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/40 p-2.5 font-mono text-[11.5px] text-foreground">
          {JSON.stringify(value, null, 2)}
        </pre>
      )}
    </div>
  );
}

function AuditTimeline({ logs }: { logs: AiAuditLogEntry[] }) {
  if (!logs.length) return <p className="text-[12.5px] text-muted-foreground">Chưa có sự kiện nào.</p>;
  return (
    <ol className="relative space-y-3 border-l border-border pl-4">
      {logs.map((log, idx) => (
        <li key={idx} className="relative">
          <span className={cn('absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full border-2 border-card',
            log.event_type === 'FAILED' ? 'bg-red-600' : log.event_type === 'EXECUTED' ? 'bg-primary' : 'bg-muted-foreground/50')}
            aria-hidden="true" />
          <p className="text-[13px] font-medium text-foreground">{AI_AUDIT_EVENT_LABEL[log.event_type] ?? log.event_type}</p>
          <p className="text-[12px] text-muted-foreground">
            {log.actor_user_id ?? 'hệ thống'}
            {log.actor_roles?.length ? ` (${log.actor_roles.join(', ')})` : ''} · <time dateTime={log.created_at}>{formatDate(log.created_at)}</time>
          </p>
          {(log.old_status || log.new_status) && (
            <p className="text-[11.5px] text-muted-foreground">
              {log.old_status ? `${AI_ACTION_STATUS_LABEL[log.old_status] ?? log.old_status} → ` : ''}
              {log.new_status ? AI_ACTION_STATUS_LABEL[log.new_status] ?? log.new_status : ''}
            </p>
          )}
          {typeof log.metadata?.reconciliation_note === 'string' && (
            <p className="text-[11.5px] text-foreground">
              Ghi chú: {log.metadata.reconciliation_note}
              {typeof log.metadata.evidence_reference === 'string' && log.metadata.evidence_reference
                ? ` · Bằng chứng: ${log.metadata.evidence_reference}` : ''}
            </p>
          )}
        </li>
      ))}
    </ol>
  );
}

function ReconcilePanel({ actionId, onDone }: { actionId: string; onDone: () => void }) {
  const [outcome, setOutcome] = useState<'' | 'EXECUTED' | 'FAILED'>('');
  const [evidence, setEvidence] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const noteOk = note.trim().length >= RECONCILE_NOTE_MIN;
  const evidenceOk = outcome !== 'EXECUTED' || evidence.trim().length > 0;
  const canSubmit = Boolean(outcome) && noteOk && evidenceOk && !submitting;

  const submit = () => {
    if (!canSubmit || !outcome) return;
    setSubmitting(true);
    setError(null);
    aiService
      .reconcileAction({ actionId, outcome, note: note.trim(), evidenceReference: evidence.trim() || undefined })
      .then(() => {
        toast.success(outcome === 'EXECUTED' ? 'Đã ghi nhận: đề xuất đã được thực hiện.' : 'Đã ghi nhận: đề xuất chưa được thực hiện.');
        onDone();
      })
      .catch((err) => setError(getApiErrorMessage(err, 'Không ghi nhận được kết quả đối chiếu.')))
      .finally(() => setSubmitting(false));
  };

  return (
    <section aria-label="Đối chiếu kết quả" className="space-y-3 rounded-xl border border-border p-3.5">
      <div>
        <h4 className="text-[13px] font-semibold text-foreground">Đối chiếu kết quả</h4>
        <p className="mt-0.5 text-[12px] text-muted-foreground">
          Kiểm tra trực tiếp ở nghiệp vụ đích (ví dụ danh sách đặt trước, đề xuất nhập) rồi ghi nhận kết quả.
          Chọn &ldquo;Chưa thực hiện&rdquo; không tự chạy lại đề xuất.
        </p>
      </div>
      <RadioGroup value={outcome} onValueChange={(v) => setOutcome(v as 'EXECUTED' | 'FAILED')} aria-label="Kết quả đối chiếu">
        <div className="flex items-center gap-2">
          <RadioGroupItem value="EXECUTED" id={`reconcile-executed-${actionId}`} className="border-muted-foreground/60" />
          <Label htmlFor={`reconcile-executed-${actionId}`} className="text-[13px]">Đã thực hiện, tìm thấy bản ghi ở nghiệp vụ đích</Label>
        </div>
        <div className="flex items-center gap-2">
          <RadioGroupItem value="FAILED" id={`reconcile-failed-${actionId}`} className="border-muted-foreground/60" />
          <Label htmlFor={`reconcile-failed-${actionId}`} className="text-[13px]">Chưa thực hiện, không có bản ghi nào</Label>
        </div>
      </RadioGroup>
      <div className="space-y-1">
        <Label htmlFor={`reconcile-evidence-${actionId}`} className="text-[12.5px]">
          Mã tham chiếu nghiệp vụ{outcome === 'EXECUTED' ? ' (bắt buộc)' : ''}
        </Label>
        <Input id={`reconcile-evidence-${actionId}`} value={evidence} maxLength={200}
          onChange={(e) => setEvidence(e.target.value)} placeholder="Ví dụ: RSV-1A2B3C4D" />
      </div>
      <div className="space-y-1">
        <Label htmlFor={`reconcile-note-${actionId}`} className="text-[12.5px]">Ghi chú đối chiếu (bắt buộc)</Label>
        <Textarea id={`reconcile-note-${actionId}`} value={note} maxLength={500} rows={3}
          onChange={(e) => setNote(e.target.value)} placeholder="Đã kiểm tra ở đâu, thấy gì" />
        {note.length > 0 && !noteOk && (
          <p className="text-[11.5px] text-muted-foreground">Cần ít nhất {RECONCILE_NOTE_MIN} ký tự.</p>
        )}
      </div>
      {error && <p role="alert" className="text-[12.5px] text-rose-700 dark:text-rose-300">{error}</p>}
      <Button type="button" size="sm" onClick={submit} disabled={!canSubmit}>
        {submitting ? 'Đang ghi nhận…' : 'Ghi nhận kết quả'}
      </Button>
    </section>
  );
}

function ActionDetailPanel({ actionId, onOpenConversation }: { actionId: string; onOpenConversation?: (conversationId: string) => void }) {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [detail, setDetail] = useState<{ action: AiActionDetail; audit_logs: AiAuditLogEntry[] } | null>(null);

  const refetch = () => aiService.getActionDetail(actionId).then(setDetail).catch(() => {});

  useEffect(() => {
    // Keyed by actionId at the call site, so this runs once per action with fresh state.
    let cancelled = false;
    aiService
      .getActionDetail(actionId)
      .then((data) => {
        if (!cancelled) setDetail(data);
      })
      .catch((err) => {
        if (!cancelled) setFailed(true);
        toast.error(getApiErrorMessage(err, 'Không tải được chi tiết hành động.'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [actionId]);

  // If this exact action changes elsewhere (e.g. confirmed from the chat tab while this
  // detail panel is open here), quietly refetch instead of leaving stale data on screen.
  useAIActionRealtime((_event, data) => {
    const eventActionId = (data as { action_id?: string } | null)?.action_id;
    if (eventActionId !== actionId) return;
    refetch();
  });

  if (loading && !detail) {
    return (
      <div className="space-y-3 p-5" aria-label="Đang tải chi tiết">
        <span className="block h-4 w-1/3 rounded bg-muted" />
        <span className="block h-6 w-2/3 rounded bg-muted" />
        <span className="block h-24 w-full rounded-lg bg-muted" />
      </div>
    );
  }
  if (!detail) {
    return failed ? (
      <div className="p-5 text-[13px] text-muted-foreground">
        Không tải được chi tiết hành động.{' '}
        <button type="button" onClick={() => { setLoading(true); refetch().finally(() => setLoading(false)); }}
          className="cursor-pointer font-medium text-primary hover:underline">Thử lại</button>
      </div>
    ) : null;
  }

  const { action, audit_logs: auditLogs } = detail;
  const reportMarkdown = String((action.result as { report_markdown?: unknown } | null)?.report_markdown ?? action.payload?.report_markdown ?? '');

  return (
    <div className="space-y-5 p-4 sm:p-5">
      <header className="space-y-2">
        <p className="flex items-center gap-2 text-[12.5px] font-medium text-muted-foreground">
          <TypeTile type={action.type} className="mt-0 [&_svg]:h-3.5 [&_svg]:w-3.5" />
          {AI_ACTION_TYPE_LABEL[action.type] ?? action.type}
        </p>
        <h3 className="font-display text-[19px] font-semibold leading-snug tracking-tight text-foreground">{action.summary}</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge label={AI_ACTION_STATUS_LABEL[action.status] ?? action.status} variant={getStatusVariant('aiAction', action.status)} dot />
          <StatusBadge label={AI_ACTION_RISK_LABEL[action.risk] ?? action.risk} variant={getStatusVariant('pendingActionRisk', action.risk)} />
        </div>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 pt-1 text-[12px] sm:grid-cols-3">
          <div><dt className="text-muted-foreground">Tạo lúc</dt><dd className="tabular-nums text-foreground">{formatDate(action.created_at)}</dd></div>
          <div><dt className="text-muted-foreground">Người tạo</dt><dd className="break-all text-foreground">{action.created_by_user_id ?? 'hệ thống'}</dd></div>
          {action.status === 'PENDING_CONFIRMATION' && action.expires_at && (
            <div><dt className="text-muted-foreground">Hết hạn</dt><dd className="tabular-nums text-foreground">{formatDate(action.expires_at)}</dd></div>
          )}
          {action.executed_at && <div><dt className="text-muted-foreground">Thực thi lúc</dt><dd className="tabular-nums text-foreground">{formatDate(action.executed_at)}</dd></div>}
          {action.cancelled_at && <div><dt className="text-muted-foreground">Từ chối lúc</dt><dd className="tabular-nums text-foreground">{formatDate(action.cancelled_at)}</dd></div>}
          {action.failed_at && <div><dt className="text-muted-foreground">Thất bại lúc</dt><dd className="tabular-nums text-foreground">{formatDate(action.failed_at)}</dd></div>}
        </dl>
        {action.created_from_message && (
          <p className="rounded-lg bg-muted/50 px-3 py-2 text-[12.5px] text-muted-foreground">
            Từ câu hỏi: <span className="text-foreground">“{action.created_from_message}”</span>
          </p>
        )}
        {action.conversation_id && onOpenConversation && (
          <button type="button" onClick={() => onOpenConversation(action.conversation_id!)}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-border px-3 text-[12.5px] font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary active:bg-muted focus-visible:outline-2 focus-visible:outline-ring">
            <MessagesSquare className="h-3.5 w-3.5" aria-hidden="true" />
            Mở hội thoại gốc
          </button>
        )}
      </header>

      {action.status === 'PENDING_CONFIRMATION' && (
        // Actions created outside a chat (e.g. the nightly briefing agent, conversation_id
        // null) have nowhere else to be confirmed/cancelled — this is their only surface.
        <ActionCard
          action={{ ...action, intent: action.intent ?? undefined }}
          onConfirmed={() => void refetch()}
          onCancelled={() => void refetch()}
        />
      )}

      {action.type === 'CREATE_REPORT_DRAFT' && action.status === 'EXECUTED' && reportMarkdown && (
        <ReportDocument title={action.summary} markdown={reportMarkdown} />
      )}

      {action.error_message && (
        <div role="alert" className="flex gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-800 dark:border-rose-500/25 dark:bg-rose-500/10 dark:text-rose-300">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            <span className="font-semibold">{action.status === 'RECONCILE_REQUIRED' ? 'Lý do cần đối chiếu: ' : 'Lỗi khi thực thi: '}</span>
            {action.error_message}
          </span>
        </div>
      )}

      {action.status === 'RECONCILE_REQUIRED' && (currentUserIsAdmin() ? (
        <ReconcilePanel actionId={action.id} onDone={() => void refetch()} />
      ) : (
        <p className="text-[12.5px] text-muted-foreground">Kết quả đang chờ quản trị viên đối chiếu; không tạo lại đề xuất để tránh trùng lặp.</p>
      ))}

      <section aria-label="Lịch sử audit" className="space-y-2">
        <h4 className="text-[13px] font-semibold text-foreground">Lịch sử audit</h4>
        <AuditTimeline logs={auditLogs} />
      </section>

      <section aria-label="Dữ liệu kỹ thuật" className="space-y-2 border-t border-border pt-4">
        {action.result != null && <JsonBlock title="Kết quả thực thi" value={action.result} />}
        <JsonBlock title="Nội dung (payload)" value={action.payload} />
      </section>
    </div>
  );
}

export function AIActionCenter({ onOpenConversation, focusActionId }: {
  /** Opens the conversation an action came from (the chat view of the same page). */
  onOpenConversation?: (conversationId: string) => void;
  /** Selects this action when it changes (e.g. "Xem bản tin" on the welcome screen). */
  focusActionId?: string | null;
} = {}) {
  const [items, setItems] = useState<AiActionListItem[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(focusActionId ?? null);
  useEffect(() => {
    if (focusActionId) setSelectedId(focusActionId);
  }, [focusActionId]);
  const { connected } = useSocket();
  const wide = useMediaQuery(WIDE_QUERY);
  const reloadTimerRef = useRef<number | null>(null);
  // Per-status totals for the filter rail: read-only `total` of a one-row page per status.
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const filterTouchedRef = useRef(false);

  const load = () => {
    setLoading(true);
    aiService
      // mine:false — this is meant to be the system-wide history (see the comment
      // above), not "actions I personally triggered". The backend still forces
      // non-admins back to their own regardless, so this is a no-op for them and
      // only actually widens the view for admins — but without it, an action with
      // no creator (e.g. the nightly briefing agent, created_by_user_id null) can
      // never match anyone's "mine" filter and silently never appears here.
      .listActions({ status: statusFilter || undefined, limit: 50, mine: false })
      .then((res) => setItems(res.items))
      .catch((err) => toast.error(getApiErrorMessage(err, 'Không tải được danh sách hành động.')))
      .finally(() => setLoading(false));
  };

  const loadCounts = () => {
    Promise.all(STATUS_FILTERS.map((f) =>
      aiService.listActions({ status: f.value || undefined, limit: 1, mine: false }).then((res) => [f.value, res.total ?? 0] as const)))
      .then((entries) => {
        const next = Object.fromEntries(entries);
        setCounts(next);
        // Open on what needs a decision, unless the user already picked a filter.
        if (!filterTouchedRef.current && (next.PENDING_CONFIRMATION ?? 0) > 0) {
          filterTouchedRef.current = true;
          setStatusFilter('PENDING_CONFIRMATION');
        }
      })
      .catch(() => {
        // Non-critical: the rail just shows no numbers.
      });
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  useEffect(() => {
    loadCounts();
  }, []);

  // Action lifecycle events (created/confirmed/executed/failed/cancelled) can arrive as a
  // quick burst from one confirm click — debounce so that only triggers one refetch, not N.
  useAIActionRealtime(() => {
    if (reloadTimerRef.current) window.clearTimeout(reloadTimerRef.current);
    reloadTimerRef.current = window.setTimeout(() => { load(); loadCounts(); }, 300);
  });

  useEffect(() => {
    return () => {
      if (reloadTimerRef.current) window.clearTimeout(reloadTimerRef.current);
    };
  }, []);

  const selected = items.find((item) => item.id === selectedId) ?? null;
  const chooseFilter = (value: string) => {
    filterTouchedRef.current = true;
    setStatusFilter(value);
    setSelectedId(null);
  };
  const refresh = () => { load(); loadCounts(); };
  // A new briefing waits for confirmation: show that list with it selected.
  const showCreated = (actionId: string) => {
    filterTouchedRef.current = true;
    if (statusFilter === 'PENDING_CONFIRMATION') load();
    else setStatusFilter('PENDING_CONFIRMATION');
    loadCounts();
    setSelectedId(actionId);
  };

  const pending = counts?.PENDING_CONFIRMATION ?? 0;
  const reconcile = counts?.RECONCILE_REQUIRED ?? 0;
  const lede = !counts
    ? 'Đề xuất do trợ lý soạn chỉ chạy khi có người xác nhận.'
    : pending + reconcile === 0
      ? 'Không có đề xuất nào đang chờ bạn. Lịch sử thực thi nằm ở các mục bên dưới.'
      : [pending ? `${pending} đề xuất chờ bạn xác nhận` : '', reconcile ? `${reconcile} cần đối chiếu kết quả` : ''].filter(Boolean).join(', ') + '.';
  const activeLabel = STATUS_FILTERS.find((f) => f.value === statusFilter)?.label ?? 'Tất cả';

  const filterButton = (f: (typeof STATUS_FILTERS)[number], chip: boolean) => {
    const active = statusFilter === f.value;
    const count = counts?.[f.value];
    const attention = ATTENTION_STATUSES.has(f.value) && (count ?? 0) > 0;
    return (
      <button
        key={f.value}
        type="button"
        aria-pressed={active}
        onClick={() => chooseFilter(f.value)}
        className={cn(
          'flex cursor-pointer items-center justify-between gap-3 text-left text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-ring',
          chip ? 'shrink-0 rounded-full border px-3.5 py-1.5' : 'w-full rounded-lg px-3 py-2',
          active
            ? cn('font-semibold text-primary', chip ? 'border-primary/30 bg-primary/[0.08]' : 'bg-primary/[0.08]')
            : cn('font-medium text-foreground', chip ? 'border-border bg-card hover:bg-muted/60' : 'hover:bg-muted/60'),
        )}
      >
        <span className="whitespace-nowrap">{f.label}</span>
        <span className={cn('min-w-6 rounded-full px-1.5 text-center text-[12px] tabular-nums',
          attention ? 'bg-amber-100 font-semibold text-amber-800 dark:bg-amber-500/15 dark:text-amber-300' : active ? 'text-primary' : 'text-muted-foreground')}>
          {count === undefined ? '–' : count.toLocaleString('vi-VN')}
        </span>
      </button>
    );
  };

  return (
    <div className="@container/ac flex h-full min-h-0 flex-col">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border px-4 py-3 sm:px-5">
        <p className="min-w-0 flex-1 text-[13px] text-foreground">{lede}</p>
        <span
          className="flex items-center gap-1.5 text-[12px] text-muted-foreground"
          title={connected ? 'Đang nhận cập nhật trực tiếp' : 'Mất kết nối trực tiếp, danh sách chỉ cập nhật khi bấm Làm mới'}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'bg-emerald-500' : 'bg-muted-foreground/40'}`} aria-hidden="true" />
          {connected ? 'Cập nhật trực tiếp' : 'Ngoại tuyến'}
        </span>
        <Button type="button" variant="outline" size="sm" onClick={refresh} disabled={loading} className="h-8">
          <RefreshCw className={`h-3.5 w-3.5 motion-reduce:animate-none ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
          Làm mới
        </Button>
        <NewBriefingButton onCreated={showCreated} />
        <div className="-mx-1 flex w-full gap-2 overflow-x-auto px-1 pb-0.5 [scrollbar-width:thin] @5xl/ac:hidden" role="group" aria-label="Lọc theo trạng thái">
          {STATUS_FILTERS.map((f) => filterButton(f, true))}
        </div>
      </div>

      <div className="flex min-h-0 flex-1">
        <nav aria-label="Bộ lọc hành động AI" className="hidden w-[220px] shrink-0 overflow-y-auto border-r border-border p-3 @5xl/ac:block">
          <div role="group" aria-label="Lọc theo trạng thái">
            {STATUS_FILTERS.filter((f) => f.value).map((f) => filterButton(f, false))}
            <div className="mt-3 border-t border-border pt-3">
              {STATUS_FILTERS.filter((f) => !f.value).map((f) => filterButton(f, false))}
            </div>
          </div>
          <dl className="mt-4 space-y-2 border-t border-border px-3 pt-3 text-[12px] leading-relaxed text-muted-foreground">
            <div><dt className="font-medium text-foreground">Chờ xác nhận</dt><dd>Trợ lý đã soạn xong, chỉ chạy khi bạn bấm xác nhận.</dd></div>
            <div><dt className="font-medium text-foreground">Chờ đối chiếu</dt><dd>Không chắc đề xuất đã chạy xong. Quản trị viên kiểm tra ở nghiệp vụ đích rồi ghi nhận.</dd></div>
            <div><dt className="font-medium text-foreground">Mức rủi ro</dt><dd>Ảnh hưởng nếu thực thi: thấp, vừa hoặc cao.</dd></div>
          </dl>
        </nav>

        <section aria-label={`Hành động: ${activeLabel}`} className={cn('min-h-0 overflow-y-auto', wide ? 'w-[380px] shrink-0 border-r border-border' : 'flex-1')}>
          <h2 className="px-4 pb-2 pt-4 font-display text-[16px] font-semibold tracking-tight text-foreground sm:px-5">
            {activeLabel}
            {counts?.[statusFilter] !== undefined && <span className="ml-2 font-sans text-[13px] font-normal text-muted-foreground">{counts[statusFilter].toLocaleString('vi-VN')}</span>}
          </h2>
          {loading && items.length === 0 ? (
            <ul className="divide-y divide-border border-t border-border" aria-label="Đang tải">
              {[0, 1, 2, 3].map((i) => (
                <li key={i} className="space-y-2 px-4 py-3.5 sm:px-5">
                  <span className="block h-3.5 w-3/4 rounded bg-muted" />
                  <span className="block h-3 w-1/3 rounded bg-muted" />
                </li>
              ))}
            </ul>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center border-t border-border px-6 py-16 text-center">
              <Inbox className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
              <p className="mt-3 text-[14px] font-medium text-foreground">Chưa có hành động nào</p>
              <p className="mt-1 max-w-xs text-[13px] text-muted-foreground">
                {statusFilter ? 'Không có hành động nào ở trạng thái này.' : 'Các hành động AI đề xuất sẽ xuất hiện ở đây để bạn xác nhận và theo dõi.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {items.map((item) => {
                const active = item.id === selectedId;
                return (
                  <li key={item.id}>
                    <button type="button" onClick={() => setSelectedId(active && !wide ? null : item.id)}
                      aria-current={active ? 'true' : undefined}
                      className={cn('flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:px-5',
                        active ? 'bg-primary/[0.07]' : 'hover:bg-muted/50')}>
                      <TypeTile type={item.type} />
                      <span className="min-w-0 flex-1">
                        <span className="line-clamp-2 text-[14px] font-medium leading-snug text-foreground">{item.summary}</span>
                        <span className="mt-0.5 block text-[12px] text-muted-foreground">
                          {AI_ACTION_TYPE_LABEL[item.type] ?? item.type}, <time dateTime={item.created_at} title={formatDate(item.created_at)}>{relative(item.created_at)}</time>
                          , {(AI_ACTION_RISK_LABEL[item.risk] ?? item.risk).toLocaleLowerCase('vi')}
                        </span>
                        {item.status === 'RECONCILE_REQUIRED' && (
                          <span className="mt-0.5 block text-[12px] text-muted-foreground">
                            Người tạo: {item.created_by_user_id ? item.created_by_user_id.slice(0, 8) : 'hệ thống'}
                            {item.error_message ? <span className="line-clamp-1">Lý do: {item.error_message}</span> : null}
                          </span>
                        )}
                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                          <StatusBadge label={AI_ACTION_STATUS_LABEL[item.status] ?? item.status} variant={getStatusVariant('aiAction', item.status)} dot />
                        </span>
                      </span>
                      <ChevronRight className={cn('mt-1 h-4 w-4 shrink-0 text-muted-foreground', active && 'text-primary')} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {wide && (
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
            {selected ? (
              <ActionDetailPanel key={selected.id} actionId={selected.id} onOpenConversation={onOpenConversation} />
            ) : (
              <div className="mx-auto max-w-md px-8 py-16">
                <h3 className="font-display text-[18px] font-semibold tracking-tight text-foreground">Chọn một hành động ở danh sách</h3>
                <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">
                  Khung này hiện nội dung đề xuất, nút xác nhận hoặc từ chối khi đề xuất đang chờ, lỗi nếu có, lịch sử audit và dữ liệu kỹ thuật.
                </p>
                {pending > 0 && statusFilter !== 'PENDING_CONFIRMATION' && (
                  <Button type="button" variant="outline" size="sm" className="mt-4" onClick={() => chooseFilter('PENDING_CONFIRMATION')}>
                    Xem {pending} đề xuất chờ xác nhận
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {!wide && (
        <Sheet open={Boolean(selected)} onOpenChange={(open) => { if (!open) setSelectedId(null); }}>
          <SheetContent side="right" className="w-full gap-0 overflow-y-auto p-0 sm:max-w-lg">
            <SheetTitle className="sr-only">{selected?.summary ?? 'Chi tiết hành động'}</SheetTitle>
            <SheetDescription className="sr-only">Chi tiết, xác nhận và lịch sử audit của hành động AI.</SheetDescription>
            {selected && <ActionDetailPanel key={selected.id} actionId={selected.id} onOpenConversation={onOpenConversation} />}
          </SheetContent>
        </Sheet>
      )}
    </div>
  );
}
