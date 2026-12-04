const bcrypt = require('bcryptjs');
const BCRYPT_ROUNDS = 12;
const prisma = require('../lib/prisma');
const { revokeUserTokensIssuedBefore } = require('../lib/token-revocation');
const { createWarehouseDirectory, WarehouseDirectoryUnavailableError } = require('../lib/warehouse-directory');
const { AssignmentError, normalizeScopeInput, normalizePrimaryInput, normalizeRoleCodes } = require('../lib/warehouse-assignment');

const warehouseDirectory = createWarehouseDirectory();

// The user's warehouse scope rows, as one JSON array column (a subquery, so the
// role join does not multiply them).
const WAREHOUSE_SCOPES_COLUMN = `
        COALESCE(
          (SELECT json_agg(json_build_object('warehouse_id', s.warehouse_id, 'access_level', s.access_level) ORDER BY s.created_at)
             FROM user_warehouse_scopes s WHERE s.user_id = u.id),
          '[]'::json
        ) AS warehouse_scopes`;

function normalizeText(value) {
  return String(value || '').trim();
}

function normalizeEmail(value) {
  const email = String(value || '').trim();
  return email ? email.toLowerCase() : null;
}

// PENDING_VERIFICATION: self-registered, email not confirmed yet (auth.controller.js).
// An administrator may activate such an account by setting ACTIVE.
const VALID_USER_STATUSES = new Set(['ACTIVE', 'INACTIVE', 'LOCKED', 'PENDING', 'PENDING_VERIFICATION']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function uniqueStringArray(values) {
  return [...new Set((Array.isArray(values) ? values : []).map((v) => String(v).trim()).filter(Boolean))];
}

function isValidUuid(value) {
  return UUID_RE.test(String(value || '').trim());
}

// users.full_name is VARCHAR(150)
const FULL_NAME_MAX = 150;

function validateEmail(email) {
  return Boolean(email && email.includes('@') && email.indexOf('@') > 0 && email.split('@')[1]?.includes('.'));
}

function validateStatus(status) {
  return VALID_USER_STATUSES.has(status);
}

async function resolveRoleIds(tx, roleIds, roleCodes) {
  if (roleIds !== undefined && !Array.isArray(roleIds)) {
    throw new Error('INVALID_ROLE_IDS');
  }

  if (roleCodes !== undefined && !Array.isArray(roleCodes)) {
    throw new Error('INVALID_ROLE_CODES');
  }

  const directIds = uniqueStringArray(roleIds);
  const codes = uniqueStringArray(roleCodes).map((code) => code.toUpperCase());

  if (directIds.some((id) => !isValidUuid(id))) {
    throw new Error('INVALID_ROLE_IDS');
  }

  const fromCodes = codes.length
    ? await tx.$queryRawUnsafe(
        `SELECT id, code FROM roles WHERE code = ANY($1::text[])`,
        codes
      )
    : [];

  if (fromCodes.length !== codes.length) {
    throw new Error('INVALID_ROLE_CODES');
  }

  const mergedIds = uniqueStringArray([
    ...directIds,
    ...fromCodes.map((r) => r.id),
  ]);

  if (!mergedIds.length) return [];

  const existing = await tx.$queryRawUnsafe(
    `SELECT id FROM roles WHERE id = ANY($1::uuid[])`,
    mergedIds
  );

  const existingIds = new Set(existing.map((r) => r.id));
  if (directIds.some((id) => !existingIds.has(id)) || existing.length !== mergedIds.length) {
    throw new Error('INVALID_ROLE_IDS');
  }

  return existing.map((r) => r.id);
}

async function getUserWithRoles(tx, userId) {
  const rows = await tx.$queryRawUnsafe(
    `
      SELECT
        u.id,
        u.username,
        u.email,
        u.full_name,
        u.phone,
        u.status,
        u.is_superuser,
        u.primary_warehouse_id,
        u.email_verified_at,
        u.email_otp_2fa_enabled,
        u.created_at,
        u.updated_at,
        COALESCE(
          json_agg(DISTINCT jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name))
          FILTER (WHERE r.id IS NOT NULL),
          '[]'::json
        ) AS roles,${WAREHOUSE_SCOPES_COLUMN}
      FROM users u
      LEFT JOIN user_roles ur ON ur.user_id = u.id AND (ur.expires_at IS NULL OR ur.expires_at > NOW())
      LEFT JOIN roles r ON r.id = ur.role_id
      WHERE u.id = $1::uuid
      GROUP BY u.id
      LIMIT 1
    `,
    userId
  );

  return rows[0] || null;
}

async function writeAuditLog(tx, req, actionName, entityId, detail = {}) {
  await tx.$executeRawUnsafe(
    `
      INSERT INTO auth_audit_logs (actor_user_id, action_name, entity_type, entity_id, detail, ip_address, user_agent)
      VALUES ($1::uuid, $2, 'USER', $3::uuid, $4::jsonb, $5, $6)
    `,
    req.auth?.sub || null,
    actionName,
    entityId,
    JSON.stringify(detail),
    req.ip || null,
    req.headers['user-agent'] || null
  );
}

async function listUsers(req, res) {
  try {
    const search = normalizeText(req.query.search);
    const status = normalizeText(req.query.status).toUpperCase();

    const conditions = ['u.deleted_at IS NULL'];
    const params = [];

    if (search) {
      params.push(`%${search}%`);
      const i = params.length;
      conditions.push(`(u.full_name ILIKE $${i} OR u.username ILIKE $${i} OR COALESCE(u.email::text, '') ILIKE $${i})`);
    }

    if (status) {
      params.push(status);
      conditions.push(`u.status = $${params.length}`);
    }

    const role = normalizeText(req.query.role).toUpperCase();
    if (role) {
      params.push(role);
      conditions.push(`EXISTS (
        SELECT 1 FROM user_roles fr JOIN roles frr ON frr.id = fr.role_id
         WHERE fr.user_id = u.id AND frr.code = $${params.length}
           AND (fr.expires_at IS NULL OR fr.expires_at > NOW()))`);
    }

    const warehouseId = normalizeText(req.query.warehouse_id).toLowerCase();
    if (warehouseId) {
      if (!isValidUuid(warehouseId)) {
        return res.status(400).json({ message: 'warehouse_id phải là UUID' });
      }
      params.push(warehouseId);
      conditions.push(`EXISTS (SELECT 1 FROM user_warehouse_scopes fs WHERE fs.user_id = u.id AND fs.warehouse_id = $${params.length}::uuid)`);
    }

    const query = `
      SELECT
        u.id,
        u.username,
        u.email,
        u.full_name,
        u.phone,
        u.status,
        u.is_superuser,
        u.primary_warehouse_id,
        u.email_verified_at,
        u.email_otp_2fa_enabled,
        u.created_at,
        u.updated_at,
        COALESCE(
          json_agg(DISTINCT jsonb_build_object('id', r.id, 'code', r.code, 'name', r.name))
          FILTER (WHERE r.id IS NOT NULL),
          '[]'::json
        ) AS roles,${WAREHOUSE_SCOPES_COLUMN}
      FROM users u
      LEFT JOIN user_roles ur ON ur.user_id = u.id AND (ur.expires_at IS NULL OR ur.expires_at > NOW())
      LEFT JOIN roles r ON r.id = ur.role_id
      WHERE ${conditions.join(' AND ')}
      GROUP BY u.id
      ORDER BY u.created_at DESC
    `;

    const users = await prisma.$queryRawUnsafe(query, ...params);
    return res.json({ data: users });
  } catch (error) {
    console.error('listUsers error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createUser(req, res) {
  try {
    const username = normalizeText(req.body?.username);
    const fullName = normalizeText(req.body?.full_name);
    const email = normalizeEmail(req.body?.email);
    const phone = normalizeText(req.body?.phone) || null;
    const password = String(req.body?.password || '');
    const status = normalizeText(req.body?.status).toUpperCase() || 'ACTIVE';
    // Only an existing superuser may mint another one — otherwise any account holding
    // auth.users.write could self-escalate by setting this flag on a new user.
    const isSuperuser = req.user?.is_superuser === true ? Boolean(req.body?.is_superuser) : false;

    if (!username) {
      return res.status(400).json({ message: 'Thiếu tên đăng nhập (username)' });
    }

    if (!fullName) {
      return res.status(400).json({ message: 'Thiếu họ tên (full_name)' });
    }

    if (fullName.length > FULL_NAME_MAX) {
      return res.status(400).json({ message: `Họ tên tối đa ${FULL_NAME_MAX} ký tự` });
    }

    if (!email) {
      return res.status(400).json({ message: 'Thiếu email' });
    }

    if (!validateEmail(email)) {
      return res.status(400).json({ message: 'Email không đúng định dạng' });
    }

    if (!password) {
      return res.status(400).json({ message: 'Thiếu mật khẩu (password)' });
    }

    if (password.length < 6) {
      return res.status(400).json({ message: 'Mật khẩu phải có ít nhất 6 ký tự' });
    }

    if (!validateStatus(status)) {
      return res.status(400).json({ message: 'Trạng thái không hợp lệ' });
    }

    // Warehouse assignment at creation (same rules as PUT /iam/users/:id/warehouse-scopes):
    // known access levels, no duplicate, warehouses that exist and are active,
    // and the primary warehouse - a preference, never a grant - among them.
    const warehouseScopes = req.body?.warehouse_scopes === undefined ? [] : normalizeScopeInput(req.body.warehouse_scopes);
    const primaryWarehouseId = normalizePrimaryInput(req.body?.primary_warehouse_id) || null;
    if (primaryWarehouseId && !warehouseScopes.some((row) => row.warehouse_id === primaryWarehouseId)) {
      throw new AssignmentError(400, 'PRIMARY_NOT_IN_SCOPE', 'Kho chính phải là một trong các kho được phân công');
    }
    if (warehouseScopes.length) {
      const known = await warehouseDirectory.lookup(warehouseScopes.map((row) => row.warehouse_id));
      for (const row of warehouseScopes) {
        const warehouse = known.get(row.warehouse_id);
        if (!warehouse) throw new AssignmentError(404, 'WAREHOUSE_NOT_FOUND', 'Kho không tồn tại', { warehouse_id: row.warehouse_id });
        if (!warehouse.is_active) throw new AssignmentError(400, 'WAREHOUSE_INACTIVE', 'Không thể phân công vào kho đã ngừng hoạt động', { warehouse_id: row.warehouse_id });
      }
    }

    const user = await prisma.$transaction(async (tx) => {
      const existed = await tx.$queryRawUnsafe(
        `
          SELECT id
          FROM users
          WHERE lower(username::text) = lower($1)
             OR ($2::text IS NOT NULL AND lower(email::text) = lower($2))
          LIMIT 1
        `,
        username,
        email
      );

      if (existed.length) {
        throw new Error('CONFLICT_USER');
      }

      const roleIds = await resolveRoleIds(tx, req.body?.role_ids, req.body?.role_codes);
      if (warehouseScopes.length) {
        const roleRows = roleIds.length
          ? await tx.$queryRawUnsafe(`SELECT code FROM roles WHERE id = ANY($1::uuid[])`, roleIds)
          : [];
        const internal = normalizeRoleCodes(roleRows.map((r) => r.code))
          .some((code) => ['ADMIN', 'MANAGER', 'WAREHOUSE_STAFF', 'LIBRARIAN'].includes(code));
        if (!internal) throw new AssignmentError(400, 'TARGET_NOT_INTERNAL', 'Chỉ tài khoản nội bộ mới được phân công kho');
      }
      const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);

      const inserted = await tx.$queryRawUnsafe(
        `
        INSERT INTO users (
          username, email, password_hash, full_name, phone, status, is_superuser, primary_warehouse_id, updated_at
        )
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8::uuid, NOW())
        RETURNING id, username, email, full_name, phone, status, is_superuser, primary_warehouse_id, created_at, updated_at
      `,
        username,
        email,
        passwordHash,
        fullName,
        phone,
        status,
        isSuperuser,
        primaryWarehouseId
      );

      for (const roleId of roleIds) {
        await tx.$executeRawUnsafe(
          `
          INSERT INTO user_roles (user_id, role_id)
          VALUES ($1::uuid, $2::uuid)
          ON CONFLICT DO NOTHING
        `,
          inserted[0].id,
          roleId
        );
      }

      await writeAuditLog(tx, req, 'USER_CREATED', inserted[0].id, {
        username,
        email,
        role_ids: roleIds,
      });

      if (roleIds.length) {
        await writeAuditLog(tx, req, 'USER_ROLES_ASSIGNED', inserted[0].id, { role_ids: roleIds });
      }

      for (const row of warehouseScopes) {
        await tx.$executeRawUnsafe(
          `INSERT INTO user_warehouse_scopes (user_id, warehouse_id, access_level, assigned_by_user_id)
           VALUES ($1::uuid, $2::uuid, $3, $4::uuid)`,
          inserted[0].id,
          row.warehouse_id,
          row.access_level,
          req.auth?.sub || null,
        );
      }
      if (warehouseScopes.length) {
        await writeAuditLog(tx, req, 'USER_WAREHOUSE_SCOPES_UPDATED', inserted[0].id, {
          added: warehouseScopes,
          removed: [],
          changed: [],
          primary_before: null,
          primary_after: primaryWarehouseId,
        });
      }

      return getUserWithRoles(tx, inserted[0].id);
    });

    return res.status(201).json({ message: 'User created', data: user });
  } catch (error) {
    if (error instanceof AssignmentError) {
      return res.status(error.status).json({ message: error.message, code: error.code, ...(error.details ? { details: error.details } : {}) });
    }
    if (error instanceof WarehouseDirectoryUnavailableError) {
      return res.status(503).json({ message: error.message, code: error.code });
    }
    if (error.message === 'CONFLICT_USER') {
      return res.status(409).json({ message: 'Email hoặc tên đăng nhập đã tồn tại' });
    }
    if (error.message === 'INVALID_ROLE_IDS') {
      return res.status(400).json({ message: 'Có role_ids không hợp lệ' });
    }
    if (error.message === 'INVALID_ROLE_CODES') {
      return res.status(400).json({ message: 'Có role_codes không hợp lệ' });
    }
    console.error('createUser error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateUser(req, res) {
  try {
    const userId = normalizeText(req.params.id);

    if (!userId) {
      return res.status(400).json({ message: 'Thiếu mã người dùng (user id)' });
    }

    const payload = req.body || {};
    const updates = [];
    const params = [];
    let nextEmail = null;
    let nextStatus = null;

    if (payload.full_name !== undefined) {
      const fullName = normalizeText(payload.full_name);
      if (!fullName) {
        return res.status(400).json({ message: 'Thiếu họ tên (full_name)' });
      }
      if (fullName.length > FULL_NAME_MAX) {
        return res.status(400).json({ message: `Họ tên tối đa ${FULL_NAME_MAX} ký tự` });
      }
      params.push(fullName);
      updates.push(`full_name = $${params.length}`);
    }

    if (payload.phone !== undefined) {
      params.push(normalizeText(payload.phone) || null);
      updates.push(`phone = $${params.length}`);
    }

    if (payload.status !== undefined) {
      nextStatus = normalizeText(payload.status).toUpperCase();
      if (!validateStatus(nextStatus)) {
        return res.status(400).json({ message: 'Trạng thái không hợp lệ' });
      }
      params.push(nextStatus);
      updates.push(`status = $${params.length}`);
    }

    if (payload.email !== undefined) {
      nextEmail = normalizeEmail(payload.email);
      if (!nextEmail) {
        return res.status(400).json({ message: 'Thiếu email' });
      }
      if (!validateEmail(nextEmail)) {
        return res.status(400).json({ message: 'Email không đúng định dạng' });
      }
      params.push(nextEmail);
      updates.push(`email = $${params.length}`);
    }

    // Per-account email OTP second factor (honoured when STAFF_EMAIL_OTP_MODE is
    // optional/required). Only for a confirmed address, so the codes have somewhere
    // to go; turning it off is the recovery path for a staff member who lost access.
    let enablingEmailOtp = false;
    if (payload.email_otp_2fa_enabled !== undefined) {
      if (typeof payload.email_otp_2fa_enabled !== 'boolean') {
        return res.status(400).json({ message: 'email_otp_2fa_enabled phải là true hoặc false' });
      }
      enablingEmailOtp = payload.email_otp_2fa_enabled;
      params.push(payload.email_otp_2fa_enabled);
      updates.push(`email_otp_2fa_enabled = $${params.length}`);
    }

    let nextPrimaryWarehouseId;
    if (payload.primary_warehouse_id !== undefined) {
      if (!isValidUuid(userId)) {
        return res.status(400).json({ message: 'User id phải là UUID' });
      }
      try {
        nextPrimaryWarehouseId = normalizePrimaryInput(payload.primary_warehouse_id);
      } catch (error) {
        return res.status(error.status || 400).json({ message: error.message, code: error.code });
      }
      params.push(nextPrimaryWarehouseId);
      updates.push(`primary_warehouse_id = $${params.length}::uuid`);
    }

    const roleIdsInput = payload.role_ids !== undefined || payload.role_codes !== undefined;

    if (!updates.length && !roleIdsInput) {
      return res.status(400).json({ message: 'Không có trường nào để cập nhật' });
    }

    const updatedUser = await prisma.$transaction(async (tx) => {
      if (payload.email !== undefined) {
        const existingEmail = await tx.$queryRawUnsafe(
          `
            SELECT id
            FROM users
            WHERE lower(email::text) = lower($1)
              AND id <> $2::uuid
              AND deleted_at IS NULL
            LIMIT 1
          `,
          nextEmail,
          userId
        );

        if (existingEmail.length) {
          throw new Error('CONFLICT_USER');
        }
      }

      const roleIds = roleIdsInput ? await resolveRoleIds(tx, payload.role_ids, payload.role_codes) : null;

      if (enablingEmailOtp || payload.email !== undefined) {
        const currentRows = await tx.$queryRawUnsafe(`SELECT email, email_verified_at FROM users WHERE id = $1::uuid`, userId);
        const current = currentRows[0];
        if (!current) throw new Error('USER_NOT_FOUND');
        const emailChanges = payload.email !== undefined && String(current.email).toLowerCase() !== nextEmail;
        // A new address starts unconfirmed.
        if (emailChanges) updates.push('email_verified_at = NULL');
        if (enablingEmailOtp && (emailChanges || !current.email_verified_at)) throw new Error('EMAIL_NOT_VERIFIED');
      }

      if (nextPrimaryWarehouseId) {
        const scoped = await tx.$queryRawUnsafe(
          `SELECT 1 FROM user_warehouse_scopes WHERE user_id = $1::uuid AND warehouse_id = $2::uuid`,
          userId,
          nextPrimaryWarehouseId
        );
        if (!scoped.length) throw new Error('PRIMARY_NOT_IN_SCOPE');
      }

      let user = null;

      if (updates.length) {
        updates.push('updated_at = NOW()');
        params.push(userId);
        const query = `
          UPDATE users
          SET ${updates.join(', ')}
          WHERE id = $${params.length}::uuid
          RETURNING id, username, email, full_name, phone, status, is_superuser, primary_warehouse_id, created_at, updated_at
        `;

        const rows = await tx.$queryRawUnsafe(query, ...params);
        user = rows[0];
      } else {
        const rows = await tx.$queryRawUnsafe(
          `SELECT id, username, email, full_name, phone, status, is_superuser, primary_warehouse_id, created_at, updated_at FROM users WHERE id = $1::uuid`,
          userId
        );
        user = rows[0];
      }

      if (!user) {
        throw new Error('USER_NOT_FOUND');
      }

      if (roleIdsInput) {
        await tx.$executeRawUnsafe(`DELETE FROM user_roles WHERE user_id = $1::uuid`, userId);

        for (const roleId of roleIds) {
          await tx.$executeRawUnsafe(
            `INSERT INTO user_roles (user_id, role_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`,
            userId,
            roleId
          );
        }

        await writeAuditLog(tx, req, 'USER_ROLES_ASSIGNED', userId, { role_ids: roleIds });
      }

      await writeAuditLog(tx, req, 'USER_UPDATED', userId, {
        fields: updates.map((update) => update.split(' = ')[0]).filter((field) => field !== 'updated_at'),
        role_ids_updated: roleIdsInput,
      });

      return getUserWithRoles(tx, userId);
    });

    // Locking/deactivating an account should end its existing sessions too, not just
    // block future logins — otherwise a token issued before this stays usable until it
    // naturally expires. See auth.middleware.js authenticateToken in every service.
    // A role change does the same (Copilot 3.2): inventory/analytics/borrow read the
    // roles and permissions from the JWT, so an old token would keep the old rights.
    // Turning the second factor on ends the sessions that were opened without it.
    if ((nextStatus && nextStatus !== 'ACTIVE') || roleIdsInput || enablingEmailOtp) {
      await revokeUserTokensIssuedBefore(userId);
    }
    // a locked / deactivated account loses its warehouse access at once in
    // inventory too (the scope check there refuses non-ACTIVE users)
    if (nextStatus) await warehouseDirectory.notifyScopeChanged(userId);

    return res.json({ message: 'User updated', data: updatedUser });
  } catch (error) {
    if (error.message === 'USER_NOT_FOUND') {
      return res.status(404).json({ message: 'Không tìm thấy người dùng' });
    }
    if (error.message === 'PRIMARY_NOT_IN_SCOPE') {
      return res.status(400).json({ message: 'Kho chính phải là một trong các kho được phân công', code: 'PRIMARY_NOT_IN_SCOPE' });
    }
    if (error.message === 'CONFLICT_USER') {
      return res.status(409).json({ message: 'Email hoặc tên đăng nhập đã tồn tại' });
    }
    if (error.message === 'EMAIL_NOT_VERIFIED') {
      return res.status(400).json({ message: 'Xác thực email của tài khoản trước khi bật mã đăng nhập qua email', code: 'EMAIL_NOT_VERIFIED' });
    }
    if (error.message === 'INVALID_ROLE_IDS') {
      return res.status(400).json({ message: 'Có role_ids không hợp lệ' });
    }
    if (error.message === 'INVALID_ROLE_CODES') {
      return res.status(400).json({ message: 'Có role_codes không hợp lệ' });
    }
    console.error('updateUser error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function listRoles(req, res) {
  try {
    const roles = await prisma.$queryRawUnsafe(`
      SELECT
        r.id,
        r.code,
        r.name,
        r.description,
        r.is_system,
        r.created_at,
        r.updated_at,
        COUNT(DISTINCT ur.user_id)::int AS user_count,
        COALESCE(
          json_agg(
            DISTINCT jsonb_build_object(
              'id', p.id,
              'code', p.code,
              'module_name', p.module_name,
              'action_name', p.action_name,
              'description', p.description
            )
          ) FILTER (WHERE p.id IS NOT NULL),
          '[]'::json
        ) AS permissions
      FROM roles r
      LEFT JOIN user_roles ur ON ur.role_id = r.id
      LEFT JOIN role_permissions rp ON rp.role_id = r.id
      LEFT JOIN permissions p ON p.id = rp.permission_id
      GROUP BY r.id
      ORDER BY r.name ASC
    `);

    return res.json({ data: roles });
  } catch (error) {
    console.error('listRoles error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function createRole(req, res) {
  try {
    const code = normalizeText(req.body?.code).toUpperCase();
    const name = normalizeText(req.body?.name);
    const description = normalizeText(req.body?.description) || null;
    const isSystem = Boolean(req.body?.is_system);
    const permissionIds = uniqueStringArray(req.body?.permission_ids);

    if (!code || !name) {
      return res.status(400).json({ message: 'Cần có đủ code và name' });
    }

    const role = await prisma.$transaction(async (tx) => {
      const existing = await tx.$queryRawUnsafe(`SELECT id FROM roles WHERE code = $1 LIMIT 1`, code);
      if (existing.length) {
        throw new Error('CONFLICT_ROLE');
      }

      const inserted = await tx.$queryRawUnsafe(
        `
          INSERT INTO roles (code, name, description, is_system, updated_at)
          VALUES ($1, $2, $3, $4, NOW())
          RETURNING id, code, name, description, is_system, created_at, updated_at
        `,
        code,
        name,
        description,
        isSystem
      );

      const roleId = inserted[0].id;

      if (permissionIds.length) {
        const availablePermissions = await tx.$queryRawUnsafe(
          `SELECT id FROM permissions WHERE id = ANY($1::uuid[])`,
          permissionIds
        );

        for (const permission of availablePermissions) {
          await tx.$executeRawUnsafe(
            `INSERT INTO role_permissions (role_id, permission_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`,
            roleId,
            permission.id
          );
        }
      }

      return inserted[0];
    });

    return res.status(201).json({ message: 'Role created', data: role });
  } catch (error) {
    if (error.message === 'CONFLICT_ROLE') {
      return res.status(409).json({ message: 'Mã vai trò đã tồn tại' });
    }
    console.error('createRole error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function listPermissions(req, res) {
  try {
    const permissions = await prisma.$queryRawUnsafe(`
      SELECT id, code, module_name, action_name, description
      FROM permissions
      ORDER BY module_name ASC, code ASC
    `);

    return res.json({ data: permissions });
  } catch (error) {
    console.error('listPermissions error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

async function updateRolePermissions(req, res) {
  try {
    const roleId = normalizeText(req.params.id);
    const permissionIds = uniqueStringArray(req.body?.permission_ids);

    if (!roleId) {
      return res.status(400).json({ message: 'Thiếu mã vai trò (role id)' });
    }

    const affectedUserIds = await prisma.$transaction(async (tx) => {
      const roleRows = await tx.$queryRawUnsafe(`SELECT id FROM roles WHERE id = $1::uuid`, roleId);
      if (!roleRows.length) {
        throw new Error('ROLE_NOT_FOUND');
      }

      await tx.$executeRawUnsafe(`DELETE FROM role_permissions WHERE role_id = $1::uuid`, roleId);

      if (permissionIds.length) {
        const validPermissions = await tx.$queryRawUnsafe(
          `SELECT id FROM permissions WHERE id = ANY($1::uuid[])`,
          permissionIds
        );

        for (const permission of validPermissions) {
          await tx.$executeRawUnsafe(
            `INSERT INTO role_permissions (role_id, permission_id) VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`,
            roleId,
            permission.id
          );
        }
      }
      const holders = await tx.$queryRawUnsafe(`SELECT user_id::text AS user_id FROM user_roles WHERE role_id = $1::uuid`, roleId);
      return holders.map((row) => row.user_id);
    });

    // Every holder of the role carries its old permission list in their JWT:
    // end those sessions so the next token has the new list (Copilot 3.2).
    for (const holderId of affectedUserIds) {
      await revokeUserTokensIssuedBefore(holderId);
    }

    return res.json({ message: 'Role permissions updated' });
  } catch (error) {
    if (error.message === 'ROLE_NOT_FOUND') {
      return res.status(404).json({ message: 'Không tìm thấy vai trò' });
    }
    console.error('updateRolePermissions error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
}

module.exports = {
  listUsers,
  createUser,
  updateUser,
  listRoles,
  createRole,
  listPermissions,
  updateRolePermissions,
};
