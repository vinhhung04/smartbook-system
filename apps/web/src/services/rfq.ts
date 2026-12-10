import { inventoryAPI } from './http-clients';

export type RfqStatus = 'OPEN' | 'AWARDED' | 'CANCELLED';
export type RfqInviteStatus = 'INVITED' | 'RESPONDED' | 'DECLINED';

export interface RfqQuote {
  id: string;
  rfq_item_id: string;
  supplier_id: string;
  unit_cost: string | number;
  available_qty: number;
  lead_time_days: number | null;
  valid_until: string | null;
  note: string | null;
  awarded: boolean;
  updated_at: string;
}

export interface RfqListRow {
  id: string;
  rfq_number: string;
  status: RfqStatus;
  response_deadline: string;
  created_at: string;
  warehouses?: { id: string; code: string; name: string };
  item_count: number;
  invited_count: number;
  responded_count: number;
}

export interface RfqDetail {
  id: string;
  rfq_number: string;
  status: RfqStatus;
  response_deadline: string;
  note: string | null;
  created_at: string;
  awarded_at: string | null;
  warehouses: { id: string; code: string; name: string };
  rfq_items: Array<{
    id: string;
    variant_id: string;
    quantity: number;
    book_variants: { id: string; isbn13: string | null; books: { title: string } };
    purchase_requests: { id: string; request_number: string } | null;
    purchase_orders: { id: string; po_number: string; supplier_id: string } | null;
    rfq_quotes: RfqQuote[];
  }>;
  rfq_suppliers: Array<{
    id: string;
    supplier_id: string;
    status: RfqInviteStatus;
    decline_reason: string | null;
    responded_at: string | null;
    email_sent_at: string | null;
    email_error: string | null;
    suppliers: { id: string; name: string; code: string | null; email: string | null; status: string };
  }>;
  standing_prices: Array<{ supplier_id: string; variant_id: string; default_cost: number }>;
}

export interface SupplierRfqRow {
  id: string;
  rfq_number: string;
  status: RfqStatus;
  response_deadline: string;
  created_at: string;
  item_count: number;
  invite_status: RfqInviteStatus;
  awarded_to_me: boolean;
}

export interface SupplierRfqDetail {
  id: string;
  rfq_number: string;
  status: RfqStatus;
  response_deadline: string;
  note: string | null;
  warehouses: { code: string; name: string };
  rfq_items: Array<{
    id: string;
    quantity: number;
    book_variants: { isbn13: string | null; books: { title: string } };
    rfq_quotes: RfqQuote[];
  }>;
  invite: { status: RfqInviteStatus; responded_at: string | null; decline_reason: string | null };
}

export interface RfqAnswerLine {
  rfq_item_id: string;
  unit_cost: number;
  available_qty: number;
  lead_time_days?: number | null;
  valid_until?: string | null;
  note?: string | null;
}

export const RFQ_STATUS_LABEL: Record<RfqStatus, string> = { OPEN: 'Đang mở', AWARDED: 'Đã chốt', CANCELLED: 'Đã hủy' };
export const RFQ_INVITE_LABEL: Record<RfqInviteStatus, string> = { INVITED: 'Chưa trả lời', RESPONDED: 'Đã báo giá', DECLINED: 'Từ chối' };

export const RFQ_STATUS_VARIANT: Record<RfqStatus, 'info' | 'success' | 'neutral'> = { OPEN: 'info', AWARDED: 'success', CANCELLED: 'neutral' };

export const formatDateTime = (value: string) => new Date(value).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' });

export const rfqService = {
  list: async (status?: RfqStatus): Promise<RfqListRow[]> =>
    (await inventoryAPI.get('/api/rfqs', { params: status ? { status } : {} })).data.data,
  get: async (id: string): Promise<RfqDetail> => (await inventoryAPI.get(`/api/rfqs/${id}`)).data.data,
  create: async (payload: { purchase_request_ids: string[]; supplier_ids: string[]; response_deadline: string; note?: string | null }) =>
    (await inventoryAPI.post('/api/rfqs', payload)).data.data as { id: string; rfq_number: string },
  award: async (id: string, awards: Array<{ rfq_item_id: string; supplier_id: string }>) =>
    (await inventoryAPI.post(`/api/rfqs/${id}/award`, { awards })).data.data as { orders: Array<{ id: string; po_number: string; supplier_id: string; lines: number }> },
  cancel: async (id: string) => { await inventoryAPI.post(`/api/rfqs/${id}/cancel`); },
  extend: async (id: string, response_deadline: string) => { await inventoryAPI.patch(`/api/rfqs/${id}/deadline`, { response_deadline }); },

  supplierList: async (): Promise<SupplierRfqRow[]> => (await inventoryAPI.get('/api/supplier-account/rfqs')).data.data,
  supplierGet: async (id: string): Promise<SupplierRfqDetail> => (await inventoryAPI.get(`/api/supplier-account/rfqs/${id}`)).data.data,
  supplierAnswer: async (id: string, lines: RfqAnswerLine[]) => { await inventoryAPI.put(`/api/supplier-account/rfqs/${id}/answer`, { lines }); },
  supplierDecline: async (id: string, reason?: string) => { await inventoryAPI.post(`/api/supplier-account/rfqs/${id}/decline`, { reason }); },
};
