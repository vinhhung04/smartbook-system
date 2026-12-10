const jwt = require('jsonwebtoken');

const INVENTORY_SERVICE_URL = process.env.INVENTORY_SERVICE_URL || 'http://inventory-service:3001';
const SERVICE_ACTOR_ID = '00000000-0000-0000-0000-000000000001';

function createServiceAuthHeader() {
  const token = jwt.sign(
    {
      id: SERVICE_ACTOR_ID,
      sub: SERVICE_ACTOR_ID,
      email: 'borrow-service@smartbook.local',
      full_name: 'Borrow Service',
      service: 'borrow-service',
      is_superuser: true,
      permissions: ['borrow.read', 'borrow.write', 'inventory.stock.read', 'inventory.stock.write'],
    },
    process.env.JWT_SECRET,
    { expiresIn: '10m', issuer: 'borrow-service', audience: 'inventory-service' }
  );

  return `Bearer ${token}`;
}

function getInventoryAuthHeader(authHeader) {
  if (!authHeader) {
    return createServiceAuthHeader();
  }

  const [, token] = String(authHeader).split(' ');
  const payload = token ? jwt.decode(token) : null;
  const permissions = Array.isArray(payload?.permissions) ? payload.permissions : [];
  const canUseUserToken = Boolean(payload?.is_superuser) || permissions.some((permission) => [
    'borrow.read',
    'borrow.write',
    'inventory.stock.read',
    'inventory.stock.write',
  ].includes(permission));

  return canUseUserToken ? authHeader : createServiceAuthHeader();
}

async function requestInventory(path, options = {}) {
  const response = await fetch(`${INVENTORY_SERVICE_URL}${path}`, {
    ...options,
    signal: options.signal || AbortSignal.timeout(10_000),
  });
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = payload?.message || 'Inventory integration request failed';
    const error = new Error(message);
    error.status = response.status;
    throw error;
  }

  return payload;
}

function correlationHeader(requestId) {
  return requestId ? { 'x-request-id': requestId } : {};
}

async function checkAvailability({ variant_id, warehouse_id, quantity, reservation_channel, authHeader, requestId }) {
  const channelParam = reservation_channel ? `&reservation_channel=${encodeURIComponent(reservation_channel)}` : '';
  return requestInventory(
    `/api/borrow-integration/availability?variant_id=${encodeURIComponent(variant_id)}&warehouse_id=${encodeURIComponent(warehouse_id)}&quantity=${encodeURIComponent(String(quantity || 1))}${channelParam}`,
    {
      method: 'GET',
      headers: {
        Authorization: getInventoryAuthHeader(authHeader),
        ...correlationHeader(requestId),
      },
    }
  );
}

async function reserveStock({ reservation_id, reservation_number, customer_id, variant_id, warehouse_id, quantity, expires_at, created_by_user_id, idempotency_key, reservation_channel, authHeader, requestId }) {
  return requestInventory('/api/borrow-integration/reservations/reserve', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: getInventoryAuthHeader(authHeader),
      ...correlationHeader(requestId),
    },
    body: JSON.stringify({
      reservation_id,
      reservation_number,
      customer_id,
      variant_id,
      warehouse_id,
      quantity,
      expires_at,
      created_by_user_id,
      idempotency_key,
      reservation_channel,
    }),
  });
}

async function releaseReservation({ reservation_id, reason, idempotency_key, authHeader, requestId }) {
  return requestInventory('/api/borrow-integration/reservations/release', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: getInventoryAuthHeader(authHeader),
      ...correlationHeader(requestId),
    },
    body: JSON.stringify({
      reservation_id,
      reason,
      idempotency_key,
    }),
  });
}

// Move a reservation's stock hold to the shelves the librarian actually took the copies from.
async function reallocateReservationStock({ reservation_id, warehouse_id, picks, idempotency_key, handled_by_user_id, authHeader, requestId }) {
  return requestInventory('/api/borrow-integration/reservations/reallocate', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: getInventoryAuthHeader(authHeader),
      ...correlationHeader(requestId),
    },
    body: JSON.stringify({
      reservation_id,
      warehouse_id,
      picks,
      idempotency_key,
      handled_by_user_id,
    }),
  });
}

async function consumeReservation({ reservation_id, loan_id, loan_number, warehouse_id, idempotency_key, handled_by_user_id, authHeader, requestId, timeoutMs }) {
  return requestInventory('/api/borrow-integration/reservations/consume', {
    method: 'POST',
    ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    headers: {
      'Content-Type': 'application/json',
      Authorization: getInventoryAuthHeader(authHeader),
      ...correlationHeader(requestId),
    },
    body: JSON.stringify({
      reservation_id,
      loan_id,
      loan_number,
      warehouse_id,
      idempotency_key,
      handled_by_user_id,
    }),
  });
}

async function returnBorrowedStock({
  loan_id,
  loan_item_id,
  variant_id,
  warehouse_id,
  quantity,
  location_id,
  inventory_unit_id,
  item_condition_on_return,
  mark_lost,
  idempotency_key,
  handled_by_user_id,
  return_to_lent_from_shelf,
  authHeader,
  requestId,
}) {
  return requestInventory('/api/borrow-integration/loans/return', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      'Content-Type': 'application/json',
      Authorization: getInventoryAuthHeader(authHeader),
      ...correlationHeader(requestId),
    },
    body: JSON.stringify({
      loan_id,
      loan_item_id,
      variant_id,
      warehouse_id,
      quantity,
      location_id,
      inventory_unit_id,
      item_condition_on_return,
      mark_lost,
      idempotency_key,
      handled_by_user_id,
      ...(return_to_lent_from_shelf ? { return_to_lent_from_shelf: true } : {}),
    }),
  });
}

async function getVariantDetails({ variantIds, authHeader, requestId }) {
  const uniqueIds = [...new Set((variantIds || []).filter(Boolean))];
  if (uniqueIds.length === 0) return [];

  const result = await requestInventory(
    `/api/borrow-integration/variants/details?ids=${uniqueIds.map(encodeURIComponent).join(',')}`,
    {
      method: 'GET',
      headers: {
        Authorization: getInventoryAuthHeader(authHeader),
        ...correlationHeader(requestId),
      },
    }
  );

  return Array.isArray(result?.data) ? result.data : [];
}

// Background callers (the availability-alert consumer) have no user token, so
// these always use the service token. Returns null when the book is not (or no
// longer) in the public catalog.
async function getVariantPublicAvailability({ variantId, requestId }) {
  try {
    const result = await requestInventory(
      `/api/borrow-integration/variants/${encodeURIComponent(variantId)}/public-availability`,
      { method: 'GET', headers: { Authorization: createServiceAuthHeader(), ...correlationHeader(requestId) } }
    );
    return result?.data || null;
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

// Live public availability of a whole book (BRANCH/LIBRARY shelf stock only).
// Null when the book is not in the public catalog; throws when inventory
// cannot answer, so callers can fail closed.
async function getBookPublicAvailability({ bookId, requestId }) {
  try {
    const result = await requestInventory(
      `/api/borrow-integration/books/${encodeURIComponent(bookId)}/public-availability`,
      { method: 'GET', headers: { Authorization: createServiceAuthHeader(), ...correlationHeader(requestId) } }
    );
    return result?.data || null;
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

/** A branch readers can pick up from (the public catalog's branch), or null. */
async function getPublicBranch({ warehouseId, requestId }) {
  try {
    return await requestInventory(`/public/catalog/branches/${encodeURIComponent(warehouseId)}`,
      { method: 'GET', headers: { ...correlationHeader(requestId) } });
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

async function getBookVariantIds({ bookId, requestId }) {
  const result = await requestInventory(
    `/api/borrow-integration/books/${encodeURIComponent(bookId)}/variant-ids`,
    { method: 'GET', headers: { Authorization: createServiceAuthHeader(), ...correlationHeader(requestId) } }
  );
  return Array.isArray(result?.data) ? result.data : [];
}

async function getReturnLocations({ locationIds, requestId }) {
  return Promise.all([...new Set(locationIds)].map(id => requestInventory(`/api/locations/${encodeURIComponent(id)}`, {
    method: 'GET', headers: { Authorization: createServiceAuthHeader(), ...correlationHeader(requestId) },
    signal: AbortSignal.timeout(10000),
  })));
}

async function getBorrowReconciliationState({ reservationId, loanId }) {
  if (!process.env.INTERNAL_SERVICE_KEY) throw new Error('Internal reconciliation key is required');
  const query = new URLSearchParams({ external_reservation_id: reservationId });
  if (loanId) query.set('external_loan_id', loanId);
  const result = await requestInventory(`/internal/borrow-reconciliation?${query}`, {
    method: 'GET', headers: { 'x-internal-service-key': process.env.INTERNAL_SERVICE_KEY },
  });
  return result.data;
}
async function getBorrowReconciliationCandidates({ after, limit = 25 } = {}) {
  if (!process.env.INTERNAL_SERVICE_KEY) throw new Error('Internal reconciliation key is required');
  const query = new URLSearchParams({ limit: String(limit) });
  if (after) query.set('after', after);
  return requestInventory(`/internal/borrow-reconciliation/candidates?${query}`, {
    method: 'GET', headers: { 'x-internal-service-key': process.env.INTERNAL_SERVICE_KEY },
  });
}

module.exports = {
  getBorrowReconciliationState,
  getBorrowReconciliationCandidates,
  getReturnLocations,
  getVariantPublicAvailability,
  getBookPublicAvailability,
  getPublicBranch,
  getBookVariantIds,
  checkAvailability,
  reserveStock,
  releaseReservation,
  reallocateReservationStock,
  consumeReservation,
  returnBorrowedStock,
  getVariantDetails,
};
