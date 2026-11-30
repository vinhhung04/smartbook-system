const express = require('express');
const { attachWarehouseScope } = require('../middlewares/warehouse-scope.middleware');
const { declareDataScope } = require('../middlewares/data-scope.middleware');
const analyticsController = require('../controllers/analytics.controller');
const rebalancingController = require('../controllers/rebalancing.controller');
const { authenticateToken, authorizeAnyPermission, canReadBorrowDesk } = require('../middlewares/auth.middleware');

const router = express.Router();

const readAnalytics = authorizeAnyPermission([
  'analytics.reports.view',
  'analytics.dashboard.read',
  'analytics.forecast.view',
  'analytics.read',
  'reports.read',
]);

// Separate gate for routes that expose borrow-domain business data (some with direct
// customer PII: overdue-summary and late-return-risk return customer_name per record).
// Held by ADMIN, LIBRARIAN and MANAGER (auth-service/prisma/seed.js); every route
// behind it is limited to the caller's warehouse/branch scope. A manager still has no borrow.*
// desk access - these are the analytics, read-only.
const readBorrowAnalytics = authorizeAnyPermission(['analytics.borrow.read']);
const readBorrowReport = (req, res, next) => canReadBorrowDesk(req.user) ? next() : readBorrowAnalytics(req, res, next);

// Allows the inventory-service periodic job to call this read-only endpoint
// without a user JWT, using the same internal service key convention as
// other cross-service calls in this codebase (e.g. auth-service -> borrow-service).
// `permissionCheck` lets borrow-domain routes below require readBorrowAnalytics
// instead of the broad readAnalytics once a user JWT is presented.
function authenticateInternalOrUser(permissionCheck = readAnalytics) {
  return (req, res, next) => {
    const providedKey = String(req.headers['x-internal-service-key'] || '').trim();
    const expectedKey = String(process.env.INTERNAL_SERVICE_KEY || '').trim();
    if (providedKey && providedKey === expectedKey) {
      return next();
    }
    return authenticateToken(req, res, () => permissionCheck(req, res, next));
  };
}

router.get('/aging-inventory', declareDataScope('WAREHOUSE_SCOPED'), authenticateInternalOrUser(), attachWarehouseScope(), analyticsController.getAgingInventory);
router.get('/book-turnover', declareDataScope('SYSTEM'), authenticateInternalOrUser(), analyticsController.getBookTurnover);
// inventory-service's public catalog (popular / trending / top rated) calls this
// with the internal service key; the response holds aggregate counts only.
router.get('/catalog-signals', declareDataScope('SYSTEM'), authenticateInternalOrUser(), analyticsController.getCatalogSignals);
// The borrow-service due-soon reminder job calls this with the internal
// service key, not a user JWT - same convention as the two routes above.
router.get('/late-return-risk', declareDataScope('WAREHOUSE_SCOPED'), authenticateInternalOrUser(readBorrowAnalytics), attachWarehouseScope(), analyticsController.getLateReturnRisk);
// ai-service's nightly briefing agent (services/ai-service/nightly_briefing.py) calls
// these six with the internal service key - same convention as the routes above.
router.get('/overdue-summary', declareDataScope('WAREHOUSE_SCOPED'), authenticateInternalOrUser(readBorrowAnalytics), attachWarehouseScope(), analyticsController.getOverdueSummary);
router.get('/fine-summary', declareDataScope('WAREHOUSE_SCOPED'), authenticateInternalOrUser(readBorrowAnalytics), attachWarehouseScope(), analyticsController.getFineSummary);
// Per-warehouse rows: only the warehouses in the caller's scope (attachWarehouseScope).
router.get('/warehouse-stock-risk', declareDataScope('WAREHOUSE_SCOPED'), authenticateInternalOrUser(), attachWarehouseScope(), analyticsController.getWarehouseStockRisk);
router.get('/warehouse-stock-items', declareDataScope('WAREHOUSE_SCOPED'), authenticateInternalOrUser(), attachWarehouseScope(), analyticsController.getWarehouseStockItems);
router.get('/reorder-suggestions', declareDataScope('WAREHOUSE_SCOPED'), authenticateInternalOrUser(), attachWarehouseScope(), analyticsController.getReorderSuggestions);
// Per-warehouse rebalancing / procurement decision for the signed-in user only (no service key):
// the scope and the executable / collaborative status are the caller's own.
router.get('/rebalancing-plan', declareDataScope('WAREHOUSE_SCOPED'), authenticateToken, readAnalytics, rebalancingController.getRebalancingPlan);
router.get('/reservation-funnel', declareDataScope('WAREHOUSE_SCOPED'), authenticateInternalOrUser(readBorrowAnalytics), attachWarehouseScope(), analyticsController.getReservationFunnel);
router.get('/weeding-suggestions', declareDataScope('WAREHOUSE_SCOPED'), authenticateInternalOrUser(), attachWarehouseScope(), analyticsController.getWeedingSuggestions);
router.get('/borrow-report', declareDataScope('WAREHOUSE_SCOPED'), authenticateToken, readBorrowReport, attachWarehouseScope(), analyticsController.getBorrowReport);

router.use(authenticateToken, readAnalytics);

router.get('/warehouses', declareDataScope('WAREHOUSE_SCOPED'), attachWarehouseScope(), analyticsController.getWarehouseOptions);
router.get('/stock-flow-report', declareDataScope('WAREHOUSE_SCOPED'), attachWarehouseScope(), analyticsController.getStockFlowReport);
router.get('/dashboard/kpis', declareDataScope('WAREHOUSE_SCOPED'), attachWarehouseScope(), analyticsController.getDashboardKpis);
router.get('/borrow-trends', declareDataScope('WAREHOUSE_SCOPED'), readBorrowAnalytics, attachWarehouseScope(), analyticsController.getBorrowTrends);
router.get('/top-books', declareDataScope('WAREHOUSE_SCOPED'), attachWarehouseScope(), analyticsController.getTopBooks);
router.get('/forecast-accuracy', declareDataScope('SYSTEM'), analyticsController.getForecastAccuracy);
router.get('/reservation-no-show-risk', declareDataScope('WAREHOUSE_SCOPED'), readBorrowAnalytics, attachWarehouseScope(), analyticsController.getReservationNoShowRisk);

module.exports = router;
