import type { AiVerification } from '@/lib/copilot-verification';
import { aiAPI, getToken } from './http-clients';
import { readHttpError, type AiExplainability, type BookAvailability, type TurnImage } from './ai-experience';
import { postWithProgress, type LookupProgressEvent } from './lookup-progress-stream';

export interface RecommendationResponse {
  recommendations: Array<{
    title: string;
    description: string;
    priority: 'HIGH' | 'MEDIUM' | 'LOW';
    category: string;
  }>;
}

export interface BookSummaryResponse {
  description: string;
  web_context_used: boolean;
}

export interface SummaryViRequest {
  title: string;
  author?: string;
  publisher?: string;
  description?: string;
  categories?: string[];
}

export interface SummaryViResponse {
  summaryVi: string;
  keywords: string[];
  ai_provider: string;
}

export interface LookupBookByIsbnRequest {
  isbn: string;
  generateVietnameseSummary?: boolean;
}

export type IsbnSourceName =
  | 'catalog' | 'googleBooks' | 'openLibrary' | 'loc' | 'dnb' | 'ppdvn' | 'fahasa' | 'tiki'
  | 'nhanam' | 'dinhTi' | 'thaiHa' | 'vanLang'
  | 'ipm' | 'kimDong' | 'azVietnam' | 'omegaPlus' | 'tanViet' | 'alphaBooks'
  | 'phuongNam' | 'nhanVan' | 'minhLong' | 'bizbooks' | 'webSearch' | 'aiWebSearch';

/** How a source's value was pulled out - structured API/JSON-LD is most reliable,
 *  an AI-inferred value the least (see services/ai-service/isbn_fusion.py). */
export type IsbnExtractionMethod = 'api_structured' | 'json_ld' | 'dom' | 'snippet_regex' | 'title_match' | 'llm_grounded' | 'llm_derived';

/** Why Evidence Fusion picked (or didn't pick) this field's value - see
 *  services/ai-service/isbn_fusion.py's reasonCodes. */
export type IsbnFieldReasonCode =
  | 'MULTI_SOURCE_AGREEMENT' | 'SINGLE_SOURCE' | 'SOURCE_CONFLICT' | 'MINORITY_DISAGREEMENT'
  | 'LLM_ONLY_EVIDENCE_REJECTED' | 'NO_SOURCE_RESPONDED' | 'CATEGORY_UNION' | 'RICHEST_DESCRIPTION'
  | 'PROMOTIONAL_DESCRIPTION_REJECTED';

/** One competing value group for a field - e.g. two sources naming a different
 *  publisher each form their own candidate, ranked by `support`. */
export interface IsbnFieldCandidate {
  value: unknown;
  sources: IsbnSourceName[];
  support: number;
}

/** A single source's raw contribution to a field, with its own reliability -
 *  richer than `confirmations` (which only has source + value). */
export interface IsbnFieldEvidenceItem {
  source: IsbnSourceName;
  value: unknown;
  method: IsbnExtractionMethod;
  reliability: number;
  sourceUrl?: string;
}

export interface IsbnFieldEvidence {
  selectedValue: string | string[] | number | null;
  selectedSource: IsbnSourceName | null;
  confirmations: Array<{
    source: IsbnSourceName; value: unknown; sourceUrl?: string;
    /** Two-round provenance (services/ai-service/isbn_rounds.py). */
    retrievedAt?: string; verification?: IsbnVerification; matchConfidence?: number;
    round?: 1 | 2; normalizedValue?: unknown;
  }>;
  selectionReason?: { sourceReliability: number; agreementCount: number; conflictCount: number };
  /** INITIAL = found by the first lookup; TARGETED = recovered afterwards for a missing/weak field. */
  selectedPhase?: IsbnRetrievalPhase;
  /** Evidence Fusion provenance (ISBN_FUSION_MODE=evidence, the default) - absent on an
   *  older cached response or when ISBN_FUSION_MODE=prior. */
  reasonCodes?: IsbnFieldReasonCode[];
  candidates?: IsbnFieldCandidate[];
  evidence?: IsbnFieldEvidenceItem[];
}

export type IsbnRetrievalPhase = 'INITIAL' | 'TARGETED';

export type IsbnFieldStatus = 'MISSING' | 'LOW_CONFIDENCE' | 'CONFLICTED' | 'SUFFICIENT';

export interface IsbnLookupSource {
  name: IsbnSourceName;
  enabled: boolean;
  /** SKIPPED = not called because the metadata was already good enough. */
  /** MISMATCH = the record shows another code; DIFFERENT_EDITION = same title, other ISBN;
   *  PAUSED = the site blocked us (403/429) recently, so it is not asked until the pause ends. */
  status: 'SUCCESS' | 'NOT_FOUND' | 'TIMEOUT' | 'ERROR' | 'DISABLED' | 'SKIPPED' | 'MISMATCH' | 'DIFFERENT_EDITION' | 'PAUSED';
  durationMs: number;
  sourceUrl?: string;
  phase?: IsbnRetrievalPhase;
  reasons?: string[];
  /** Two-round search: 1 = identified the book by its code, 2 = cross-check. */
  round?: 1 | 2;
  query?: 'code' | 'title' | '-';
  attempts?: number;
  verification?: IsbnVerification;
  matchConfidence?: number;
  retrievedAt?: string;
  /** Why the source was skipped or disabled (e.g. "INACTIVE: ..."). */
  reason?: string;
  error?: string;
  /** "title" = found by the identified book's title, not by the scanned code. */
  matchedBy?: 'title';
}

/** How a source's record was tied to the scanned code. */
export type IsbnVerification = 'CODE_MATCH' | 'TITLE_MATCH' | 'CODE_IN_SNIPPET';

/** Summary of the two-round search (verification in the lookup response). */
export interface IsbnSearchVerification {
  round1: {
    order: IsbnSourceName[];
    matchedSource: IsbnSourceName | null;
    matchedUrl?: string | null;
    attempts: Array<{ source: IsbnSourceName; status: IsbnLookupSource['status']; durationMs: number; attempts: number; reason?: string; error?: string }>;
  };
  round2Ran: boolean;
  totalSourcesChecked: number;
  sourcesFound: number;
  sourcesNotFound: number;
  sourcesFailed: number;
  sourcesRejected: number;
  foundSources: IsbnSourceName[];
  notFoundSources: IsbnSourceName[];
  failedSources: IsbnSourceName[];
  rejectedSources: IsbnSourceName[];
  disabledSources: IsbnSourceName[];
  verifiedFields: string[];
  conflictedFields: string[];
  crossSourceVerified: boolean;
}

export interface IsbnMetadataCoverage {
  foundFields: number;
  totalFields: number;
  ratio: number;
  weightedRatio: number;
  byTier: Record<string, { found: number; total: number }>;
}

export interface IsbnRetrievalTrace {
  mode: string;
  providerCalls: number;
  stopReason: string;
  recoveredFields: string[];
  remainingGaps: string[];
  qualityBefore: number;
  qualityAfter: number;
  elapsedMs: number;
}

export interface IsbnConflict {
  field: string;
  selectedValue: unknown;
  alternatives: Array<{ source: IsbnSourceName; value: unknown }>;
}

/** ai-service isbn_matching.cross_identify. */
export interface CrossLookup {
  direction: 'EAN_TO_ISBN' | 'ISBN_TO_EAN';
  scannedCode: string;
  status: 'VERIFIED' | 'REVIEW_REQUIRED' | 'CONFLICTED' | 'NOT_FOUND';
  /** The linked ISBN-13 (EAN_TO_ISBN) or retail EAN-13 (ISBN_TO_EAN); null unless one code was linked. */
  value: string | null;
  isbn10: string | null;
  /** basis absent = the record states both codes; set = a legal-deposit row matched by title + publisher (+ authors). */
  evidence: Array<{ source: string; codes: string[]; sourceUrl?: string | null; title?: string | null; publisher?: string | null; publishedDate?: string | null;
    basis?: 'TITLE_PUBLISHER_AUTHOR' | 'TITLE_PUBLISHER' }>;
  /** Every linked code (a book reprinted under new ISBNs, or sold under several EANs), preferred first. */
  candidates?: CrossLookupCandidate[];
  /** The one candidate whose year is the edition's year: a hint for the reviewer, never applied by itself. */
  preferred?: string | null;
  reasons: string[];
}

export interface CrossLookupCandidate {
  value: string;
  isbn10: string | null;
  sources: string[];
  titles: string[];
  publisher: string | null;
  /** The distributor that partnered the NXB (legal-deposit register). */
  partner: string | null;
  /** Deposit years (register) or the listing's year (store). */
  years: number[];
  depositDates: string[];
  sourceUrl: string | null;
  basis: 'TITLE_PUBLISHER_AUTHOR' | 'TITLE_PUBLISHER';
  preferred: boolean;
}

export interface LookupBookByIsbnResponse {
  intelligence?: import('./metadata-pipeline-types').MetadataPipeline;
  translator?: string[];
  success: boolean;
  found: boolean;
  isbn: string;
  isbn13?: string | null;
  isbn10?: string | null;
  title: string | null;
  subtitle: string | null;
  authors: string[];
  publisher: string | null;
  publishedDate: string | null;
  description: string | null;
  categories: string[];
  language: string | null;
  pageCount: number | null;
  thumbnail: string | null;
  source: {
    catalog?: boolean;
    googleBooks: boolean;
    openLibrary: boolean;
    loc?: boolean;
    dnb?: boolean;
    ppdvn?: boolean;
    fahasa?: boolean;
    tiki?: boolean;
    nhanam?: boolean;
    dinhTi?: boolean;
    thaiHa?: boolean;
    vanLang?: boolean;
    ipm?: boolean;
    kimDong?: boolean;
    azVietnam?: boolean;
    omegaPlus?: boolean;
    tanViet?: boolean;
    alphaBooks?: boolean;
    phuongNam?: boolean;
    nhanVan?: boolean;
    minhLong?: boolean;
    bizbooks?: boolean;
    webSearch?: boolean;
    aiWebSearch?: boolean;
    aiSummary: string;
  };
  confidence: {
    overall: number;
    catalog?: number;
    googleBooks: number;
    openLibrary: number;
    loc?: number;
    dnb?: number;
    ppdvn?: number;
    fahasa?: number;
    tiki?: number;
    nhanam?: number;
    dinhTi?: number;
    thaiHa?: number;
    vanLang?: number;
    ipm?: number;
    kimDong?: number;
    azVietnam?: number;
    omegaPlus?: number;
    tanViet?: number;
    alphaBooks?: number;
    phuongNam?: number;
    nhanVan?: number;
    minhLong?: number;
    bizbooks?: number;
    webSearch?: number;
    aiWebSearch?: number;
  };
  summaryVi: string | null;
  keywords: string[];
  manualEntryRequired: boolean;
  reason?: string;
  /** What the looked-up code is (ai-service `_code_kind`); absent on results cached before it existed. */
  codeKind?: 'ISBN13' | 'ISBN10' | 'EAN13' | 'INVALID';
  /** EAN-13 -> ISBN (or ISBN -> retail EAN-13) from source records that state both codes. */
  crossLookup?: CrossLookup;
  /** Set when no source carries the code ("Không tìm thấy thông tin sách theo mã đã nhập."). */
  message?: string;
  verification?: IsbnSearchVerification;
  /** True when a re-lookup found nothing and the last verified result was returned instead. */
  servedFromStore?: boolean;
  /** Sources that agree on each field's selected value. */
  fieldSources?: Record<string, IsbnSourceName[]>;
  fieldEvidence?: Record<string, IsbnFieldEvidence>;
  fieldConfidence?: Record<string, number>;
  sources?: IsbnLookupSource[];
  conflicts?: IsbnConflict[];
  /** Same fields as conflicts[].map(c => c.field), exposed directly for a quick lookup
   *  (e.g. tagging a field's own evidence card) without re-deriving it from conflicts[]. */
  conflictedFields?: string[];
  metadataQualityScore?: number;
  processingTimeMs?: number;
  /** `found` means the book was identified; completeness is described by the fields below. */
  metadataCoverage?: IsbnMetadataCoverage;
  fieldStatus?: Record<string, IsbnFieldStatus>;
  missingFields?: string[];
  lowConfidenceFields?: string[];
  needsEnrichment?: boolean;
  retrieval?: IsbnRetrievalTrace;
}

export interface PostIsbnAiSuggestions {
  description: string | null;
  summaryVi: string | null;
  keywords: string[];
  categories: string[];
  qualityWarnings: string[];
  provider: string;
  confidence: number;
}

export interface EnrichBookAfterIsbnRequest {
  isbn: string;
  existingCategories?: string[];
  verifiedMetadata?: Record<string, unknown>;
}

export interface EnrichBookAfterIsbnResponse {
  success: boolean;
  lookup: LookupBookByIsbnResponse;
  aiSuggestions: PostIsbnAiSuggestions;
  authorNormalization?: unknown[];
  publisherNormalization?: unknown;
  categoryNormalization?: unknown[];
  authorityMatches?: Record<string, unknown>;
  qualityWarnings?: string[];
  explanation?: Record<string, unknown>;
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface AssistantToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface AiEvidenceItem {
  label: string;
  source_type: string;
  tool_name: string;
  metric: string;
  value: unknown;
  unit?: string;
  description?: string;
}

/** Built by the copilot backend from tool data - never from the model. */
export interface AiRecommendation {
  title: string;
  action: string;
  priority?: string | null;
  metrics: Array<{ label: string; value: unknown; unit?: string }>;
  reason: string;
  risks: string[];
  confidence: { level: string; basis: string };
  source: string;
  retrieved_at: string;
}

export interface AssistantPlanSummary {
  intent: string;
  requested_analysis: string;
  clarification_needed: boolean;
  is_followup: boolean;
  carried_over: string[];
  assumptions: string[];
  time_range?: { label: string; start: string; end: string } | null;
  comparison_period?: { label: string; start: string; end: string } | null;
}

export type AiClaimKind = 'FACT' | 'INFERENCE' | 'ASSUMPTION' | 'UNKNOWN';

/** One explained statement, built by the backend from tool data (copilot_explain.py). */
export interface AiExplanationClaim {
  kind: AiClaimKind;
  statement: string;
  evidence: Array<{ label: string; value: unknown; unit?: string; source?: string }>;
  meaning: string;
  /** CAO / TRUNG BÌNH / THẤP for FACT and INFERENCE; null for ASSUMPTION and UNKNOWN. */
  certainty: string | null;
  basis: string;
}

export interface AiExplanation {
  mode: string;
  style: string[];
  headline: string;
  certainty: string | null;
  claims: AiExplanationClaim[];
  alternatives: Array<{ option: string; outcome: string; tradeoff: string }>;
  limits: string[];
  next_actions: string[];
  counts: Record<AiClaimKind, number>;
  flags: string[];
  /** False for a plain lookup with nothing assumed or unknown - no "why" panel. */
  display: boolean;
  language_flags?: Array<{ phrase: string; reason: string }>;
}

export interface AssistantExtras {
  suggested_followups?: string[];
  caveats?: string[];
  recommendations?: AiRecommendation[];
  data_as_of?: string | null;
  explanation?: AiExplanation | null;
  /** AI Copilot 3.0: validated chart/table specs built by the backend from tool
   * data. Typed loosely on purpose - always pass through sanitizeVisualizations()
   * before rendering (live answers and reopened history alike). */
  visualizations?: unknown[];
  visualization_notes?: string[];
  /** AI Copilot 3.1: semantic faithfulness of the final answer (copilot_faithfulness.py). */
  faithfulness?: AiFaithfulness | null;
  /** AI Copilot 3.2: structured decision verification (copilot_verification.py). */
  verification?: AiVerification | null;
  /** Phase 6: structured decision for a reorder decision / what-if, built from tool data (copilot_decision.py). */
  decision?: AiDecision | null;
  /** Inventory rebalancing: result of confirming a draft from the chat ("Tôi xác nhận"). */
  execution?: AiExecution | null;
  /** Inventory rebalancing: stages the turn really completed (copilot_rebalance_decision.timeline). */
  timeline?: AiTimelineStage[];
}

export interface AiTimelineStage {
  key: string;
  label: string;
  status: 'done' | 'failed' | 'skipped' | 'warning' | string;
  at?: string;
}

export interface AiRebalanceTransfer {
  variant_id: string;
  title: string;
  quantity: number;
  from_warehouse?: string | null;
  to_warehouse?: string | null;
  source_available_after?: number | null;
  source_protected_qty?: number | null;
  permission: 'EXECUTABLE' | 'COLLABORATIVE' | string;
  permission_reason?: string | null;
}

export interface AiRebalancePurchase {
  variant_id: string;
  title: string;
  quantity: number;
  warehouse?: string | null;
  cost_vnd?: number | null;
  lead_time_days?: number | null;
  permission: 'EXECUTABLE' | 'PROPOSAL_ONLY' | string;
}

export interface AiRebalanceOption {
  code: string;
  label: string;
  is_best: boolean;
  is_executable: boolean;
  total_shortage_qty: number;
  transfer_qty: number;
  purchase_qty: number;
  covered_qty: number;
  remaining_shortage_qty: number;
  remaining_high_priority_qty: number;
  shortage_covered_pct: number;
  purchase_cost_vnd: number;
  transfer_cost_vnd: number | null;
  budget_vnd: number | null;
  remaining_budget_vnd: number | null;
  collaborative_transfer_lines: number;
  response_days: number | null;
  risk_level: string;
  risks: string[];
}

export interface AiRebalanceWarehouse {
  warehouse_id: string;
  warehouse: string;
  access: 'WRITE' | 'READ' | string;
  variants_tracked: number;
  shortage_variants: number;
  shortage_qty: number;
  surplus_variants: number;
  surplus_qty: number;
  available_qty?: number | null;
  forecast_demand_qty: number;
  incoming_qty: number;
  outgoing_qty: number;
}

export interface AiRebalanceSide {
  budget_vnd: number | null;
  best_option: string | null;
  shortage_covered_pct: number | null;
  remaining_shortage_qty: number | null;
  purchase_cost_vnd: number | null;
  transfer_qty: number | null;
  purchase_qty: number | null;
  remaining_budget_vnd: number | null;
  what_if?: Record<string, unknown>;
}

/** Decision object of a rebalancing turn (copilot_rebalance_decision.build): figures from analytics only. */
export interface AiRebalanceDecision {
  kind: 'rebalance';
  error?: string;
  permission_denied?: boolean;
  scope_unavailable?: boolean;
  focus?: string[];
  conclusion?: string | null;
  /** The plan covers this one book only (cover photo / named title); absent = every book. */
  book?: { id: string; title: string } | null;
  notice?: string | null;
  scope?: Array<{ warehouse_id: string; warehouse: string; access: string }>;
  diagnosis?: {
    warehouses_analyzed: number;
    shortage_variants: number;
    surplus_variants: number;
    shortage_qty: number;
    surplus_qty: number;
    forecast_demand_qty: number;
    per_warehouse: AiRebalanceWarehouse[];
  };
  options?: AiRebalanceOption[];
  recommendation?: { best_business_option: string | null; executable_option: string | null; rule: string | null;
    best_label?: string | null; executable_label?: string | null };
  transfers?: AiRebalanceTransfer[];
  purchases?: AiRebalancePurchase[];
  budget_vnd?: number | null;
  exact_transfer?: { requested_quantity: number; feasible_quantity: number; feasible: boolean } | null;
  what_if?: Record<string, unknown>;
  comparison?: {
    base: AiRebalanceSide; current: AiRebalanceSide; diff: Record<string, number | null>;
    /** The plan the user can carry out alone, when it is not the best one. */
    executable?: { label: string; code: string; base: Partial<AiRebalanceSide>; current: Partial<AiRebalanceSide>; diff: Record<string, number | null> };
  } | null;
  assumptions?: string[];
  data_quality?: { transfer_lead_time_days?: number | null; transfer_lead_time_samples?: number; unpriced_variants?: number };
  evidence?: { source?: string | null; retrieved_at?: string | null };
  verification?: string | null;
}

export interface AiExecutionResult {
  message?: string;
  created_transfers?: Array<{ label: string; number: string | null; status: string | null; quantity?: number; lines?: number }>;
  created_purchase_requests?: Array<{ label: string; number: string | null; status: string | null; quantity?: number }>;
  already_created?: Array<{ kind: string; label: string; number: string | null; status: string | null }>;
  skipped?: Array<{ kind: string; label: string; reason: string }>;
  failed_items?: Array<{ kind?: string; title: string; error: string }>;
  proposals?: Array<{ kind: string; title: string; quantity: number; from_warehouse?: string; to_warehouse?: string; warehouse?: string; reason: string }>;
  next_steps?: string[];
  needs_reconciliation?: boolean;
}

export interface AiExecution {
  action_id: string | null;
  status: string | null;
  result?: AiExecutionResult | null;
  error?: string;
}

export interface AiDecisionOption {
  label: string;
  budget_vnd: number | null;
  funded_cost: number | null;
  remaining_vnd: number | null;
  funded_lines: number | null;
  funded_qty: number | null;
  expected_service_pct: number | null;
  unfunded_high_priority: number | null;
  funded_items: Array<{ title: string; funded_qty: number | null; estimated_cost: number | null }>;
  pros: string[];
  cons: string[];
  is_least_risk: boolean;
  /** 'condition': a what-if about the world (supplier delay), shown for its impact, not an option to choose. */
  kind?: 'choice' | 'condition' | string;
}

export interface AiDecision {
  kind: 'BUDGET_DECISION' | string;
  conclusion: string;
  data_points: Array<{ label: string; value: number; unit: string; source: string }>;
  options: AiDecisionOption[];
  risks: string[];
  assumptions: string[];
  recommendation: { option: string; condition: string; basis?: string | null };
  evidence: Array<{ source: string; as_of?: string | null; rule?: string | null }>;
  verification: { status: string | null; safe_to_act: boolean };
  next_step: { type: string; option: string; label: string; message: string; note: string } | null;
}

export interface AiFaithfulness {
  status: 'passed' | 'repaired' | 'retried_passed' | 'warning' | 'fallback' | string;
  retried: boolean;
  issues: Array<{ type: string; phrase: string; detail: string; blocking: boolean; label: string }>;
  latency_ms?: number;
}

export interface AssistantResponse extends AssistantExtras {
  answer: string;
  tools_used: AssistantToolCall[];
  data: Record<string, unknown>;
  conversation_id?: string | null;
  grounding_warning?: string | null;
  pending_action?: PendingAction | null;
  evidence?: AiEvidenceItem[];
  retrieval_warnings?: string[];
  plan?: AssistantPlanSummary | null;
  explainability?: AiExplainability | null;
  image_context?: ImageContextSummary | null;
}

export interface PendingAction {
  id: string;
  type: string;
  status: string;
  summary: string;
  payload: any;
  risk: 'LOW' | 'MEDIUM' | 'HIGH' | string;
  requires_confirmation: boolean;
  allowed_roles: string[];
  allowed_permissions?: string[];
  sources?: Array<{ name: string; endpoint?: string; status?: string }>;
  intent?: string;
  warnings?: string[];
  expires_at?: string;
  requires_review?: boolean;
  created_at?: string;
  created_by_roles?: string[];
}

export interface ConfirmActionResponse {
  success: boolean;
  action_id: string;
  status: string;
  message: string;
  result?: any;
}

export interface AiActionListItem {
  id: string;
  type: string;
  status: string;
  summary: string;
  risk: string;
  requires_review: boolean;
  created_by_user_id: string | null;
  created_at: string;
  expires_at: string;
  conversation_id: string | null;
  /** Why the action failed or awaits reconciliation. */
  error_message?: string | null;
  /** The warehouse a nightly briefing is about; null for the whole-system one. */
  warehouse_id?: string | null;
}

export interface AiActionDetail extends AiActionListItem {
  payload: any;
  requires_confirmation: boolean;
  allowed_roles: string[];
  allowed_permissions: string[];
  sources: Array<{ name: string; endpoint?: string; status?: string }>;
  intent?: string | null;
  created_from_message?: string | null;
  warnings: string[];
  created_by_roles: string[];
  confirmed_by_user_id: string | null;
  cancelled_by_user_id: string | null;
  result: any;
  error_message: string | null;
  updated_at: string;
  confirmed_at: string | null;
  executed_at: string | null;
  cancelled_at: string | null;
  failed_at: string | null;
  expired_at: string | null;
}

export interface AiAuditLogEntry {
  event_type: string;
  actor_user_id: string | null;
  actor_roles: string[];
  old_status: string | null;
  new_status: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export interface AiConversationSummary {
  conversation_id: string;
  title: string | null;
  status: string;
  last_intent: string | null;
  created_at: string;
  updated_at: string;
  last_message_at: string | null;
}

export interface AiMessageRecord {
  role: 'user' | 'assistant' | 'system' | 'tool';
  content: string | null;
  tool_calls: AssistantToolCall[] | null;
  tool_results: Record<string, unknown> | null;
  data: Record<string, unknown> | null;
  pending_action_id: string | null;
  grounding_warning: string | null;
  sources: unknown[] | null;
  extras?: AssistantExtras | null;
  created_at: string;
}

export interface ChatResponse {
  reply: string;
  ai_provider: string;
  intent?: string;
  context_sources?: Array<{ name: string; endpoint?: string; status?: string }>;
  retrieval_warnings?: string[];
  pending_action?: PendingAction | null;
  /** Phase F: the unified evidence contract and the photo this turn used (both optional). */
  explainability?: AiExplainability | null;
  image_context?: ImageContextSummary | null;
}

export interface ImageContextSummary {
  attachment_id: string;
  used: boolean;
  status: string;
  book?: { book_id: string; title: string | null; authors?: string[]; isbn?: string | null } | null;
  availability?: BookAvailability | null;
}

export interface SystemContext {
  summary?: {
    totalBooks: number;
    totalUnits: number;
    lowStock: number;
    outOfStock: number;
    activeLoans: number;
    overdueLoans: number;
    totalFines: number;
  };
  books?: { title: string; author?: string; quantity: number }[];
  recentLoans?: {
    loan_number: string;
    customer_name: string;
    status: string;
    due_date: string;
  }[];
  recentFines?: {
    customer_name: string;
    fine_type: string;
    amount: number;
    status: string;
  }[];
  recentMovements?: {
    movement_type: string;
    book_title: string;
    quantity: number;
    warehouse_name: string;
  }[];
}

export interface AIRecommendation {
  book_id: string;
  title: string;
  author: string;
  category: string;
  reason: string;
  score: number;
  /** Per-component contribution to `score`, computed server-side (never by the LLM). */
  breakdown?: {
    semantic: number | null;
    affinity: number | null;
    quality: number | null;
    /** null when stock is unknown (V2 never fakes it). */
    availability: number | null;
    /** V2 only: the remaining signals and their contribution relative to the reader's average candidate. */
    collaborative?: number | null;
    popularity?: number | null;
    recency?: number | null;
    author?: number | null;
    final_score?: number;
    contributions?: Record<string, number>;
  };
  /** V2 only: ranking tier derived from which signals lifted the book. */
  tier?: 'STRONG' | 'GOOD' | 'EXPLORE';
  /** V2 only: facts behind the recommendation (MATCHED_CATEGORY, SIMILAR_USERS_LIKED, ...). */
  reason_codes?: string[];
}

export interface AIRecommendationsResult {
  recommendations: AIRecommendation[];
  ai_provider: string;
  /**
   * False when the caller has no reading history to personalise from (no customer
   * profile, or no loans/wishlist/ratings yet). The UI must say so rather than
   * presenting a library-wide list as if it were personal.
   */
  personalized: boolean;
  basis: {
    loans_used: number;
    wishlist_used: number;
    ratings_used: number;
    loans_status: number | null;
    global_interactions?: number;
    candidate_pool?: number;
  };
  semantic_used: boolean;
  /** Which ranker answered (RECOMMENDATION_MODEL on ai-service). */
  model?: 'v1' | 'v2';
}

export interface ReadingStatsResponse {
  total_books: number;
  avg_borrow_days: number;
  streak_months: number;
  monthly_data: { month: string; count: number }[];
  top_categories: { name: string; count: number }[];
  top_authors: { name: string; count: number }[];
  badges: { id: string; name: string; icon: string; description: string }[];
}

export type EnrichMode =
  | 'keywords'
  | 'short_summary'
  | 'normalize_description'
  | 'suggest_categories'
  | 'quality_check';

export interface EnrichBookMetadataRequest {
  title: string;
  authors: string[];
  publisher?: string;
  description?: string;
  categories: string[];
  existingCategories?: string[];
  /** The book's language, for quality_check (a foreign-language book is not warned for not being Vietnamese). */
  language?: string;
  mode: EnrichMode;
}

export interface EnrichBookMetadataResponse {
  success: boolean;
  mode: string;
  ai_provider: string;
  keywords: string[];
  shortSummary: string | null;
  normalizedDescription: string | null;
  suggestedCategories: string[];
  qualityWarnings: string[];
  confidence: number;
}

export interface BriefingScope {
  warehouse_id: string | null;
  name: string;
}

export const aiService = {
  getRecommendations: async (): Promise<RecommendationResponse> => {
    const response = await aiAPI.get('/recommendations');
    return response.data;
  },

  generateBookSummary: async (title: string, author: string): Promise<BookSummaryResponse> => {
    const response = await aiAPI.post('/generate-book-summary', {
      title,
      author,
    });
    return response.data;
  },

  lookupBookByIsbn: async (
    payload: LookupBookByIsbnRequest,
  ): Promise<LookupBookByIsbnResponse> => {
    const response = await aiAPI.post('/lookup-book-by-isbn', {
      isbn: payload.isbn,
      generateVietnameseSummary: Boolean(payload.generateVietnameseSummary),
    });
    return response.data;
  },

  isbnIntelligence: async (
    payload: LookupBookByIsbnRequest,
  ): Promise<LookupBookByIsbnResponse> => {
    const response = await aiAPI.post('/isbn-intelligence', {
      isbn: payload.isbn,
      generateVietnameseSummary: Boolean(payload.generateVietnameseSummary),
    });
    return response.data;
  },

  enrichBookAfterIsbn: async (
    payload: EnrichBookAfterIsbnRequest,
  ): Promise<EnrichBookAfterIsbnResponse> => {
    const response = await aiAPI.post('/enrich-book-after-isbn', {
      isbn: payload.isbn,
      existingCategories: payload.existingCategories || [],
      verifiedMetadata: payload.verifiedMetadata,
    });
    return response.data;
  },

  /** Same lookup as enrichBookAfterIsbn, with live progress events (SSE). Throws
   *  ProgressStreamUnavailable when the channel cannot deliver a result, so the
   *  caller can fall back to enrichBookAfterIsbn. */
  enrichBookAfterIsbnWithProgress: async (
    payload: EnrichBookAfterIsbnRequest,
    options: { signal: AbortSignal; onProgress: (event: LookupProgressEvent) => void },
  ): Promise<EnrichBookAfterIsbnResponse> => postWithProgress<EnrichBookAfterIsbnResponse>(
    '/enrich-book-after-isbn/stream',
    { isbn: payload.isbn, existingCategories: payload.existingCategories || [], verifiedMetadata: payload.verifiedMetadata },
    options,
  ),

  generateSummaryVi: async (payload: SummaryViRequest): Promise<SummaryViResponse> => {
    const response = await aiAPI.post('/generate-summary-vi', payload);
    return response.data;
  },

  askAssistant: async (message: string, conversationId?: string): Promise<AssistantResponse> => {
    const response = await aiAPI.post('/assistant', {
      message,
      conversation_id: conversationId || null,
    });
    return response.data;
  },

  // Streams the assistant's answer token-by-token via SSE instead of waiting for the
  // whole 60-120s+ tool-calling loop to finish. Same fetch()-over-EventSource rationale
  // as chatStream: needs a POST body and Authorization header.
  askAssistantStream: async (
    message: string,
    conversationId: string | undefined,
    handlers: {
      onToken: (text: string) => void;
      onDone: (data: AssistantResponse) => void;
      onError: (error: unknown) => void;
      /** Copilot 3.2: the streamed text is a draft being checked against the data. */
      onStatus?: (stage: string) => void;
      /** Aborting stops the request quietly: no onError, no onDone. */
      signal?: AbortSignal;
      /** Phase F: a photo identified by /vision/identify (server checks ownership). */
      image?: TurnImage;
    },
  ): Promise<void> => {
    try {
      const token = getToken();
      const baseURL = aiAPI.defaults.baseURL || '';
      const response = await fetch(`${baseURL}/assistant/stream`, {
        method: 'POST',
        signal: handlers.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message,
          conversation_id: conversationId || null,
          ...(handlers.image ?? {}),
        }),
      });
      if (!response.ok || !response.body) {
        throw await readHttpError(response, `Assistant stream request failed with status ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const rawEvent of events) {
          let eventName = 'message';
          let data = '';
          for (const line of rawEvent.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) data = line.slice(5).trim();
          }
          if (!data) continue;
          const parsed = JSON.parse(data);
          if (eventName === 'token') {
            handlers.onToken(parsed.text ?? '');
          } else if (eventName === 'status') {
            handlers.onStatus?.(parsed.stage ?? '');
          } else if (eventName === 'done') {
            handlers.onDone(parsed as AssistantResponse);
          }
        }
      }
    } catch (error) {
      if (handlers.signal?.aborted) return;
      handlers.onError(error);
    }
  },

  chat: async (
    message: string,
    conversationHistory: ChatMessage[] = [],
    systemContext?: SystemContext,
  ): Promise<ChatResponse> => {
    const response = await aiAPI.post('/chat', {
      message,
      conversation_history: conversationHistory,
      system_context: systemContext || null,
    });
    return response.data;
  },

  // Streams the reply token-by-token via SSE instead of waiting for the whole
  // response. Uses fetch() rather than EventSource because the request needs
  // a POST body and an Authorization header, neither of which EventSource supports.
  chatStream: async (
    message: string,
    conversationHistory: ChatMessage[] = [],
    systemContext: SystemContext | undefined,
    handlers: {
      onToken: (text: string) => void;
      onDone: (data: ChatResponse) => void;
      onError: (error: unknown) => void;
      /** Aborting stops the request quietly: no onError, no onDone. */
      signal?: AbortSignal;
      /** Phase F: a photo identified by /vision/identify (server checks ownership). */
      image?: TurnImage;
    },
  ): Promise<void> => {
    try {
      const token = getToken();
      const baseURL = aiAPI.defaults.baseURL || '';
      const response = await fetch(`${baseURL}/chat/stream`, {
        method: 'POST',
        signal: handlers.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          message,
          conversation_history: conversationHistory,
          system_context: systemContext || null,
          ...(handlers.image ?? {}),
        }),
      });
      if (!response.ok || !response.body) {
        throw await readHttpError(response, `Chat stream request failed with status ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() ?? '';

        for (const rawEvent of events) {
          let eventName = 'message';
          let data = '';
          for (const line of rawEvent.split('\n')) {
            if (line.startsWith('event:')) eventName = line.slice(6).trim();
            else if (line.startsWith('data:')) data = line.slice(5).trim();
          }
          if (!data) continue;
          const parsed = JSON.parse(data);
          if (eventName === 'token') {
            handlers.onToken(parsed.text ?? '');
          } else if (eventName === 'done') {
            handlers.onDone(parsed as ChatResponse);
          }
        }
      }
    } catch (error) {
      if (handlers.signal?.aborted) return;
      handlers.onError(error);
    }
  },

  /**
   * Personalised recommendations for the signed-in reader. Takes no history from
   * the client: the service reads the caller's own loans, wishlist and ratings
   * with the caller's token, so the browser cannot decide whose history is used.
   */
  getRecommendationsAI: async (limit = 6): Promise<AIRecommendationsResult> => {
    const response = await aiAPI.post('/recommendations', { limit });
    return response.data;
  },

  getReadingStats: async (
    loans: any[],
    reviews: any[],
  ): Promise<ReadingStatsResponse> => {
    const response = await aiAPI.post('/reading-stats', { loans, reviews });
    return response.data;
  },

  listBriefingScopes: async (): Promise<BriefingScope[]> => {
    const response = await aiAPI.get('/assistant/briefings/scopes');
    return response.data.scopes ?? [];
  },

  /** Writes the nightly briefing now for one scope (null = whole system); takes as long as the model does. */
  createBriefing: async (warehouseId: string | null): Promise<{ action_id: string; summary: string }> => {
    const response = await aiAPI.post('/assistant/briefings', { warehouse_id: warehouseId });
    return response.data;
  },

  confirmAction: async (actionId: string, overridePayload?: Record<string, unknown>): Promise<ConfirmActionResponse> => {
    const body: Record<string, unknown> = { action_id: actionId, confirm: true };
    if (overridePayload && Object.keys(overridePayload).length > 0) {
      body.override_payload = overridePayload;
    }
    const response = await aiAPI.post('/actions/confirm', body);
    return response.data;
  },

  cancelAction: async (actionId: string): Promise<{ success: boolean; action_id: string; status: string }> => {
    const response = await aiAPI.post('/actions/cancel', { action_id: actionId });
    return response.data;
  },

  getPendingAction: async (actionId: string): Promise<PendingAction> => {
    const response = await aiAPI.get(`/actions/pending/${actionId}`);
    return response.data;
  },

  listActions: async (params?: {
    status?: string;
    limit?: number;
    offset?: number;
    conversationId?: string;
    mine?: boolean;
    type?: string;
    createdBy?: string;
    createdFrom?: string;
    createdTo?: string;
  }): Promise<{ items: AiActionListItem[]; limit: number; offset: number; total?: number }> => {
    const response = await aiAPI.get('/assistant/actions', {
      params: {
        status: params?.status,
        limit: params?.limit,
        offset: params?.offset,
        conversation_id: params?.conversationId,
        mine: params?.mine,
        type: params?.type,
        created_by: params?.createdBy,
        created_from: params?.createdFrom,
        created_to: params?.createdTo,
      },
    });
    return response.data;
  },

  /** Admin: resolve an action whose outcome was unknown (RECONCILE_REQUIRED). */
  reconcileAction: async (payload: {
    actionId: string;
    outcome: 'EXECUTED' | 'FAILED';
    note: string;
    evidenceReference?: string;
  }): Promise<{ success: boolean; action_id: string; status: string }> => {
    const response = await aiAPI.post('/actions/reconcile', {
      action_id: payload.actionId,
      outcome: payload.outcome,
      note: payload.note,
      evidence_reference: payload.evidenceReference || null,
    });
    return response.data;
  },

  getActionDetail: async (
    actionId: string,
  ): Promise<{ action: AiActionDetail; audit_logs: AiAuditLogEntry[] }> => {
    const response = await aiAPI.get(`/assistant/actions/${actionId}`);
    return response.data;
  },

  listConversations: async (): Promise<{ items: AiConversationSummary[] }> => {
    const response = await aiAPI.get('/assistant/conversations');
    return response.data;
  },

  getConversationDetail: async (
    conversationId: string,
  ): Promise<{ conversation: AiConversationSummary; messages: AiMessageRecord[] }> => {
    const response = await aiAPI.get(`/assistant/conversations/${conversationId}`);
    return response.data;
  },

  renameConversation: async (conversationId: string, title: string): Promise<AiConversationSummary> => {
    const response = await aiAPI.patch(`/assistant/conversations/${conversationId}`, { title });
    return response.data;
  },

  archiveConversation: async (
    conversationId: string,
  ): Promise<{ success: boolean; conversation_id: string; status: string }> => {
    const response = await aiAPI.delete(`/assistant/conversations/${conversationId}`);
    return response.data;
  },

  enrichBookMetadata: async (
    payload: EnrichBookMetadataRequest,
  ): Promise<EnrichBookMetadataResponse> => {
    const response = await aiAPI.post('/enrich-book-metadata', payload);
    return response.data;
  },
};
