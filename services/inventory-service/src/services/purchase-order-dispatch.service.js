async function claimApprovedOrderForDispatch(tx, poId, dispatchedAt = new Date()) {
  const result = await tx.purchase_orders.updateMany({
    where: { id: poId, status: 'APPROVED' },
    data: {
      status: 'SENT_TO_SUPPLIER',
      updated_at: dispatchedAt,
    },
  });

  return result.count === 1;
}

const { isInvoiceFirst } = require('./purchase-order-line.service');

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function formatViDate(value) {
  return value ? new Date(value).toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }) : null;
}

/**
 * Emails the supplier the PO and its portal link, then records the real outcome on the dispatch:
 * SENT only when the SMTP relay accepted the message, FAILED (with the reason) otherwise.
 * Invoice-first POs are handled on the supplier account, so their email points at /supplier.
 * shortcut: one attempt, no retry queue; the dispatch row keeps the portal link for a manual resend.
 */
async function emailPurchaseOrderDispatch(db, { po, dispatch, sendMail, webBaseUrl }) {
  if (dispatch.channel !== 'EMAIL') return dispatch;
  const payload = dispatch.payload && typeof dispatch.payload === 'object' ? dispatch.payload : {};
  let result;
  if (!dispatch.sent_to_email) {
    result = { ok: false, error: 'Nhà cung cấp chưa có email' };
  } else {
    const base = String(webBaseUrl || '').replace(/\/+$/, '');
    const accountFlow = isInvoiceFirst(po);
    const link = accountFlow ? `${base}/supplier` : `${base}/supplier/portal/${payload.portal_token}`;
    const lines = Array.isArray(po.purchase_order_items) ? po.purchase_order_items.length : 0;
    const expectedDate = formatViDate(po.expected_date);
    const expiresDate = formatViDate(dispatch.expires_at);
    const action = accountFlow
      ? 'Đăng nhập tài khoản nhà cung cấp để xem đơn, phản hồi và gửi hóa đơn'
      : 'Mở liên kết để xem đơn, xác nhận và gửi hóa đơn giao hàng';
    const facts = [
      `Số dòng sách: ${lines}`,
      expectedDate ? `Ngày cần giao: ${expectedDate}` : null,
      !accountFlow && expiresDate ? `Liên kết dùng được đến: ${expiresDate}` : null,
    ].filter(Boolean);
    result = await sendMail({
      to: dispatch.sent_to_email,
      subject: `[SmartBook] Đơn đặt hàng ${po.po_number}`,
      text: [`Kính gửi ${payload.supplier_name || 'Quý nhà cung cấp'},`, `SmartBook gửi đơn đặt hàng ${po.po_number}.`, ...facts, `${action}: ${link}`].join('\n'),
      html: `<p>Kính gửi ${escapeHtml(payload.supplier_name || 'Quý nhà cung cấp')},</p>`
        + `<p>SmartBook gửi đơn đặt hàng <strong>${escapeHtml(po.po_number)}</strong>.</p>`
        + `<ul>${facts.map((f) => `<li>${escapeHtml(f)}</li>`).join('')}</ul>`
        + `<p>${action}: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>`,
    });
  }
  const data = result.ok
    ? { status: 'SENT', payload: { ...payload, email_message_id: result.messageId ? String(result.messageId).slice(0, 255) : null } }
    : { status: 'FAILED', payload: { ...payload, email_error: String(result.error || '').slice(0, 500) } };
  return db.supplier_order_dispatches.update({ where: { id: dispatch.id }, data: { ...data, updated_at: new Date() } });
}

module.exports = { claimApprovedOrderForDispatch, emailPurchaseOrderDispatch };
