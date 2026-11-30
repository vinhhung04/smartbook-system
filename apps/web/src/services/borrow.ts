import { gatewayAPI } from './http-clients';

export type CustomerStatus = 'ACTIVE' | 'SUSPENDED' | 'BLOCKED' | 'INACTIVE';
export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'READY_FOR_PICKUP' | 'CANCELLED' | 'EXPIRED' | 'CONVERTED_TO_LOAN';
export type ReservationSource = 'WEB' | 'MOBILE' | 'COUNTER' | 'ADMIN';
export type LoanStatus = 'RESERVED' | 'BORROWED' | 'RETURNED' | 'RETURNED_LATE' | 'OVERDUE' | 'LOST' | 'CANCELLED' | 'DAMAGED';

export interface Customer {
  id: string;
  customer_code: string;
  full_name: string;
  email: string | null;
  phone: string | null;
  birth_date: string | null;
  address: string | null;
  status: CustomerStatus;
  total_fine_balance: number;
  created_at: string;
  updated_at: string;
}

export interface CustomerPayload {
  full_name: string;
  email?: string;
  phone?: string;
  birth_date?: string;
  address?: string;
  status?: CustomerStatus;
}

export interface MembershipEligibility {
  customer_id: string;
  membership_id: string;
  plan_id: string;
  plan_code: string;
  plan_name: string;
  limits: {
    max_active_loans: number;
    max_loan_days: number;
    max_renewal_count: number;
    reservation_hold_hours: number;
    fine_per_day: number;
    lost_item_fee_multiplier: number;
  };
  active_loan_count: number;
  remaining_loan_slots: number;
  outstanding_fine_balance: number;
}

export interface Reservation {
  id: string;
  reservation_number: string;
  customer_id: string;
  variant_id: string;
  inventory_unit_id: string | null;
  warehouse_id: string;
  pickup_location_id: string | null;
  quantity: number;
  source_channel: ReservationSource;
  status: ReservationStatus;
  reserved_at: string;
  expires_at: string;
  pickup_code: string | null;
  pickup_code_issued_at: string | null;
  pickup_code_expires_at: string | null;
  pickup_code_used_at: string | null;
  notes: string | null;
  created_by_user_id: string | null;
  updated_at: string;
  customers?: {
    id: string;
    customer_code: string;
    full_name: string;
    status: CustomerStatus;
    email?: string;
    phone?: string;
  };
}

/** How many copies the librarian took from one shelf. */
export interface PickLine {
  location_id: string;
  quantity: number;
}

/** A shelf of the warehouse holding the book: free copies plus copies this reservation already holds there. */
export interface PickOption {
  location_id: string;
  location_code: string;
  zone: string | null;
  aisle: string | null;
  shelf: string | null;
  bin: string | null;
  available_qty: number;
  held_qty: number;
}

export interface ReservationPayload {
  customer_id: string;
  variant_id: string;
  warehouse_id: string;
  pickup_location_id?: string;
  quantity: number;
  source_channel?: ReservationSource;
  notes?: string;
  /** Direct loans only: the shelves the copies were taken from. */
  picks?: PickLine[];
}

export interface VariantLookupItem {
  id: string;
  title: string;
  sku: string;
  isbn: string | null;
  internal_barcode: string | null;
}

export interface VariantDetail {
  id: string;
  title: string;
  author: string | null;
  cover_image_url: string | null;
}

export interface WarehouseLookupItem {
  id: string;
  name: string;
  code: string;
  warehouse_type: string;
}

export interface LoanItem {
  id: string;
  loan_id: string;
  variant_id: string;
  inventory_unit_id: string | null;
  item_barcode: string | null;
  due_date: string;
  return_date: string | null;
  returned_to_warehouse_id: string | null;
  returned_to_location_id: string | null;
  status: string;
  item_condition_on_checkout: string;
  item_condition_on_return: string | null;
  fine_amount: number;
  lost_fee_amount: number;
  notes: string | null;
  loan_item_deposits?: LoanItemDeposit | null;
}

export type DepositStatus = 'HELD' | 'RELEASED' | 'PARTIALLY_REFUNDED' | 'CAPTURED';

export interface LoanItemDeposit {
  id: string;
  loan_item_id: string;
  amount: number | string;
  captured_amount: number | string;
  refunded_amount: number | string;
  status: DepositStatus;
  return_condition: string | null;
  settlement_reason: string | null;
  settled_at: string | null;
}

export interface ReturnPreviewItem {
  loan_item_id: string;
  item_barcode: string | null;
  deposit_amount: number;
  deposit_status: DepositStatus | null;
  fines: { fine_type: string; amount: number; source: string }[];
  penalty: number;
  deposit_captured: number;
  deposit_refunded: number;
  additional_due: number;
  item_condition_on_return?: string;
  requires_reason?: boolean;
}

export interface ReturnItemInput {
  loan_item_id: string;
  item_condition_on_return?: string;
  returned_to_location_id?: string;
  notes?: string;
  mark_lost?: boolean;
  settlement_reason?: string;
}
export interface ReturnPayload extends Partial<ReturnItemInput> { items?: ReturnItemInput[] }
export interface ReturnItemResult {
  loan_item_id: string;
  status: 'RETURNED' | 'LOST' | 'RECONCILIATION_REQUIRED' | 'UNKNOWN' | 'NOT_PROCESSED';
  item_condition_on_return?: string;
}

export interface ReturnPreview {
  items: ReturnPreviewItem[];
  totals: { deposit_amount: number; penalty: number; deposit_captured: number; deposit_refunded: number; additional_due: number };
  requires_reason: boolean;
}

export interface CustomerAccountView {
  customer_id: string;
  account_id: string;
  status: string;
  available_balance: number;
  held_balance: number;
  held_deposits: LoanItemDeposit[];
  reconciliation: { ok: boolean };
  ledger: { id: string; entry_type: string; amount: number | string; balance_after: number | string; note: string | null; created_at: string }[];
}

export interface Loan {
  id: string;
  loan_number: string;
  customer_id: string;
  warehouse_id: string;
  handled_by_user_id: string;
  source_reservation_id: string | null;
  borrow_date: string;
  due_date: string;
  closed_at: string | null;
  status: LoanStatus;
  total_items: number;
  notes: string | null;
  created_at: string;
  updated_at: string;
  loan_items?: LoanItem[];
  customers?: {
    id: string;
    customer_code: string;
    full_name: string;
    status: CustomerStatus;
    email?: string;
    phone?: string;
  };
}

export interface RenewalRequest {
  request_id: string;
  status: string;
  requested_at: string;
  reviewed_at: string | null;
  requested_extension_days: number | null;
  metadata: Record<string, unknown>;
  customer: {
    id: string;
    customer_code: string;
    full_name: string;
    status: CustomerStatus;
  } | null;
  loan: Loan | null;
}

export interface FinePayment {
  id: string;
  fine_id: string;
  payment_method: string;
  amount: number;
  transaction_reference: string | null;
  paid_by_user_id: string | null;
  paid_at: string;
  note: string | null;
}

export interface FineSummary {
  paid_amount: number;
  remaining_balance: number;
}

export interface Fine {
  id: string;
  customer_id: string;
  loan_item_id: string | null;
  fine_type: string;
  amount: number;
  waived_amount: number;
  status: string;
  issued_by_user_id: string | null;
  issued_at: string;
  paid_at: string | null;
  waived_by_user_id: string | null;
  note: string | null;
  accrual_from_days?: number | null;
  accrual_through_days?: number | null;
  accrual_daily_rate?: number | string | null;
  accrual_due_date?: string | null;
  customers?: {
    id: string;
    customer_code: string;
    full_name: string;
    status: CustomerStatus;
    total_fine_balance?: number;
  };
  loan_items?: {
    id: string;
    loan_id: string;
    status: string;
    item_barcode: string | null;
    loan_transactions?: { loan_number: string };
    overdue_fine_episode?: { waived_future: boolean; waiver_reason: string | null } | null;
  } | null;
  fine_payments?: FinePayment[];
  summary?: FineSummary;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
    /** Rows per status for the current search, ignoring the status filter (staff list endpoints). */
    status_counts?: Record<string, number>;
    /** Money totals over all fines; only returned by GET /borrow/fines?summary=1. */
    summary?: { outstanding: number; collected: number; open_count: number };
  };
}

export type ReportListParams = {
  from?: string;
  to: string;
  warehouseId?: string;
  q?: string;
};

export type ReportExportPage<T> = { data: T[]; meta: { nextCursor: string | null } };
type ExportCustomer = { full_name: string };
export type LoanReportExportRow = Pick<Loan, 'id' | 'loan_number' | 'customer_id' | 'borrow_date' | 'due_date' | 'status' | 'total_items'>
  & { customers?: ExportCustomer | null };
export type FineReportExportRow = Pick<Fine, 'id' | 'customer_id' | 'fine_type' | 'amount' | 'status' | 'issued_at'>
  & { customers?: ExportCustomer | null };

function createIdempotencyHeaders(idempotencyKey?: string) {
  const generated = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  return {
    'Idempotency-Key': idempotencyKey || generated,
  };
}

export const borrowService = {
  getCustomers: async (params?: Record<string, unknown>) => {
    const response = await gatewayAPI.get('/borrow/customers', { params });
    return response.data as PaginatedResponse<Customer>;
  },

  getCustomerById: async (id: string) => {
    const response = await gatewayAPI.get(`/borrow/customers/${id}`);
    return response.data as { data: Customer };
  },

  createCustomer: async (payload: CustomerPayload) => {
    const response = await gatewayAPI.post('/borrow/customers', payload);
    return response.data as { data: Customer };
  },

  updateCustomer: async (id: string, payload: CustomerPayload) => {
    const response = await gatewayAPI.patch(`/borrow/customers/${id}`, payload);
    return response.data as { data: Customer };
  },

  getActiveMembership: async (id: string) => {
    const response = await gatewayAPI.get(`/borrow/customers/${id}/membership/active`);
    return response.data as { data: MembershipEligibility };
  },

  getReservations: async (params?: Record<string, unknown>) => {
    const response = await gatewayAPI.get('/borrow/reservations', { params });
    return response.data as PaginatedResponse<Reservation>;
  },

  searchVariants: async (params?: Record<string, unknown>) => {
    const response = await gatewayAPI.get('/api/borrow-integration/variants/search', { params });
    return response.data as { data: VariantLookupItem[] };
  },

  getVariantDetails: async (params: { ids: string }) => {
    const response = await gatewayAPI.get('/api/borrow-integration/variants/details', { params });
    return response.data as { data: VariantDetail[] };
  },

  searchWarehouses: async (params?: Record<string, unknown>) => {
    const response = await gatewayAPI.get('/api/borrow-integration/warehouses', { params });
    return response.data as { data: WarehouseLookupItem[] };
  },

  getReservationById: async (id: string) => {
    const response = await gatewayAPI.get(`/borrow/reservations/${id}`);
    return response.data as { data: Reservation };
  },

  createReservation: async (payload: ReservationPayload) => {
    const response = await gatewayAPI.post('/borrow/reservations', payload, {
      headers: createIdempotencyHeaders(),
    });
    return response.data as { data: Reservation };
  },

  cancelReservation: async (id: string, idempotencyKey?: string) => {
    const response = await gatewayAPI.patch(`/borrow/reservations/${id}/cancel`, {}, {
      headers: createIdempotencyHeaders(idempotencyKey),
    });
    return response.data as { data: Reservation };
  },

  getPickOptions: async (params: { variant_id: string; warehouse_id: string; reservation_id?: string }) => {
    const response = await gatewayAPI.get('/api/borrow-integration/pick-options', { params });
    return response.data as { data: PickOption[] };
  },

  confirmReservation: async (id: string, payload?: { status?: 'CONFIRMED' | 'READY_FOR_PICKUP'; notes?: string; picks?: PickLine[] }, idempotencyKey?: string) => {
    const response = await gatewayAPI.patch(`/borrow/reservations/${id}/confirm`, payload || {}, {
      headers: createIdempotencyHeaders(idempotencyKey),
    });
    return response.data as { data: Reservation; idempotent?: boolean };
  },

  convertReservationToLoan: async (reservationId: string, idempotencyKey?: string) => {
    const response = await gatewayAPI.post(`/borrow/reservations/${reservationId}/convert-to-loan`, {}, {
      headers: createIdempotencyHeaders(idempotencyKey),
    });
    return response.data as { data: Loan; idempotent?: boolean };
  },

  convertPickupCodeToLoan: async (pickupCode: string, idempotencyKey?: string) => {
    const response = await gatewayAPI.post('/borrow/reservations/pickup/convert-to-loan', { pickup_code: pickupCode }, {
      headers: createIdempotencyHeaders(idempotencyKey),
    });
    return response.data as { data: Loan; idempotent?: boolean };
  },

  runExpiredReservationSweep: async (limit?: number) => {
    const response = await gatewayAPI.post('/borrow/reservations/jobs/expire', { limit });
    return response.data as {
      message: string;
      data: {
        scanned: number;
        expired: number;
        skipped: number;
        failed: number;
        errors: Array<{ reservation_id: string; message: string }>;
      };
    };
  },

  createDirectLoan: async (payload: ReservationPayload, idempotencyKey?: string) => {
    const response = await gatewayAPI.post('/borrow/loans/direct', payload, {
      headers: createIdempotencyHeaders(idempotencyKey),
    });
    return response.data as { data: Loan; idempotent?: boolean };
  },

  getLoans: async (params?: Record<string, unknown>) => {
    const response = await gatewayAPI.get('/borrow/loans', { params });
    return response.data as PaginatedResponse<Loan>;
  },

  getLoanExportPage: async (params: ReportListParams & { cursor: string }) =>
    (await gatewayAPI.get<ReportExportPage<LoanReportExportRow>>('/borrow/loans', { params: { ...params, pageSize: 500 } })).data,

  getRenewalRequests: async (params?: Record<string, unknown>) => {
    const response = await gatewayAPI.get('/borrow/loans/renewal-requests', { params });
    return response.data as PaginatedResponse<RenewalRequest>;
  },

  reviewLoanRenewal: async (loanId: string, payload: { decision: 'APPROVE' | 'REJECT'; extension_days?: number; reason?: string }) => {
    const response = await gatewayAPI.post(`/borrow/loans/${loanId}/renewals/review`, payload);
    return response.data as {
      message: string;
      data: {
        loan_id: string;
        request_id: string;
        decision: 'APPROVE' | 'REJECT';
        extension_days: number | null;
        due_date: string;
      };
    };
  },

  getLoanById: async (id: string) => {
    const response = await gatewayAPI.get(`/borrow/loans/${id}`);
    return response.data as { data: Loan };
  },

  returnLoan: async (id: string, payload?: ReturnPayload, idempotencyKey?: string) => {
    const response = await gatewayAPI.post(`/borrow/loans/${id}/return`, payload || {}, {
        headers: createIdempotencyHeaders(idempotencyKey),
      });
    return response.data as { data: Loan & { item_results?: ReturnItemResult[] }; idempotent?: boolean };
  },

  previewReturn: async (id: string, params: ReturnPayload) => {
    const response = params.items
      ? await gatewayAPI.post(`/borrow/loans/${id}/return-preview`, params)
      : await gatewayAPI.get(`/borrow/loans/${id}/return-preview`, { params });
    return response.data as { data: ReturnPreview };
  },

  getCustomerAccount: async (customerId: string) => {
    const response = await gatewayAPI.get(`/borrow/customers/${customerId}/account`, { params: { pageSize: 10 } });
    return response.data as { data: CustomerAccountView };
  },

  topupCustomerAccount: async (customerId: string, payload: { amount: number; method: 'CASH' | 'TRANSFER'; reference?: string; note?: string }, idempotencyKey?: string) => {
    const response = await gatewayAPI.post(`/borrow/customers/${customerId}/account/topups`, payload, {
      headers: createIdempotencyHeaders(idempotencyKey),
    });
    return response.data as { data: { ledger_entry_id: string; credited_amount: number; available_balance: number } };
  },

  getFines: async (params?: Record<string, unknown>) => {
    const response = await gatewayAPI.get('/borrow/fines', { params });
    return response.data as PaginatedResponse<Fine>;
  },

  getFineExportPage: async (params: ReportListParams & { cursor: string }) =>
    (await gatewayAPI.get<ReportExportPage<FineReportExportRow>>('/borrow/fines', { params: { ...params, pageSize: 500 } })).data,

  getFineById: async (id: string) => {
    const response = await gatewayAPI.get(`/borrow/fines/${id}`);
    return response.data as { data: Fine };
  },

  recordFinePayment: async (id: string, payload: { amount: number; payment_method: 'CASH' | 'CARD' | 'TRANSFER' | 'EWALLET'; transaction_reference?: string; note?: string }, idempotencyKey?: string) => {
    const response = await gatewayAPI.post(`/borrow/fines/${id}/payments`, payload, {
      headers: createIdempotencyHeaders(idempotencyKey),
    });
    return response.data as {
      message: string;
      data: {
        fine_id: string;
        payment_id: string;
        paid_amount: number;
        remaining_balance: number;
        status: string;
        total_fine_balance: number;
      };
    };
  },

  getMembershipPlans: async () => {
    const response = await gatewayAPI.get('/borrow/membership-plans');
    return response.data;
  },

  createMembershipPlan: async (payload: Record<string, unknown>) => {
    const response = await gatewayAPI.post('/borrow/membership-plans', payload);
    return response.data;
  },

  updateMembershipPlan: async (id: string, payload: Record<string, unknown>) => {
    const response = await gatewayAPI.patch(`/borrow/membership-plans/${id}`, payload);
    return response.data;
  },

  sendNotificationToCustomer: async (payload: { customer_id: string; subject: string; body: string }) => {
    const response = await gatewayAPI.post('/borrow/notifications/send', payload);
    return response.data;
  },

  waiveFine: async (id: string, payload: { amount?: number; note?: string; waive_future?: boolean }) => {
    const response = await gatewayAPI.patch(`/borrow/fines/${id}/waive`, payload);
    return response.data as {
      message: string;
      data: {
        fine_id: string;
        waived_amount: number;
        remaining_balance: number;
        status: string;
        total_fine_balance: number;
      };
    };
  },
};
