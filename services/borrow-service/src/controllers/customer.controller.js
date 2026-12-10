const { prisma } = require('../lib/prisma');
const { writeAuditLog } = require('../lib/audit');
const { assignDefaultMembership, resolveActiveMembership, countActiveBorrowedItems, computeMembershipEndDate, resolveRenewalStart } = require('../services/membership.service');
const { parseStatusFilter, searchTerm, countByStatus, parseReportFilters } = require('../lib/list-query');

function isUuid(value) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value || ''));
}

// Same phone shape auth-service accepts; a birth date must be a real day, not in the future.
function contactFieldError(phone, birthDate) {
  if (phone && !/^[0-9+()\-\s]{6,30}$/.test(String(phone).trim())) return 'Số điện thoại không đúng định dạng';
  if (birthDate) {
    const date = new Date(birthDate);
    if (Number.isNaN(date.getTime())) return 'Ngày sinh không hợp lệ';
    if (date.getTime() > Date.now()) return 'Ngày sinh không được ở tương lai';
  }
  return null;
}

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || '').trim());
}

function parsePagination(query) {
  const page = Math.max(1, Number.parseInt(String(query.page || '1'), 10) || 1);
  const pageSize = Math.min(100, Math.max(1, Number.parseInt(String(query.pageSize || '20'), 10) || 20));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
}

function generateCustomerCode() {
  const year = new Date().getFullYear();
  const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `CUS-${year}-${suffix}`;
}

function generateCardNumber(customerId) {
  // To the millisecond: a card renewed within the second it was issued used to repeat the number (500).
  const stamp = new Date().toISOString().replace(/[-:TZ.]/g, '').slice(0, 17);
  const idPart = String(customerId || '').replace(/-/g, '').slice(0, 8).toUpperCase();
  return `CARD-${stamp}-${idPart}`;
}

function parseId(value) {
  const id = String(value || '').trim();
  return id || null;
}

async function resolveCurrentCustomer(req) {
  const userId = String(req.user?.id || '').trim();
  const email = String(req.user?.email || '').trim().toLowerCase();

  if (!email) {
    return null;
  }

  const customer = await prisma.customers.findFirst({
    where: {
      email,
    },
  });

  if (!customer && userId) {
    return prisma.customers.findFirst({
      where: {
        customer_code: `AUTH-${userId.slice(0, 12).toUpperCase()}`,
      },
    });
  }

  return customer;
}

async function ensureCurrentCustomer(req) {
  const existed = await resolveCurrentCustomer(req);
  if (existed) {
    return existed;
  }

  const email = String(req.user?.email || '').trim().toLowerCase();
  const fullName = String(req.user?.full_name || req.user?.username || '').trim();
  const userId = String(req.user?.id || '').trim();

  if (!email || !fullName) {
    return null;
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const customer = await tx.customers.create({
        data: {
          customer_code: userId ? `AUTH-${userId.slice(0, 12).toUpperCase()}` : generateCustomerCode(),
          full_name: fullName,
          email,
          status: 'ACTIVE',
        },
      });

      await tx.customer_preferences.create({
        data: { customer_id: customer.id },
      });

      await assignDefaultMembership(tx, {
        customerId: customer.id,
        cardNumber: generateCardNumber(customer.id),
        note: 'Auto assigned from customer self provisioning',
      });

      return customer;
    });

    return created;
  } catch (error) {
    if (error?.code === 'P2002') {
      return prisma.customers.findFirst({ where: { email } });
    }
    throw error;
  }
}

async function listCustomers(req, res) {
  const q = searchTerm(req.query);
  const status = parseStatusFilter(req.query.status);
  const pagination = parsePagination(req.query);
  const report = parseReportFilters(req.query);
  if (!report) return res.status(400).json({ message: 'Bộ lọc ngày không hợp lệ' });

  // Everything except the status condition; per-status counts are taken over this.
  const whereWithoutStatus = {
    ...(report.date && { created_at: report.date }),
    ...(q
      ? {
          OR: [
            { full_name: { contains: q, mode: 'insensitive' } },
            { customer_code: { contains: q, mode: 'insensitive' } },
            { email: { contains: q, mode: 'insensitive' } },
            { phone: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };
  const where = status ? { ...whereWithoutStatus, status } : whereWithoutStatus;

  try {
    const [items, total, statusCounts] = await Promise.all([
      prisma.customers.findMany({
        where,
        orderBy: [{ created_at: 'desc' }],
        skip: pagination.skip,
        take: pagination.take,
      }),
      prisma.customers.count({ where }),
      countByStatus(prisma.customers, whereWithoutStatus),
    ]);

    return res.json({
      data: items,
      meta: {
        page: pagination.page,
        pageSize: pagination.pageSize,
        total,
        totalPages: Math.ceil(total / pagination.pageSize) || 1,
        status_counts: statusCounts,
      },
    });
  } catch (error) {
    console.error('Error while listing customers:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createCustomer(req, res) {
  const { full_name, email, phone, birth_date, address, status } = req.body;
  const actorUserId = req.user?.id || null;

  if (!full_name || String(full_name).trim().length < 2) {
    return res.status(400).json({ message: 'Họ tên (full_name) là bắt buộc và phải có ít nhất 2 ký tự' });
  }

  const resolvedStatus = status || 'ACTIVE';
  if (!['ACTIVE', 'SUSPENDED', 'BLOCKED', 'INACTIVE'].includes(resolvedStatus)) {
    return res.status(400).json({ message: 'Trạng thái không hợp lệ' });
  }

  if (email && !isValidEmail(email)) {
    return res.status(400).json({ message: 'Email không đúng định dạng' });
  }

  const contactError = contactFieldError(phone, birth_date);
  if (contactError) {
    return res.status(400).json({ message: contactError });
  }

  try {
    const created = await prisma.$transaction(async (tx) => {
      const customer = await tx.customers.create({
        data: {
          customer_code: generateCustomerCode(),
          full_name: String(full_name).trim(),
          email: email ? String(email).trim() : null,
          phone: phone ? String(phone).trim() : null,
          birth_date: birth_date ? new Date(birth_date) : null,
          address: address ? String(address).trim() : null,
          status: resolvedStatus,
        },
      });

      await tx.customer_preferences.create({
        data: {
          customer_id: customer.id,
        },
      });

      const assigned = await assignDefaultMembership(tx, {
        customerId: customer.id,
        cardNumber: generateCardNumber(customer.id),
        status: resolvedStatus === 'ACTIVE' ? 'ACTIVE' : 'INACTIVE',
        note: 'Auto assigned on customer creation',
      });

      if (assigned) {
        const { membership, plan: membershipPlan } = assigned;
        await writeAuditLog(tx, {
          actor_user_id: actorUserId,
          action_name: 'AUTO_ASSIGN_CUSTOMER_MEMBERSHIP',
          entity_type: 'CUSTOMER_MEMBERSHIP',
          entity_id: membership.id,
          after_data: {
            customer_id: membership.customer_id,
            plan_id: membership.plan_id,
            plan_code: membershipPlan.code,
            status: membership.status,
          },
        });
      }

      await writeAuditLog(tx, {
        actor_user_id: actorUserId,
        action_name: 'CREATE_CUSTOMER',
        entity_type: 'CUSTOMER',
        entity_id: customer.id,
        after_data: customer,
      });

      return customer;
    });

    return res.status(201).json({ data: created });
  } catch (error) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ message: 'Email, số điện thoại hoặc customer_code đã tồn tại' });
    }
    console.error('Error while creating customer:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getCustomerById(req, res) {
  const id = parseId(req.params.id);
  if (!id || !isUuid(id)) {
    return res.status(400).json({ message: 'Mã bạn đọc không hợp lệ' });
  }

  try {
    const customer = await prisma.customers.findUnique({
      where: { id },
      include: {
        customer_preferences: true,
        customer_memberships: {
          include: { membership_plans: true },
          orderBy: [{ start_date: 'desc' }],
          take: 5,
        },
      },
    });

    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy bạn đọc' });
    }

    return res.json({ data: customer });
  } catch (error) {
    console.error('Error while fetching customer by id:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateCustomer(req, res) {
  const id = parseId(req.params.id);
  const actorUserId = req.user?.id || null;

  if (!id || !isUuid(id)) {
    return res.status(400).json({ message: 'Mã bạn đọc không hợp lệ' });
  }

  const { full_name, email, phone, birth_date, address, status } = req.body;

  if (status && !['ACTIVE', 'SUSPENDED', 'BLOCKED', 'INACTIVE'].includes(status)) {
    return res.status(400).json({ message: 'Trạng thái không hợp lệ' });
  }

  if (email !== undefined && email && !isValidEmail(email)) {
    return res.status(400).json({ message: 'Email không đúng định dạng' });
  }

  const contactError = contactFieldError(phone, birth_date);
  if (contactError) {
    return res.status(400).json({ message: contactError });
  }

  try {
    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.customers.findUnique({ where: { id } });
      if (!existing) {
        return null;
      }

      const customer = await tx.customers.update({
        where: { id },
        data: {
          ...(full_name !== undefined ? { full_name: String(full_name).trim() } : {}),
          ...(email !== undefined ? { email: email ? String(email).trim() : null } : {}),
          ...(phone !== undefined ? { phone: phone ? String(phone).trim() : null } : {}),
          ...(birth_date !== undefined ? { birth_date: birth_date ? new Date(birth_date) : null } : {}),
          ...(address !== undefined ? { address: address ? String(address).trim() : null } : {}),
          ...(status !== undefined ? { status } : {}),
        },
      });

      await writeAuditLog(tx, {
        actor_user_id: actorUserId,
        action_name: 'UPDATE_CUSTOMER',
        entity_type: 'CUSTOMER',
        entity_id: customer.id,
        before_data: existing,
        after_data: customer,
      });

      return customer;
    });

    if (!updated) {
      return res.status(404).json({ message: 'Không tìm thấy bạn đọc' });
    }

    return res.json({ data: updated });
  } catch (error) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ message: 'Email hoặc số điện thoại đã tồn tại' });
    }
    console.error('Error while updating customer:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

/** What a reader (or staff) sees about the current card: plan terms, card
 *  dates and the effective limits. No internal plan code beyond what staff
 *  already used, no audit fields. */
function toMembershipView(customerId, membershipInfo, activeLoanCount, totalFineBalance) {
  const { membership, plan, limits } = membershipInfo;
  return {
    customer_id: customerId,
    membership_id: membership.id,
    card_number: membership.card_number,
    status: membership.status,
    start_date: membership.start_date,
    end_date: membership.end_date,
    plan_id: plan.id,
    plan_code: plan.code,
    plan_name: plan.name,
    plan_description: plan.description || null,
    price: Number(plan.price),
    duration_days: plan.duration_days,
    limits,
    active_loan_count: activeLoanCount,
    remaining_loan_slots: Math.max(0, limits.max_active_loans - activeLoanCount),
    outstanding_fine_balance: Number(totalFineBalance),
  };
}

async function getActiveMembership(req, res) {
  const id = parseId(req.params.id);

  if (!id || !isUuid(id)) {
    return res.status(400).json({ message: 'Mã bạn đọc không hợp lệ' });
  }

  try {
    const customer = await prisma.customers.findUnique({ where: { id } });
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy bạn đọc' });
    }

    const membershipInfo = await resolveActiveMembership(prisma, id);
    if (!membershipInfo) {
      return res.status(404).json({ message: 'Không tìm thấy thẻ thành viên còn hiệu lực' });
    }

    const activeLoanCount = await countActiveBorrowedItems(prisma, id);

    return res.json({ data: toMembershipView(id, membershipInfo, activeLoanCount, customer.total_fine_balance) });
  } catch (error) {
    console.error('Error while loading active membership:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function renewMembership(req, res) {
  const id = parseId(req.params.id);
  if (!id || !isUuid(id)) {
    return res.status(400).json({ message: 'Mã bạn đọc không hợp lệ' });
  }

  // Omitted: the plan's own duration_days (resolved below once the plan is known).
  const requestedDuration = req.body?.duration_days == null ? null : Number(req.body.duration_days);
  if (requestedDuration !== null && (!Number.isInteger(requestedDuration) || requestedDuration <= 0)) {
    return res.status(400).json({ message: 'duration_days phải là số nguyên dương' });
  }

  try {
    const customer = await prisma.customers.findUnique({ where: { id } });
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy bạn đọc' });
    }

    const currentMembership = await prisma.customer_memberships.findFirst({
      where: { customer_id: id },
      orderBy: [{ start_date: 'desc' }, { created_at: 'desc' }],
    });

    const planId = req.body?.plan_id ? String(req.body.plan_id) : currentMembership?.plan_id;
    if (!planId) {
      return res.status(400).json({ message: 'Cần plan_id khi bạn đọc chưa từng có thẻ thành viên' });
    }
    if (!isUuid(planId)) {
      return res.status(400).json({ message: 'plan_id phải là UUID hợp lệ' });
    }

    const plan = await prisma.membership_plans.findUnique({ where: { id: planId } });
    if (!plan || !plan.is_active) {
      return res.status(404).json({ message: 'Không tìm thấy gói thành viên hoặc gói đã ngừng hoạt động' });
    }

    const startDate = resolveRenewalStart(currentMembership?.end_date || null);
    const endDate = computeMembershipEndDate(startDate, requestedDuration ?? plan.duration_days);

    const membership = await prisma.$transaction(async (tx) => {
      const created = await tx.customer_memberships.create({
        data: {
          customer_id: id,
          plan_id: plan.id,
          card_number: generateCardNumber(id),
          start_date: startDate,
          end_date: endDate,
          status: 'ACTIVE',
          note: `Renewed from membership ${currentMembership?.card_number || 'N/A'}`,
        },
      });

      await writeAuditLog(tx, {
        actor_user_id: req.user?.id || null,
        action_name: 'RENEW_CUSTOMER_MEMBERSHIP',
        entity_type: 'CUSTOMER_MEMBERSHIP',
        entity_id: created.id,
        before_data: currentMembership ? { end_date: currentMembership.end_date, status: currentMembership.status } : null,
        after_data: { end_date: created.end_date, plan_id: created.plan_id, card_number: created.card_number },
      });

      return created;
    });

    return res.status(201).json({
      data: {
        membership_id: membership.id,
        card_number: membership.card_number,
        plan_id: membership.plan_id,
        start_date: membership.start_date,
        end_date: membership.end_date,
      },
    });
  } catch (error) {
    console.error('renewMembership error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getMyProfile(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const withPrefs = await prisma.customers.findUnique({
      where: { id: customer.id },
      include: {
        customer_preferences: true,
      },
    });

    return res.json({ data: withPrefs });
  } catch (error) {
    console.error('Error while loading own profile:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateMyProfile(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const { full_name, phone, birth_date, address } = req.body || {};

    // Column limits (customers: full_name VarChar(150), phone VarChar(30)) and a real
    // past date — an invalid birth_date used to reach Prisma and come back as a 500.
    if (full_name !== undefined) {
      const name = String(full_name ?? '').trim();
      if (!name || name.length > 150) {
        return res.status(400).json({ message: 'Họ tên không được để trống và tối đa 150 ký tự' });
      }
    }
    if (phone !== undefined && phone !== null && phone !== '') {
      const value = String(phone).trim();
      if (!/^\+?[0-9][0-9 .-]{6,28}$/.test(value)) {
        return res.status(400).json({ message: 'Số điện thoại không hợp lệ' });
      }
    }
    if (birth_date !== undefined && birth_date !== null && birth_date !== '') {
      const date = new Date(birth_date);
      if (Number.isNaN(date.getTime()) || date.getTime() > Date.now() || date.getUTCFullYear() < 1900) {
        return res.status(400).json({ message: 'Ngày sinh không hợp lệ' });
      }
    }
    if (address !== undefined && address !== null && String(address).length > 500) {
      return res.status(400).json({ message: 'Địa chỉ tối đa 500 ký tự' });
    }

    const updated = await prisma.customers.update({
      where: { id: customer.id },
      data: {
        ...(full_name !== undefined ? { full_name: String(full_name).trim() } : {}),
        ...(phone !== undefined ? { phone: phone ? String(phone).trim() : null } : {}),
        ...(birth_date !== undefined ? { birth_date: birth_date ? new Date(birth_date) : null } : {}),
        ...(address !== undefined ? { address: address ? String(address).trim() : null } : {}),
      },
      include: {
        customer_preferences: true,
      },
    });

    return res.json({
      message: 'Profile updated',
      data: updated,
    });
  } catch (error) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ message: 'Số điện thoại này đã được dùng cho tài khoản khác' });
    }
    console.error('Error while updating own profile:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function getMyMembership(req, res) {
  try {
    const customer = await ensureCurrentCustomer(req);
    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy hồ sơ bạn đọc' });
    }

    const membershipInfo = await resolveActiveMembership(prisma, customer.id);
    if (!membershipInfo) {
      return res.status(404).json({ message: 'Không tìm thấy thẻ thành viên còn hiệu lực' });
    }

    const activeLoanCount = await countActiveBorrowedItems(prisma, customer.id);

    return res.json({ data: toMembershipView(customer.id, membershipInfo, activeLoanCount, customer.total_fine_balance) });
  } catch (error) {
    console.error('Error while loading own membership:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function provisionCustomerFromAuth(req, res) {
  const internalServiceKey = String(process.env.INTERNAL_SERVICE_KEY || '').trim();

  const providedKey = String(req.headers['x-internal-service-key'] || '').trim();
  if (!internalServiceKey || providedKey !== internalServiceKey) {
    return res.status(401).json({ message: 'Unauthorized internal call' });
  }

  const email = String(req.body?.email || '').trim().toLowerCase();
  const full_name = String(req.body?.full_name || '').trim();
  const userId = String(req.body?.user_id || '').trim();

  if (!email || !full_name) {
    return res.status(400).json({ message: 'Cần có đủ email và full_name' });
  }

  try {
    const existing = await prisma.customers.findFirst({ where: { email } });
    if (existing) {
      return res.json({ data: existing, created: false });
    }

    const created = await prisma.$transaction(async (tx) => {
      const customer = await tx.customers.create({
        data: {
          customer_code: userId ? `AUTH-${userId.slice(0, 12).toUpperCase()}` : generateCustomerCode(),
          full_name,
          email,
          status: 'ACTIVE',
        },
      });

      await tx.customer_preferences.create({
        data: {
          customer_id: customer.id,
        },
      });

      await assignDefaultMembership(tx, {
        customerId: customer.id,
        cardNumber: generateCardNumber(customer.id),
        note: 'Auto assigned from auth register',
      });

      return customer;
    });

    return res.status(201).json({ data: created, created: true });
  } catch (error) {
    if (error?.code === 'P2002') {
      return res.status(409).json({ message: 'Hồ sơ bạn đọc đã tồn tại' });
    }
    console.error('Error while provisioning customer:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function resolveCustomerByAuth(req, res) {
  const internalKey = process.env.INTERNAL_SERVICE_KEY || '';
  if (!internalKey || req.headers['x-internal-service-key'] !== internalKey) {
    return res.status(403).json({ message: 'Bạn không có quyền thực hiện thao tác này' });
  }

  const { email, user_id } = req.query;
  if (!email && !user_id) {
    return res.status(400).json({ message: 'Cần có email hoặc user_id' });
  }

  try {
    let customer = null;

    if (email) {
      customer = await prisma.customers.findFirst({
        where: { email: String(email).trim().toLowerCase() },
        select: { id: true },
      });
    }

    if (!customer && user_id) {
      const code = `AUTH-${String(user_id).slice(0, 12).toUpperCase()}`;
      customer = await prisma.customers.findFirst({
        where: { customer_code: code },
        select: { id: true },
      });
    }

    if (!customer) {
      return res.status(404).json({ message: 'Không tìm thấy bạn đọc' });
    }

    return res.json({ customer_id: customer.id });
  } catch (err) {
    console.error('[resolveCustomerByAuth] error:', err.message);
    return res.status(500).json({ message: 'Internal error' });
  }
}

module.exports = {
  toMembershipView,
  listCustomers,
  createCustomer,
  getCustomerById,
  updateCustomer,
  getActiveMembership,
  renewMembership,
  getMyProfile,
  updateMyProfile,
  getMyMembership,
  provisionCustomerFromAuth,
  ensureCurrentCustomer,
  resolveCustomerByAuth,
};
