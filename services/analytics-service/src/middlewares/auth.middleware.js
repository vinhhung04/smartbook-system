const jwt = require('jsonwebtoken');
const { revocationGuard } = require('@smartbook/shared/token-revocation');
const { canonicalRoles } = require('@smartbook/shared/roles');
const { checkTokenRevocation } = require('../lib/token-revocation');

async function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: 'Access token required' });
  }

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch (_error) {
    return res.status(401).json({ message: 'Invalid or expired token' });
  }
  // A logged-out / locked / re-roled account is refused here too, not only at
  // auth-service and inventory (Copilot 3.2 audit: revoked tokens still read
  // /analytics/* through the gateway).
  // Redis unreachable: reads continue, writes get 503 (shared token-revocation).
  if (revocationGuard(req, res, await checkTokenRevocation(payload))) return undefined;
  req.user = {
    ...payload,
    id: payload.id || payload.sub,
    permissions: Array.isArray(payload.permissions) ? payload.permissions : [],
    roles: Array.isArray(payload.roles) ? canonicalRoles(payload.roles) : [],
  };
  return next();
}

function authorizeAnyPermission(permissions = []) {
  return (req, res, next) => {
    const user = req.user || {};

    if (user.is_superuser === true || user.is_superuser === 'true') {
      return next();
    }

    const userPermissions = new Set(Array.isArray(user.permissions) ? user.permissions : []);
    const allowed = permissions.some((permission) => userPermissions.has(permission));

    if (!allowed) {
      return res.status(403).json({ message: 'Bạn không có quyền thực hiện thao tác này' });
    }

    return next();
  };
}

function canReadBorrowDesk(user) {
  return user?.roles?.some((role) => role === 'ADMIN' || role === 'LIBRARIAN')
    && user.permissions?.some((permission) => ['borrow.read', 'borrow.customers.read', 'borrow.loans.read'].includes(permission));
}

module.exports = {
  authenticateToken,
  authorizeAnyPermission,
  canReadBorrowDesk,
};
