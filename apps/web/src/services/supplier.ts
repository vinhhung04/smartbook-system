import { inventoryAPI } from './http-clients';

export interface Supplier {
  id: string;
  code: string | null;
  name: string;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  tax_code: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  _count?: { purchase_orders: number; supplier_variants: number };
}

/** A supplier's price quote for one book variant (supplier_variants row). */
export interface SupplierQuote {
  variant_id: string;
  title: string | null;
  isbn13: string | null;
  supplier_id: string;
  supplier_name: string | null;
  supplier_code: string | null;
  unit_cost: number;
  min_order_qty: number;
  lead_time_days: number | null;
  valid_from: string | null;
  note: string | null;
  is_preferred: boolean;
  updated_at: string;
}

export const supplierService = {
  /** Every active supplier's quote for these variants, cheapest first. */
  getQuotes: async (variantIds: string[]): Promise<SupplierQuote[]> => {
    if (variantIds.length === 0) return [];
    const response = await inventoryAPI.get('/api/suppliers/quotes', { params: { variant_ids: variantIds.join(',') } });
    return response.data.data as SupplierQuote[];
  },

  getAll: async (): Promise<Supplier[]> => {
    const response = await inventoryAPI.get('/api/suppliers');
    return response.data as Supplier[];
  },

  create: async (data: Partial<Supplier>): Promise<Supplier> => {
    const response = await inventoryAPI.post('/api/suppliers', data);
    return response.data as Supplier;
  },

  update: async (id: string, data: Partial<Supplier>): Promise<Supplier> => {
    const response = await inventoryAPI.patch(`/api/suppliers/${id}`, data);
    return response.data as Supplier;
  },

  delete: async (id: string): Promise<void> => {
    await inventoryAPI.delete(`/api/suppliers/${id}`);
  },
};
