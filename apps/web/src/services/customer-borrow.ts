import { gatewayAPI } from './http-clients';

export interface ReservationPayload {
  variant_id: string;
  warehouse_id: string;
  pickup_location_id?: string | null;
  quantity?: number;
  notes?: string;
}

export const customerBorrowService = {
  async getMyAccount() {
    const response = await gatewayAPI.get('/my/account');
    return response.data;
  },

  async getMyAccountLedger(params?: { page?: number; pageSize?: number }) {
    const response = await gatewayAPI.get('/my/account/ledger', { params });
    return response.data;
  },

  async getMyReservations(params?: { page?: number; pageSize?: number; status?: string }) {
    const response = await gatewayAPI.get('/my/reservations', { params });
    return response.data;
  },

  async createReservation(payload: ReservationPayload) {
    const idempotencyKey = `c-resv-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const response = await gatewayAPI.post('/my/reservations', payload, {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    });
    return response.data;
  },

  async cancelReservation(id: string) {
    const idempotencyKey = `c-cancel-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const response = await gatewayAPI.patch(`/my/reservations/${id}/cancel`, {}, {
      headers: {
        'Idempotency-Key': idempotencyKey,
      },
    });
    return response.data;
  },

  async getMyLoans(params?: { page?: number; pageSize?: number; status?: string }) {
    const response = await gatewayAPI.get('/my/loans', { params });
    return response.data;
  },

  async getMyLoanById(id: string) {
    const response = await gatewayAPI.get(`/my/loans/${id}`);
    return response.data;
  },

  async requestLoanRenewal(id: string) {
    const response = await gatewayAPI.post(`/my/loans/${id}/renew-request`, {});
    return response.data;
  },

  async getMyFines() {
    const response = await gatewayAPI.get('/my/fines');
    return response.data;
  },

  async createVnpayFinePayment(fineId: string) {
    const response = await gatewayAPI.post('/my/fines/payments/vnpay/create', { fine_id: fineId });
    return response.data;
  },

  async getVnpayFinePaymentStatus(txnRef: string) {
    const response = await gatewayAPI.get(`/my/fines/payments/vnpay/status/${txnRef}`);
    return response.data;
  },

  async createVnpayTopup(amount: number) {
    const response = await gatewayAPI.post('/my/account/topups/vnpay/create', { amount });
    return response.data as { data: { payment_url: string; txn_ref: string; amount: number; expires_at: string } };
  },

  async getMyNotifications(params?: { page?: number; pageSize?: number; status?: 'unread' | 'read' }) {
    const response = await gatewayAPI.get('/my/notifications', { params });
    return response.data;
  },

  async getUnreadNotificationCount(): Promise<number> {
    const response = await gatewayAPI.get('/my/notifications/unread-count');
    return Number(response.data?.data?.unread_count) || 0;
  },

  async submitReview(payload: { book_id: string; rating: number; comment?: string }) {
    const response = await gatewayAPI.post('/my/reviews', payload);
    return response.data;
  },

  async getMyReviews() {
    const response = await gatewayAPI.get('/my/reviews');
    return response.data;
  },

  async getMyReviewForBook(bookId: string) {
    const response = await gatewayAPI.get(`/my/reviews/book/${bookId}`);
    return response.data;
  },

  async deleteMyReview(bookId: string) {
    const response = await gatewayAPI.delete(`/my/reviews/book/${bookId}`);
    return response.data;
  },

  async getBookReviews(bookId: string, params?: { page?: number; pageSize?: number }) {
    const response = await gatewayAPI.get(`/borrow/reviews/book/${bookId}`, { params });
    return response.data;
  },

  async getMyWishlist() {
    const response = await gatewayAPI.get('/my/wishlists');
    return response.data;
  },

  async addToWishlist(bookId: string) {
    const response = await gatewayAPI.post('/my/wishlists', { book_id: bookId });
    return response.data;
  },

  async removeFromWishlist(bookId: string) {
    const response = await gatewayAPI.delete(`/my/wishlists/${bookId}`);
    return response.data;
  },

  async getMyAvailabilityAlerts() {
    const response = await gatewayAPI.get('/my/availability-alerts');
    return response.data;
  },

  /** Without warehouseId: any branch. With it: only when that branch has the book. */
  async subscribeAvailabilityAlert(bookId: string, warehouseId?: string) {
    const response = await gatewayAPI.post('/my/availability-alerts', { book_id: bookId, ...(warehouseId ? { warehouse_id: warehouseId } : {}) });
    return response.data;
  },

  async unsubscribeAvailabilityAlert(bookId: string, warehouseId?: string) {
    const response = await gatewayAPI.delete(`/my/availability-alerts/${bookId}`, { params: warehouseId ? { warehouse_id: warehouseId } : undefined });
    return response.data;
  },

  async markNotificationRead(id: string) {
    const response = await gatewayAPI.patch(`/my/notifications/${id}/read`);
    return response.data;
  },

  async markAllNotificationsRead() {
    const response = await gatewayAPI.patch('/my/notifications/read-all');
    return response.data;
  },

  async getMyPreferences() {
    const response = await gatewayAPI.get('/my/preferences');
    return response.data;
  },

  async updateMyPreferences(data: { notify_email?: boolean; notify_sms?: boolean; notify_in_app?: boolean; preferred_language?: string }) {
    const response = await gatewayAPI.patch('/my/preferences', data);
    return response.data;
  },

  async getBookRatingStats(bookIds: string[]) {
    // Server accepts at most 100 ids per request.
    const chunks: string[][] = [];
    for (let i = 0; i < bookIds.length; i += 100) chunks.push(bookIds.slice(i, i + 100));
    const responses = await Promise.all(
      chunks.map((chunk) => gatewayAPI.get('/borrow/reviews/stats', { params: { bookIds: chunk.join(',') } })),
    );
    const data: Record<string, { averageRating: number; totalReviews: number }> = {};
    for (const r of responses) Object.assign(data, r.data?.data);
    return { data };
  },
};
