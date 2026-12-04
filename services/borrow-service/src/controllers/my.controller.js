const { prisma } = require('../lib/prisma');
const { ensureCurrentCustomer } = require('./customer.controller');
const { resolveActiveMembership } = require('../services/membership.service');
const { createReservation, cancelReservation } = require('./reservation.controller');
const { createNotificationRecord, fineLabel } = require('../lib/notifications');
const { writeAuditLog } = require('../lib/audit');
const { AccountError, getCustomerAccountSnapshot, creditAccount, listAccountLedger } = require('../services/account.service');
const { recomputeCustomerFineBalance } = require('../services/fine.service');
const { lockCustomerFineBalance } = require('../services/fine-lock.service');
const { getVariantDetails } = require('../services/inventory-integration.service');

function parsePagination(query) {
  const page = Math.max(1, Number.parseInt(String(query.page || '1'), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(query.pageSize || '20'), 10) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

function parseUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || '').trim());
}

function toNumber(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

// ?scope=active|history lets the app page "what I have now" and "what I had" separately
// instead of mixing both into one capped list. An explicit ?status still wins.
const RESERVATION_SCOPES = {
  active: ['PENDING', 'CONFIRMED', 'READY_FOR_PICKUP'],
  history: ['CANCELLED', 'EXPIRED', 'CONVERTED_TO_LOAN'],
};
const LOAN_SCOPES = {
  active: ['RESERVED', 'BORROWED', 'OVERDUE'],
  history: ['RETURNED', 'LOST', 'CANCELLED', 'DAMAGED'],
};

function statusFilter(query, scopes) {
  const status = String(query?.status || '').trim();
  if (status) return { status };
  const scope = scopes[String(query?.scope || '').trim().toLowerCase()];
  return scope ? { status: { in: scope } } : {};
}

// Renewal requests are customer_notifications rows (template LOAN_RENEWAL_REQUEST,
// reference_id = loan id) that stay PENDING until staff review them (loan.controller
// reviewLoanRenewal) — expose that state so the app can say "đang chờ duyệt".
async function loadRenewalState(customerId, loanIds) {
  const state = new Map();
  if (loanIds.length === 0) return state;
  const requests = await prisma.customer_notifications.findMany({
    where: { customer_id: customerId, template_code: 'LOAN_RENEWAL_REQUEST', reference_id: { in: loanIds } },
    orderBy: [{ scheduled_at: 'desc' }],
    select: { reference_id: true, status: true, scheduled_at: true, metadata: true },
  });
  for (const request of requests) {
    const current = state.get(request.reference_id) || { pending: false, requested_at: null, request_count: 0, last_decision: null };
    current.request_count += 1;
    if (!current.requested_at) {
      current.requested_at = request.scheduled_at;
      current.last_decision = request.metadata?.review_decision || null;
    }
    if (request.status === 'PENDING') current.pending = true;
    state.set(request.reference_id, current);
  }
  return state;
}

const EMPTY_RENEWAL = { pending: false, requested_at: null, request_count: 0, last_decision: null };

async function getMyReservations(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const pagination = parsePagination(req.query);

    const where = {
      customer_id: customer.id,
      ...statusFilter(req.query, RESERVATION_SCOPES),
    };

    const [items, total] = await Promise.all([
      prisma.loan_reservations.findMany({
        where,
        orderBy: [{ reserved_at: 'desc' }],
        skip: pagination.skip,
        take: pagination.take,
      }),
      prisma.loan_reservations.count({ where }),
    ]);

    let variantById = new Map();
    try {
      const variants = await getVariantDetails({
        variantIds: items.map((item) => item.variant_id),
        authHeader: req.headers.authorization,
        requestId: req.requestId,
      });
      variantById = new Map(variants.map((v) => [v.id, v]));
    } catch (enrichError) {
      console.error('getMyReservations: failed to enrich book titles:', enrichError);
    }

    const enrichedItems = items.map((item) => ({
      ...item,
      book_title: variantById.get(item.variant_id)?.title || null,
      book_author: variantById.get(item.variant_id)?.author || null,
      book_cover_url: variantById.get(item.variant_id)?.cover_image_url || null,
    }));

    return res.json({
      data: enrichedItems,
      meta: {
        page: pagination.page,
        pageSize: pagination.pageSize,
        total,
        totalPages: Math.ceil(total / pagination.pageSize) || 1,
      },
    });
  } catch (error) {
    console.error('getMyReservations error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

// GET /my/reservations/:id — one reservation of the signed-in reader, however old
// (the list is paged, so "find it in page 1" missed older tickets).
async function getMyReservationById(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const reservationId = String(req.params.id || '').trim();
    if (!parseUuid(reservationId)) {
      return res.status(400).json({ message: 'Mã đặt trước không hợp lệ' });
    }

    const reservation = await prisma.loan_reservations.findUnique({ where: { id: reservationId } });
    if (!reservation || reservation.customer_id !== customer.id) {
      return res.status(404).json({ message: 'Không tìm thấy đặt trước' });
    }

    let variant = null;
    try {
      const variants = await getVariantDetails({
        variantIds: [reservation.variant_id],
        authHeader: req.headers.authorization,
        requestId: req.requestId,
      });
      variant = variants.find((v) => v.id === reservation.variant_id) || null;
    } catch (enrichError) {
      console.error('getMyReservationById: failed to enrich book title:', enrichError);
    }

    return res.json({
      data: {
        ...reservation,
        book_title: variant?.title || null,
        book_author: variant?.author || null,
        book_cover_url: variant?.cover_image_url || null,
      },
    });
  } catch (error) {
    console.error('getMyReservationById error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createMyReservation(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    req.body = {
      ...req.body,
      customer_id: customer.id,
      source_channel: req.body?.source_channel || 'WEB',
    };
    // Set here, never read from the body: inventory limits a reader's own reservations
    // to reader-facing pickup locations (BRANCH/LIBRARY); staff routes don't set it.
    req.reservationChannel = 'CUSTOMER';

    return createReservation(req, res);
  } catch (error) {
    console.error('createMyReservation error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function cancelMyReservation(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const reservationId = String(req.params.id || '').trim();
    if (!parseUuid(reservationId)) {
      return res.status(400).json({ message: 'Mã đặt trước không hợp lệ' });
    }

    const reservation = await prisma.loan_reservations.findUnique({ where: { id: reservationId } });
    if (!reservation || reservation.customer_id !== customer.id) {
      return res.status(404).json({ message: 'Không tìm thấy đặt trước' });
    }

    return cancelReservation(req, res);
  } catch (error) {
    console.error('cancelMyReservation error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getMyLoans(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const pagination = parsePagination(req.query);

    const where = {
      customer_id: customer.id,
      ...statusFilter(req.query, LOAN_SCOPES),
    };

    const [items, total] = await Promise.all([
      prisma.loan_transactions.findMany({
        where,
        orderBy: [{ borrow_date: 'desc' }],
        skip: pagination.skip,
        take: pagination.take,
        include: { loan_items: true },
      }),
      prisma.loan_transactions.count({ where }),
    ]);

    let variantById = new Map();
    try {
      const allVariantIds = items.flatMap((loan) => loan.loan_items.map((li) => li.variant_id));
      const variants = await getVariantDetails({ variantIds: allVariantIds, authHeader: req.headers.authorization, requestId: req.requestId });
      variantById = new Map(variants.map((v) => [v.id, v]));
    } catch (enrichError) {
      console.error('getMyLoans: failed to enrich book titles:', enrichError);
    }

    const renewalByLoan = await loadRenewalState(customer.id, items.map((loan) => loan.id));

    const enrichedItems = items.map((loan) => {
      const enrichedLoanItems = loan.loan_items.map((li) => ({
        ...li,
        book_title: variantById.get(li.variant_id)?.title || null,
        book_author: variantById.get(li.variant_id)?.author || null,
        book_cover_url: variantById.get(li.variant_id)?.cover_image_url || null,
      }));
      return {
        ...loan,
        loan_items: enrichedLoanItems,
        primary_book_title: enrichedLoanItems[0]?.book_title || null,
        primary_book_cover_url: enrichedLoanItems[0]?.book_cover_url || null,
        extra_item_count: Math.max(0, enrichedLoanItems.length - 1),
        renewal: renewalByLoan.get(loan.id) || EMPTY_RENEWAL,
      };
    });

    return res.json({
      data: enrichedItems,
      meta: {
        page: pagination.page,
        pageSize: pagination.pageSize,
        total,
        totalPages: Math.ceil(total / pagination.pageSize) || 1,
      },
    });
  } catch (error) {
    console.error('getMyLoans error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getMyLoanById(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const loanId = String(req.params.id || '').trim();
    if (!parseUuid(loanId)) {
      return res.status(400).json({ message: 'Mã phiếu mượn không hợp lệ' });
    }

    const loan = await prisma.loan_transactions.findUnique({
      where: { id: loanId },
      include: {
        loan_items: {
          include: {
            loan_item_deposits: true,
            fines: { include: { fine_payments: true } },
          },
        },
      },
    });

    if (!loan || loan.customer_id !== customer.id) {
      return res.status(404).json({ message: 'Không tìm thấy phiếu mượn' });
    }

    let variantById = new Map();
    try {
      const variantIds = loan.loan_items.map((li) => li.variant_id);
      const variants = await getVariantDetails({ variantIds, authHeader: req.headers.authorization, requestId: req.requestId });
      variantById = new Map(variants.map((v) => [v.id, v]));
    } catch (enrichError) {
      console.error('getMyLoanById: failed to enrich book titles:', enrichError);
    }

    const renewalByLoan = await loadRenewalState(customer.id, [loan.id]);
    const enrichedLoan = {
      ...loan,
      loan_items: loan.loan_items.map(({ loan_item_deposits: deposit, fines, ...li }) => ({
        ...li,
        book_title: variantById.get(li.variant_id)?.title || null,
        book_author: variantById.get(li.variant_id)?.author || null,
        book_cover_url: variantById.get(li.variant_id)?.cover_image_url || null,
        deposit: deposit
          ? {
            id: deposit.id,
            amount: Number(deposit.amount),
            status: deposit.status,
            captured_amount: Number(deposit.captured_amount),
            refunded_amount: Number(deposit.refunded_amount),
            return_condition: deposit.return_condition,
            settled_at: deposit.settled_at,
          }
          : null,
        // What is still owed for this book after any deposit was applied.
        outstanding_fine_amount: (fines || []).reduce((sum, fine) => {
          if (fine.status === 'PAID' || fine.status === 'WAIVED') return sum;
          const paid = fine.fine_payments.reduce((acc, row) => acc + Number(row.amount), 0);
          return sum + Math.max(0, Number(fine.amount) - Number(fine.waived_amount) - paid);
        }, 0),
      })),
      renewal: renewalByLoan.get(loan.id) || EMPTY_RENEWAL,
    };

    return res.json({ data: enrichedLoan });
  } catch (error) {
    console.error('getMyLoanById error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function requestMyLoanRenewal(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const loanId = String(req.params.id || '').trim();
    if (!parseUuid(loanId)) {
      return res.status(400).json({ message: 'Mã phiếu mượn không hợp lệ' });
    }

    const loan = await prisma.loan_transactions.findUnique({ where: { id: loanId } });
    if (!loan || loan.customer_id !== customer.id) {
      return res.status(404).json({ message: 'Không tìm thấy phiếu mượn' });
    }

    if (!['BORROWED', 'OVERDUE'].includes(loan.status)) {
      return res.status(409).json({ message: `Không thể yêu cầu gia hạn khi phiếu mượn ở trạng thái ${loan.status}` });
    }

    const membershipInfo = await resolveActiveMembership(prisma, customer.id);
    if (!membershipInfo) {
      return res.status(409).json({ message: 'Bạn đọc chưa có thẻ thành viên còn hiệu lực' });
    }

    const extensionDays = Math.max(1, Math.floor(Number(membershipInfo.limits.max_loan_days || 14) / 2));

    const result = await prisma.$transaction(async (tx) => {
      // Same lock key family as reviewLoanRenewal: serializes two concurrent taps of
      // "request renewal" for this loan (and keeps this from interleaving with a review).
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`loan-renewal:${loan.id}`}, 0))`;

      const pendingRequest = await tx.customer_notifications.findFirst({
        where: {
          customer_id: customer.id,
          template_code: 'LOAN_RENEWAL_REQUEST',
          reference_id: loan.id,
          status: 'PENDING',
        },
        select: { id: true, scheduled_at: true },
      });
      if (pendingRequest) {
        // A second tap (or a retried request) must not file another request — and use up
        // another of the membership's renewals — while the first is still under review.
        return {
          code: 409,
          payload: {
            message: 'Đã có yêu cầu gia hạn đang chờ thư viện duyệt',
            code: 'RENEWAL_PENDING',
            detail: { requested_at: pendingRequest.scheduled_at },
          },
        };
      }

      const existingRequests = await tx.customer_notifications.count({
        where: {
          customer_id: customer.id,
          template_code: 'LOAN_RENEWAL_REQUEST',
          reference_id: loan.id,
        },
      });

      if (existingRequests >= membershipInfo.limits.max_renewal_count) {
        return {
          code: 409,
          payload: {
            message: 'Đã vượt số lần gia hạn cho phép của gói thành viên',
            detail: {
              max_renewal_count: membershipInfo.limits.max_renewal_count,
              existing_request_count: existingRequests,
            },
          },
        };
      }

      await createNotificationRecord(tx, {
        customer_id: customer.id,
        channel: 'IN_APP',
        template_code: 'LOAN_RENEWAL_REQUEST',
        subject: 'Đã gửi yêu cầu gia hạn',
        body: `Yêu cầu gia hạn phiếu mượn ${loan.loan_number} đã được gửi.`,
        reference_type: 'LOAN_TRANSACTION',
        reference_id: loan.id,
        metadata: {
          requested_extension_days: extensionDays,
          max_renewal_count: membershipInfo.limits.max_renewal_count,
        },
      });

      await writeAuditLog(tx, {
        actor_user_id: req.user?.id || null,
        action_name: 'REQUEST_LOAN_RENEWAL',
        entity_type: 'LOAN_TRANSACTION',
        entity_id: loan.id,
        before_data: { status: loan.status, due_date: loan.due_date },
        after_data: { requested_extension_days: extensionDays },
      });

      return {
        code: 201,
        payload: {
          message: 'Renewal request submitted',
          data: {
            loan_id: loan.id,
            loan_number: loan.loan_number,
            requested_extension_days: extensionDays,
            request_status: 'PENDING_REVIEW',
          },
        },
      };
    });

    return res.status(result.code).json(result.payload);
  } catch (error) {
    console.error('requestMyLoanRenewal error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getMyFines(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const fines = await prisma.fines.findMany({
      where: { customer_id: customer.id },
      orderBy: [{ issued_at: 'desc' }],
      include: {
        fine_payments: {
          orderBy: [{ paid_at: 'desc' }],
        },
        fine_payment_intents: {
          where: { status: { in: ['PENDING', 'PROCESSING'] }, expires_at: { gt: new Date() } },
          orderBy: [{ created_at: 'desc' }],
          take: 1,
          select: { txn_ref: true, status: true, amount: true, expires_at: true },
        },
      },
    });

    // Money fields are Prisma Decimals (JSON strings). The remaining balance is computed
    // here, the same way createVnpayFinePayment does, so clients never add strings.
    const withBalances = fines.map(({ fine_payment_intents: intents, ...fine }) => {
      const paid = fine.fine_payments.reduce((sum, payment) => sum + toNumber(payment.amount), 0);
      const due = Math.max(0, toNumber(fine.amount) - toNumber(fine.waived_amount));
      const pending = intents[0] || null;
      return {
        ...fine,
        paid_amount: Number(paid.toFixed(2)),
        remaining_amount: Number(Math.max(0, due - paid).toFixed(2)),
        pending_payment: pending
          ? { txn_ref: pending.txn_ref, status: pending.status, amount: toNumber(pending.amount), expires_at: pending.expires_at }
          : null,
      };
    });

    const finePayments = withBalances.flatMap((fine) => fine.fine_payments);

    return res.json({
      data: {
        customer_id: customer.id,
        total_fine_balance: toNumber(customer.total_fine_balance),
        fines: withBalances,
        fine_payments: finePayments,
      },
    });
  } catch (error) {
    console.error('getMyFines error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getMyAccount(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const snapshot = await prisma.$transaction((tx) => getCustomerAccountSnapshot(tx, customer.id));

    return res.json({
      data: {
        customer_id: customer.id,
        account_id: snapshot.account.id,
        currency_code: snapshot.account.currency_code,
        status: snapshot.account.status,
        available_balance: snapshot.availableBalance,
        held_balance: snapshot.heldBalance,
        min_wallet_balance_required: snapshot.minWalletBalanceRequired,
        auto_debit_borrow_fee: snapshot.settings.auto_debit_borrow_fee,
        auto_debit_fines: snapshot.settings.auto_debit_fines,
      },
    });
  } catch (error) {
    console.error('getMyAccount error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

// NOTE: không còn route nào gọi hàm này — thanh toán phạt và nạp ví tự phục vụ đã bị gỡ
// vì hệ thống chưa tích hợp cổng thanh toán thật (xem finding CUST-01/LIB-02).
// Việc ghi nhận thanh toán phạt thật do nhân viên thực hiện qua POST /borrow/fines/:id/payments.
async function payMyFine(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const fineId = String(req.body?.fine_id || '').trim();
    if (!parseUuid(fineId)) {
      return res.status(400).json({ message: 'fine_id phải là UUID hợp lệ' });
    }

    const paymentMethod = String(req.body?.payment_method || 'EWALLET').trim().toUpperCase();
    const allowedMethods = new Set(['CASH', 'CARD', 'TRANSFER', 'EWALLET']);
    if (!allowedMethods.has(paymentMethod)) {
      return res.status(400).json({ message: 'payment_method phải là một trong CASH, CARD, TRANSFER, EWALLET' });
    }

    const result = await prisma.$transaction(async (tx) => {
      await lockCustomerFineBalance(tx, customer.id);
      const fine = await tx.fines.findUnique({
        where: { id: fineId },
        include: { fine_payments: true },
      });

      if (!fine || fine.customer_id !== customer.id) {
        return { code: 404, payload: { message: 'Không tìm thấy khoản phạt' } };
      }

      if (fine.status === 'PAID' || fine.status === 'WAIVED') {
        return { code: 409, payload: { message: `Không thể thanh toán khoản phạt ở trạng thái ${fine.status}` } };
      }

      const paidSoFar = fine.fine_payments.reduce((sum, item) => sum + toNumber(item.amount), 0);
      const remaining = Math.max(0, toNumber(fine.amount) - toNumber(fine.waived_amount) - paidSoFar);
      if (remaining <= 0) {
        return { code: 409, payload: { message: 'Khoản phạt đã được thanh toán đủ' } };
      }

      const requestedAmount = req.body?.amount == null ? remaining : Number(req.body.amount);
      if (!Number.isFinite(requestedAmount) || requestedAmount <= 0) {
        return { code: 400, payload: { message: 'amount phải là số dương' } };
      }

      const amount = Number(requestedAmount.toFixed(2));
      if (amount - remaining > 0.0001) {
        return {
          code: 409,
          payload: {
            message: 'amount vượt số tiền phạt còn lại',
            detail: { remaining },
          },
        };
      }

      const payment = await tx.fine_payments.create({
        data: {
          fine_id: fine.id,
          payment_method: paymentMethod,
          amount,
          transaction_reference: req.body?.transaction_reference ? String(req.body.transaction_reference).slice(0, 255) : null,
          paid_by_user_id: req.user?.id || null,
          note: req.body?.note ? String(req.body.note).slice(0, 1000) : null,
        },
      });

      const stillRemaining = Math.max(0, remaining - amount);
      const nextStatus = stillRemaining <= 0 ? 'PAID' : 'PARTIALLY_PAID';

      const updatedFine = await tx.fines.update({
        where: { id: fine.id },
        data: {
          status: nextStatus,
          paid_at: stillRemaining <= 0 ? new Date() : null,
        },
      });

      await recomputeCustomerFineBalance(tx, customer.id);

      await createNotificationRecord(tx, {
        customer_id: customer.id,
        channel: 'IN_APP',
        template_code: 'FINE_PAYMENT_RECORDED',
        subject: 'Đã ghi nhận thanh toán tiền phạt',
        body: `Khoản thanh toán ${Number(amount).toLocaleString('vi-VN')}đ đã được áp dụng cho ${fineLabel(fine)}.`,
        reference_type: 'FINE',
        reference_id: fine.id,
        metadata: {
          fine_id: fine.id,
          payment_id: payment.id,
          amount,
          remaining_balance: Number(stillRemaining.toFixed(2)),
          payment_method: paymentMethod,
        },
      });

      await writeAuditLog(tx, {
        actor_user_id: req.user?.id || null,
        action_name: 'PAY_FINE',
        entity_type: 'FINE',
        entity_id: fine.id,
        before_data: {
          status: fine.status,
          remaining_balance: Number(remaining.toFixed(2)),
        },
        after_data: {
          status: updatedFine.status,
          remaining_balance: Number(stillRemaining.toFixed(2)),
          payment_id: payment.id,
          amount,
          payment_method: paymentMethod,
        },
      });

      return {
        code: 200,
        payload: {
          message: stillRemaining <= 0 ? 'Fine paid successfully' : 'Fine payment recorded',
          data: {
            fine_id: updatedFine.id,
            payment_id: payment.id,
            paid_amount: amount,
            remaining_balance: Number(stillRemaining.toFixed(2)),
            status: updatedFine.status,
          },
        },
      };
    });

    return res.status(result.code).json(result.payload);
  } catch (error) {
    console.error('payMyFine error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

// NOTE: không còn route nào gọi hàm này — thanh toán phạt và nạp ví tự phục vụ đã bị gỡ
// vì hệ thống chưa tích hợp cổng thanh toán thật (xem finding CUST-01/LIB-02).
// Việc ghi nhận thanh toán phạt thật do nhân viên thực hiện qua POST /borrow/fines/:id/payments.
async function getMyMomoPaymentStatus(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const orderId = String(req.params.orderId || '').trim();
    if (!orderId || orderId.length > 255) {
      return res.status(400).json({ message: 'orderId là bắt buộc và không được quá 255 ký tự' });
    }

    const payment = await prisma.fine_payments.findFirst({
      where: {
        transaction_reference: orderId,
        payment_method: 'EWALLET',
        fines: { customer_id: customer.id },
      },
      orderBy: { paid_at: 'desc' },
    });

    if (!payment) {
      return res.json({
        data: {
          status: 'PENDING',
          message: 'Payment has not been recorded yet',
        },
      });
    }

    return res.json({
      data: {
        status: 'PAID',
        amount: toNumber(payment.amount),
        message: 'Payment recorded',
      },
    });
  } catch (error) {
    console.error('getMyMomoPaymentStatus error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

// NOTE: không còn route nào gọi hàm này — thanh toán phạt và nạp ví tự phục vụ đã bị gỡ
// vì hệ thống chưa tích hợp cổng thanh toán thật (xem finding CUST-01/LIB-02).
// Việc ghi nhận thanh toán phạt thật do nhân viên thực hiện qua POST /borrow/fines/:id/payments.
async function topupMyAccount(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ message: 'amount phải là số dương' });
    }

    const idempotencyKey = String(req.headers['idempotency-key'] || req.headers['x-idempotency-key'] || '').trim();
    if (!idempotencyKey) {
      return res.status(400).json({ message: 'Cần header Idempotency-Key khi nạp tiền' });
    }

    const result = await prisma.$transaction((tx) => creditAccount(tx, {
      customerId: customer.id,
      actorUserId: req.user?.id || null,
      amount,
      idempotencyKey: `my-topup:${idempotencyKey}`,
      referenceType: 'CUSTOMER_TOPUP',
      note: req.body?.note ? String(req.body.note).slice(0, 1000) : 'Customer self top-up',
      metadata: {
        source: 'MY_ACCOUNT_TOPUP',
      },
    }));

    return res.status(result.idempotent ? 200 : 201).json({
      message: result.idempotent ? 'Top-up already processed' : 'Top-up processed successfully',
      data: {
        ledger_entry_id: result.entry.id,
        credited_amount: result.creditedAmount,
        available_balance: result.newBalance,
      },
    });
  } catch (error) {
    if (error instanceof AccountError) {
      return res.status(409).json({ message: error.message, detail: error.detail || undefined });
    }
    console.error('topupMyAccount error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getMyAccountLedger(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const ledger = await prisma.$transaction((tx) => listAccountLedger(tx, customer.id, req.query || {}));
    return res.json(ledger);
  } catch (error) {
    console.error('getMyAccountLedger error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

module.exports = {
  getMyReservations,
  getMyReservationById,
  createMyReservation,
  cancelMyReservation,
  getMyLoans,
  getMyLoanById,
  requestMyLoanRenewal,
  getMyAccount,
  topupMyAccount,
  getMyAccountLedger,
  getMyFines,
  payMyFine,
  getMyMomoPaymentStatus,
};
