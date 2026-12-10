const { inventoryPool, borrowPool, query, queryOne } = require('../lib/db');
const { BORROW_TRENDS_SQL, borrowTrendsParams } = require('../lib/borrow-trends-query');
const { inScope, canReadWarehouseScope } = require('../middlewares/warehouse-scope.middleware');
const { canReadBorrowDesk } = require('../middlewares/auth.middleware');
const {
  createHttpError,
  parseDate,
  parseDateRange,
  parseGranularity,
  parseLimit,
  round,
} = require('../utils/date-range');
const { findSeasonalEvent } = require('../config/seasonal-events');
const { rollingBacktest } = require('../utils/forecast');
const { resolveLeadTime, DEFAULT_LEAD_TIME_DAYS } = require('../utils/lead-time');
const { calculateSuggestion, compareReorderCandidates, seasonalIndexFromCounts } = require('../utils/reorder-suggestion');
const { allocateMarginal, serviceCurve, protectionDemand } = require('../utils/budget-allocation');
const { loanSurvival, expectedReturns } = require('../utils/expected-returns');
const { classifyWeedingCandidate } = require('../utils/weeding');
const { stockStatus, summarizeWarehouses } = require('../utils/warehouse-stock');
const { mergeCatalogSignals } = require('../utils/catalog-signals');
const { LATE_RETURN_FEATURES, NO_SHOW_FEATURES, toLateReturnSample, toNoShowSample } = require('../utils/risk-features');
const { trainAndEvaluate, scoreRows } = require('../utils/risk-model');
const { getOrTrain } = require('../lib/model-cache');

const LOW_STOCK_THRESHOLD = Number(process.env.LOW_STOCK_THRESHOLD || 5);
const DAY_MS = 24 * 60 * 60 * 1000;
const YEAR_MS = 365 * DAY_MS;
const REORDER_PRIORITIES = new Set(['ALL', 'HIGH', 'MEDIUM', 'LOW']);

function number(value) {
  return Number(value || 0);
}

function asyncHandler(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function toIso(value) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function statusCount(rows, status) {
  const row = rows.find((item) => item.status === status);
  return number(row?.count);
}

function formatDateOnly(value) {
  return value.toISOString().slice(0, 10);
}

async function getTitlesByVariantIds(variantIds) {
  const uniqueIds = Array.from(new Set(variantIds.filter(Boolean)));
  if (!uniqueIds.length) return new Map();
  const rows = await query(
    inventoryPool,
    `SELECT bv.id::text AS variant_id, b.title FROM book_variants bv JOIN books b ON b.id = bv.book_id WHERE bv.id = ANY($1::uuid[])`,
    [uniqueIds],
  );
  return new Map(rows.map((row) => [row.variant_id, row.title]));
}

function parsePositiveInteger(value, defaultValue, maxValue, fieldName) {
  const parsed = Number(value || defaultValue);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > maxValue) {
    throw createHttpError(400, `${fieldName} phải là số nguyên từ 1 đến ${maxValue}`);
  }
  return parsed;
}

// budgetVnd is optional: absent means "no budget constraint", which must stay
// distinguishable from an explicit ?budgetVnd=0 (fund nothing).
function parseOptionalBudget(value) {
  if (value === undefined || value === null || value === '') return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw createHttpError(400, 'budgetVnd phải là số không âm');
  }
  return parsed;
}

function parseBoolean(value, defaultValue = false) {
  if (value === undefined || value === null || value === '') return defaultValue;
  const normalized = String(value).toLowerCase();
  if (['true', '1', 'yes', 'y'].includes(normalized)) return true;
  if (['false', '0', 'no', 'n'].includes(normalized)) return false;
  throw createHttpError(400, 'includeLowDemand phải là true hoặc false');
}

function parseReorderDateRanges(queryParams) {
  const daysParam = queryParams.days ?? 30;
  let days = parsePositiveInteger(daysParam, 30, 365, 'days');
  const leadTimeDays = parsePositiveInteger(queryParams.leadTimeDays, DEFAULT_LEAD_TIME_DAYS, 365, 'leadTimeDays');
  // Whether the caller actually asked for a lead time. Without this flag an explicit
  // ?leadTimeDays=14 is indistinguishable from the default, and per-item learned lead
  // times would silently override what the caller asked for.
  const to = queryParams.to ? new Date(String(queryParams.to)) : new Date();
  const from = queryParams.from ? new Date(String(queryParams.from)) : new Date(to.getTime() - days * DAY_MS);

  if (Number.isNaN(from.getTime())) {
    throw createHttpError(400, 'from phải là ngày hợp lệ theo định dạng ISO');
  }
  if (Number.isNaN(to.getTime())) {
    throw createHttpError(400, 'to phải là ngày hợp lệ theo định dạng ISO');
  }
  if (from > to) {
    throw createHttpError(400, 'from phải trước hoặc bằng to');
  }

  if (queryParams.from || queryParams.to) {
    days = Math.max(1, Math.ceil((to.getTime() - from.getTime()) / DAY_MS));
  }

  return {
    from,
    to,
    previousFrom: new Date(from.getTime() - days * DAY_MS),
    previousTo: from,
    days,
    leadTimeDays,
    leadTimeDaysProvided: queryParams.leadTimeDays !== undefined && String(queryParams.leadTimeDays) !== '',
  };
}

// req.warehouseScope (attachWarehouseScope) as a SQL parameter: null = every
// warehouse (superuser / internal service key), otherwise the readable ids
// (possibly none). Used as ($n::uuid[] IS NULL OR <col> = ANY($n::uuid[])).
function scopeParam(req) {
  return req.warehouseScope ? [...req.warehouseScope] : null;
}

const getWarehouseOptions = asyncHandler(async (req, res) => {
  const data = await query(
    inventoryPool,
    `SELECT id::text AS id, code, name
     FROM warehouses
     WHERE ($1::uuid[] IS NULL OR id = ANY($1::uuid[]))
     ORDER BY code, id`,
    [scopeParam(req)],
  );
  res.json({ data });
});

// Borrow-domain figures (loans, reservations, fines) need analytics.borrow.read,
// like /overdue-summary: a MANAGER does not hold it. A service-key
// call (no req.user) and a superuser see them.
function canReadBorrowAnalytics(req) {
  const user = req.user;
  if (!user || user.is_superuser === true || user.is_superuser === 'true') return true;
  return Array.isArray(user.permissions) && user.permissions.includes('analytics.borrow.read');
}

function rowsToNumberMap(rows, keyField, valueField) {
  return new Map(rows.map((row) => [row[keyField], number(row[valueField])]));
}

async function getInventoryKpis(wh = null) {
  const [titleRow, copiesRow, lowStockRow] = await Promise.all([
    // scoped: the titles held in the caller's warehouses
    queryOne(inventoryPool, `
      SELECT COUNT(*) AS total_titles FROM books b
      WHERE b.is_active = true
        AND ($1::uuid[] IS NULL OR EXISTS (
          SELECT 1 FROM book_variants bv JOIN stock_balances sb ON sb.variant_id = bv.id
          WHERE bv.book_id = b.id AND sb.warehouse_id = ANY($1::uuid[])))`, [wh]),
    queryOne(inventoryPool, `SELECT COALESCE(SUM(on_hand_qty), 0) AS total_copies FROM stock_balances sb WHERE ($1::uuid[] IS NULL OR sb.warehouse_id = ANY($1::uuid[]))`, [wh]),
    queryOne(
      inventoryPool,
      `
      SELECT COUNT(*) AS low_stock_variants
      FROM (
        SELECT
          sb.variant_id,
          SUM(sb.available_qty) AS available_qty,
          MAX(COALESCE(NULLIF(sb.reorder_point, 0), $1)) AS threshold
        FROM stock_balances sb
        JOIN book_variants bv ON bv.id = sb.variant_id
        WHERE bv.is_active = true AND ($2::uuid[] IS NULL OR sb.warehouse_id = ANY($2::uuid[]))
        GROUP BY sb.variant_id
        HAVING SUM(sb.available_qty) <= MAX(COALESCE(NULLIF(sb.reorder_point, 0), $1))
      ) low_stock
      `,
      [LOW_STOCK_THRESHOLD, wh],
    ),
  ]);

  return {
    total_titles: number(titleRow.total_titles),
    total_copies: number(copiesRow.total_copies),
    low_stock_variants: number(lowStockRow.low_stock_variants),
  };
}

async function getBorrowKpis(wh = null) {
  const [loanRow, overdueRow, reservationRows, pickupRow, fineRow, conversionRow] = await Promise.all([
    queryOne(
      borrowPool,
      `
      SELECT COUNT(*) AS active_loans
      FROM loan_transactions
      WHERE status IN ('BORROWED', 'OVERDUE') AND ($1::uuid[] IS NULL OR warehouse_id = ANY($1::uuid[]))
      `,
      [wh],
    ),
    queryOne(
      borrowPool,
      `
      -- same rule as /overdue-summary (an unreturned item past due), so the two figures agree;
      -- lt.status = 'OVERDUE' alone is not trusted: it can outlive a renewed or shifted due date
      SELECT COUNT(DISTINCT lt.id) AS overdue_loans
      FROM loan_transactions lt
      JOIN loan_items li ON li.loan_id = lt.id
      WHERE li.status IN ('BORROWED', 'OVERDUE')
        AND li.due_date < NOW()
        AND li.return_date IS NULL
        AND ($1::uuid[] IS NULL OR lt.warehouse_id = ANY($1::uuid[]))
      `,
      [wh],
    ),
    query(
      borrowPool,
      `
      SELECT status, COUNT(*) AS count
      FROM loan_reservations
      WHERE status IN ('PENDING', 'CONFIRMED', 'READY_FOR_PICKUP') AND ($1::uuid[] IS NULL OR warehouse_id = ANY($1::uuid[]))
      GROUP BY status
      `,
      [wh],
    ),
    queryOne(
      borrowPool,
      `
      SELECT COUNT(*) AS pickup_codes_expiring_soon
      FROM loan_reservations
      WHERE status = 'READY_FOR_PICKUP'
        AND pickup_code IS NOT NULL
        AND pickup_code_used_at IS NULL
        AND pickup_code_expires_at > NOW()
        AND pickup_code_expires_at <= NOW() + INTERVAL '24 hours'
        AND ($1::uuid[] IS NULL OR warehouse_id = ANY($1::uuid[]))
      `,
      [wh],
    ),
    queryOne(
      borrowPool,
      `
      WITH payments AS (
        SELECT fine_id, COALESCE(SUM(amount), 0) AS paid_amount
        FROM fine_payments
        GROUP BY fine_id
      )
      SELECT COALESCE(SUM(GREATEST(f.amount - COALESCE(f.waived_amount, 0) - COALESCE(p.paid_amount, 0), 0)), 0) AS unpaid_fine_amount
      FROM fines f
      LEFT JOIN payments p ON p.fine_id = f.id
      -- scoped: fines of loans lent by the caller's warehouses
      WHERE $1::uuid[] IS NULL OR EXISTS (
        SELECT 1 FROM loan_items li JOIN loan_transactions lt ON lt.id = li.loan_id
        WHERE li.id = f.loan_item_id AND lt.warehouse_id = ANY($1::uuid[]))
      `,
      [wh],
    ),
    queryOne(
      borrowPool,
      `
      SELECT
        COUNT(*) AS total_reservations,
        COUNT(*) FILTER (WHERE status = 'CONVERTED_TO_LOAN') AS converted_reservations
      FROM loan_reservations
      WHERE status IN ('PENDING', 'CONFIRMED', 'READY_FOR_PICKUP', 'CONVERTED_TO_LOAN', 'CANCELLED', 'EXPIRED')
        AND ($1::uuid[] IS NULL OR warehouse_id = ANY($1::uuid[]))
      `,
      [wh],
    ),
  ]);

  const totalReservations = number(conversionRow.total_reservations);
  const convertedReservations = number(conversionRow.converted_reservations);

  return {
    active_loans: number(loanRow.active_loans),
    overdue_loans: number(overdueRow.overdue_loans),
    pending_reservations: statusCount(reservationRows, 'PENDING'),
    confirmed_reservations: statusCount(reservationRows, 'CONFIRMED'),
    ready_for_pickup_reservations: statusCount(reservationRows, 'READY_FOR_PICKUP'),
    pickup_codes_expiring_soon: number(pickupRow.pickup_codes_expiring_soon),
    unpaid_fine_amount: number(fineRow.unpaid_fine_amount),
    reservation_conversion_rate: totalReservations ? round((convertedReservations / totalReservations) * 100, 1) : 0,
  };
}

const getDashboardKpis = asyncHandler(async (req, res) => {
  const wh = scopeParam(req);
  const borrowAllowed = canReadBorrowAnalytics(req);
  // without the permission the borrow fields are left out (not 0): the figure is not theirs to see
  const [inventory, borrow] = await Promise.all([getInventoryKpis(wh), borrowAllowed ? getBorrowKpis(wh) : {}]);
  res.json({ data: { ...inventory, ...borrow }, ...(borrowAllowed ? {} : { meta: { borrow_figures: 'NOT_PERMITTED' } }) });
});

const getBorrowTrends = asyncHandler(async (req, res) => {
  const { from, to } = parseDateRange(req.query);
  const granularity = parseGranularity(req.query.granularity);

  const rows = await query(borrowPool, BORROW_TRENDS_SQL, borrowTrendsParams({ from, to, granularity, warehouseIds: scopeParam(req) }));

  res.json({
    data: rows.map((row) => ({
      date: row.label,
      loans: number(row.loans),
      returns: number(row.returns),
      reservations: number(row.reservations),
    })),
  });
});

// Half-open intervals keep midnight records in exactly one period. The same
// warehouse and business-date filters are used by the circulation lists.
const getBorrowReport = asyncHandler(async (req, res) => {
  const from = parseDate(req.query.from, 'from');
  const to = parseDate(req.query.to, 'to') || new Date();
  const previousFrom = parseDate(req.query.previousFrom, 'previousFrom');
  if ((from && from >= to) || (previousFrom && (!from || previousFrom >= from))) {
    throw createHttpError(400, 'Khoảng thời gian báo cáo không hợp lệ');
  }
  const scope = scopeParam(req);
  const allDeskWarehouses = !req.query.warehouseId && Boolean(canReadBorrowDesk(req.user));
  const params = [from, to, previousFrom, scope];
  const [loans, fines, top] = await Promise.all([
    query(borrowPool, `
      SELECT lt.borrow_date >= COALESCE($1::timestamptz, '-infinity') AS current,
             to_char(lt.borrow_date AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day,
             COUNT(*) AS total,
             COUNT(*) FILTER (WHERE lt.status IN ('RETURNED', 'RETURNED_LATE')) AS returned,
             COUNT(*) FILTER (WHERE lt.status = 'OVERDUE') AS overdue
      FROM loan_transactions lt
      WHERE ($4::uuid[] IS NULL OR lt.warehouse_id = ANY($4::uuid[]))
        AND lt.borrow_date >= COALESCE($3::timestamptz, $1::timestamptz, '-infinity')
        AND lt.borrow_date < $2::timestamptz
      GROUP BY 1, 2
      ORDER BY 2
    `, params),
    query(borrowPool, `
      WITH scoped_fines AS (
        SELECT f.id, f.status, f.amount, f.waived_amount,
               f.issued_at >= COALESCE($1::timestamptz, '-infinity') AS current
        FROM fines f
        LEFT JOIN loan_items li ON li.id = f.loan_item_id
        LEFT JOIN loan_transactions lt ON lt.id = li.loan_id
        WHERE ($4::uuid[] IS NULL OR lt.warehouse_id = ANY($4::uuid[])
               OR ($5::boolean AND f.loan_item_id IS NULL))
          AND f.issued_at >= COALESCE($3::timestamptz, $1::timestamptz, '-infinity')
          AND f.issued_at < $2::timestamptz
      ), balances AS (
        SELECT f.id, f.status, f.amount, f.current,
               GREATEST(f.amount - COALESCE(f.waived_amount, 0) - COALESCE(SUM(p.amount), 0), 0) AS outstanding
        FROM scoped_fines f LEFT JOIN fine_payments p ON p.fine_id = f.id
        GROUP BY f.id, f.status, f.amount, f.waived_amount, f.current
      )
      SELECT current, status, COUNT(*) AS count, SUM(amount) AS amount,
             SUM(outstanding) AS outstanding, SUM(amount - outstanding) AS settled
      FROM balances
      GROUP BY current, status
    `, [...params, allDeskWarehouses]),
    query(borrowPool, `
      SELECT li.variant_id::text AS variant_id, COUNT(*) AS borrow_count
      FROM loan_items li JOIN loan_transactions lt ON lt.id = li.loan_id
      WHERE lt.borrow_date >= COALESCE($1::timestamptz, '-infinity')
        AND lt.borrow_date < $2::timestamptz
        AND ($3::uuid[] IS NULL OR lt.warehouse_id = ANY($3::uuid[]))
      GROUP BY li.variant_id
      ORDER BY COUNT(*) DESC, li.variant_id
      LIMIT 24
    `, [from, to, scope]),
  ]);
  const titles = await getTitlesByVariantIds(top.map((row) => row.variant_id));
  const summarize = (isCurrent) => {
    const totals = { total: 0, returned: 0, overdue: 0, fineAmount: 0, settledAmount: 0, outstanding: 0 };
    for (const row of loans.filter((row) => row.current === isCurrent)) {
      totals.total += number(row.total);
      totals.returned += number(row.returned);
      totals.overdue += number(row.overdue);
    }
    for (const row of fines.filter((row) => row.current === isCurrent)) {
      totals.fineAmount += number(row.amount);
      totals.settledAmount += number(row.settled);
      totals.outstanding += number(row.outstanding);
    }
    return totals;
  };
  res.json({ data: {
    current: summarize(true),
    previous: previousFrom ? summarize(false) : null,
    trend: loans.filter((row) => row.current).map((row) => ({ day: row.day, count: number(row.total) })),
    fines: fines.filter((row) => row.current).map((row) => ({ status: row.status, count: number(row.count), amount: number(row.amount) })),
    top: top.filter((row) => titles.has(row.variant_id)).slice(0, 8)
      .map((row) => ({ key: row.variant_id, title: titles.get(row.variant_id), count: number(row.borrow_count) })),
  } });
});

const getStockFlowReport = asyncHandler(async (req, res) => {
  const from = parseDate(req.query.from, 'from');
  const to = parseDate(req.query.to, 'to') || new Date();
  if (from && from >= to) throw createHttpError(400, 'Khoảng thời gian báo cáo không hợp lệ');
  const rows = await query(inventoryPool, `
    SELECT to_char(created_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day,
           COUNT(*) AS count,
           SUM(quantity) FILTER (WHERE movement_type = 'RETURN'
             OR (movement_type = 'INBOUND' AND from_location_id IS NULL)) AS inbound,
           SUM(quantity) FILTER (WHERE movement_type IN ('OUTBOUND', 'BORROW')) AS outbound
    FROM stock_movements
    WHERE created_at >= COALESCE($1::timestamptz, '-infinity') AND created_at < $2::timestamptz
      AND ($3::uuid[] IS NULL OR warehouse_id = ANY($3::uuid[]))
    GROUP BY 1 ORDER BY 1
  `, [from, to, scopeParam(req)]);
  res.json({ data: rows.map((row) => ({
    day: row.day, count: number(row.count), inbound: number(row.inbound), outbound: number(row.outbound),
  })) });
});

const getTopBooks = asyncHandler(async (req, res) => {
  const { from, to } = parseDateRange(req.query);
  const limit = parseLimit(req.query.limit, 10, 50);

  const borrowRows = await query(
    borrowPool,
    `
    SELECT li.variant_id::text AS variant_id, COUNT(*) AS borrow_count
    FROM loan_items li
    JOIN loan_transactions lt ON lt.id = li.loan_id
    WHERE lt.borrow_date >= $1::timestamptz AND lt.borrow_date <= $2::timestamptz
      AND ($4::uuid[] IS NULL OR lt.warehouse_id = ANY($4::uuid[]))
    GROUP BY li.variant_id
    ORDER BY COUNT(*) DESC
    LIMIT $3
    `,
    // Loans can outlive a title removed from the catalog; over-fetch so the
    // ranking still has `limit` books that exist once those are dropped.
    [from, to, limit * 3, scopeParam(req)],
  );

  if (!borrowRows.length) {
    return res.json({ data: [] });
  }

  const variantIds = borrowRows.map((row) => row.variant_id);
  const bookRows = await query(
    inventoryPool,
    `
    SELECT
      bv.id::text AS variant_id,
      b.id::text AS book_id,
      b.title
    FROM book_variants bv
    JOIN books b ON b.id = bv.book_id
    WHERE bv.id = ANY($1::uuid[])
    `,
    [variantIds],
  );

  const bookByVariant = new Map(bookRows.map((row) => [row.variant_id, row]));

  return res.json({
    data: borrowRows
      .filter((row) => bookByVariant.has(row.variant_id))
      .slice(0, limit)
      .map((row) => {
        const book = bookByVariant.get(row.variant_id);
        return {
          variant_id: row.variant_id,
          book_id: book.book_id,
          title: book.title,
          borrow_count: number(row.borrow_count),
        };
      }),
  });
});

const getOverdueSummary = asyncHandler(async (req, res) => {
  const wh = scopeParam(req);
  const rows = await query(
    borrowPool,
    `
    SELECT
      lt.id::text AS loan_id,
      lt.loan_number,
      lt.customer_id::text AS customer_id,
      c.full_name AS customer_name,
      MIN(li.due_date) AS due_date,
      MAX(GREATEST(DATE_PART('day', NOW() - li.due_date), 0)) AS overdue_days
    FROM loan_items li
    JOIN loan_transactions lt ON lt.id = li.loan_id
    LEFT JOIN customers c ON c.id = lt.customer_id
    WHERE li.status IN ('BORROWED', 'OVERDUE')
      AND li.return_date IS NULL
      AND li.due_date < NOW()
      AND ($1::uuid[] IS NULL OR lt.warehouse_id = ANY($1::uuid[]))
    GROUP BY lt.id, lt.loan_number, lt.customer_id, c.full_name
    ORDER BY overdue_days DESC, due_date ASC
    LIMIT 50
    `,
    [wh],
  );

  const totalItemsRow = await queryOne(
    borrowPool,
    `
    SELECT
      COUNT(*) AS total_overdue_items,
      COUNT(DISTINCT lt.id) AS total_overdue_loans,
      COALESCE(AVG(GREATEST(DATE_PART('day', NOW() - li.due_date), 0)), 0) AS average_overdue_days,
      COALESCE(MAX(GREATEST(DATE_PART('day', NOW() - li.due_date), 0)), 0) AS oldest_overdue_days
    FROM loan_items li
    JOIN loan_transactions lt ON lt.id = li.loan_id
    WHERE li.status IN ('BORROWED', 'OVERDUE')
      AND li.return_date IS NULL
      AND li.due_date < NOW()
      AND ($1::uuid[] IS NULL OR lt.warehouse_id = ANY($1::uuid[]))
    `,
    [wh],
  );

  res.json({
    data: {
      total_overdue_items: number(totalItemsRow.total_overdue_items),
      total_overdue_loans: number(totalItemsRow.total_overdue_loans),
      average_overdue_days: round(totalItemsRow.average_overdue_days, 1),
      oldest_overdue_days: number(totalItemsRow.oldest_overdue_days),
      items: rows.map((row) => ({
        loan_id: row.loan_id,
        loan_number: row.loan_number,
        customer_id: row.customer_id,
        customer_name: row.customer_name || 'Unknown customer',
        due_date: toIso(row.due_date),
        overdue_days: number(row.overdue_days),
      })),
    },
  });
});

const getFineSummary = asyncHandler(async (req, res) => {
  // scoped: fines of loans lent by the caller's warehouses
  const wh = scopeParam(req);
  const [summaryRow, typeRows] = await Promise.all([
    queryOne(
      borrowPool,
      `
      WITH payments AS (
        SELECT fine_id, COALESCE(SUM(amount), 0) AS paid_amount
        FROM fine_payments
        GROUP BY fine_id
      ),
      fine_totals AS (
        SELECT
          f.id,
          f.status,
          f.amount,
          COALESCE(f.waived_amount, 0) AS waived_amount,
          COALESCE(p.paid_amount, 0) AS paid_amount,
          GREATEST(f.amount - COALESCE(f.waived_amount, 0) - COALESCE(p.paid_amount, 0), 0) AS remaining_amount
        FROM fines f
        LEFT JOIN payments p ON p.fine_id = f.id
        WHERE ($1::uuid[] IS NULL OR EXISTS (
          SELECT 1 FROM loan_items li JOIN loan_transactions lt ON lt.id = li.loan_id
          WHERE li.id = f.loan_item_id AND lt.warehouse_id = ANY($1::uuid[])))
      )
      SELECT
        COALESCE(SUM(remaining_amount), 0) AS total_unpaid,
        COALESCE(SUM(paid_amount), 0) AS total_paid,
        COALESCE(SUM(waived_amount), 0) AS total_waived,
        COUNT(*) FILTER (WHERE remaining_amount > 0) AS unpaid_count,
        COUNT(*) FILTER (WHERE remaining_amount = 0 OR status = 'PAID') AS paid_count
      FROM fine_totals
      `,
      [wh],
    ),
    query(
      borrowPool,
      `
      SELECT f.fine_type, COALESCE(SUM(f.amount), 0) AS amount, COUNT(*) AS count
      FROM fines f
      WHERE ($1::uuid[] IS NULL OR EXISTS (
          SELECT 1 FROM loan_items li JOIN loan_transactions lt ON lt.id = li.loan_id
          WHERE li.id = f.loan_item_id AND lt.warehouse_id = ANY($1::uuid[])))
      GROUP BY f.fine_type
      ORDER BY amount DESC
      `,
      [wh],
    ),
  ]);

  res.json({
    data: {
      total_unpaid: number(summaryRow.total_unpaid),
      total_paid: number(summaryRow.total_paid),
      total_waived: number(summaryRow.total_waived),
      unpaid_count: number(summaryRow.unpaid_count),
      paid_count: number(summaryRow.paid_count),
      by_type: typeRows.map((row) => ({
        fine_type: row.fine_type,
        amount: number(row.amount),
        count: number(row.count),
      })),
    },
  });
});

function buildWarehouseRiskReasoning(row) {
  if (row.out_of_stock_variants > 0) {
    return `Có ${row.out_of_stock_variants} đầu sách đã hết hàng (available_qty ≤ 0) và ${row.low_stock_variants} đầu sách dưới ngưỡng tồn kho tối thiểu tại kho này; tồn khả dụng còn ${row.total_available_qty} bản trong khi đang giữ ${row.total_reserved_qty} bản cho đặt trước và ${row.total_borrowed_qty} bản đang cho mượn.`;
  }
  if (row.low_stock_variants > 0) {
    return `Có ${row.low_stock_variants} đầu sách dưới ngưỡng tồn kho tối thiểu (reorder point); chưa có đầu sách nào hết hàng hoàn toàn.`;
  }
  return 'Không có đầu sách nào dưới ngưỡng tồn kho tối thiểu tại kho này.';
}

// One row per (warehouse, variant) with quantities summed over locations -
// the unit warehouse-stock.js classifies. Active warehouses with no stock
// still appear (variant_id null) so they show up with zero counts.
// A title borrowed at a warehouse recently but with no stock row there at all
// is out of stock at that warehouse, not absent from it: without these rows a
// title with demand and 0 copies never showed as "hết hàng" (2026-11-20).
const DEMAND_ONLY_LOOKBACK_DAYS = 30;

async function addDemandOnlyRows(rows, warehouseId) {
  const pairs = await query(
    borrowPool,
    `
    SELECT DISTINCT lt.warehouse_id::text AS warehouse_id, li.variant_id::text AS variant_id
    FROM loan_items li
    JOIN loan_transactions lt ON lt.id = li.loan_id
    WHERE lt.borrow_date >= now() - ($2::int * interval '1 day')
      AND ($1::uuid IS NULL OR lt.warehouse_id = $1::uuid)
    `,
    [warehouseId, DEMAND_ONLY_LOOKBACK_DAYS],
  );
  if (!pairs.length) return rows;
  const have = new Set(rows.filter((r) => r.variant_id).map((r) => `${r.warehouse_id}:${r.variant_id}`));
  const warehouseInfo = new Map(rows.map((r) => [r.warehouse_id, r]));
  const extra = [];
  for (const { warehouse_id: wid, variant_id: vid } of pairs) {
    const info = warehouseInfo.get(wid);
    if (!info || !vid || have.has(`${wid}:${vid}`)) continue; // inactive / unknown warehouse: skip
    extra.push({
      warehouse_id: wid, warehouse_name: info.warehouse_name, warehouse_code: info.warehouse_code, variant_id: vid,
      available_qty: 0, on_hand_qty: 0, reserved_qty: 0, borrowed_qty: 0, reorder_point: 0, demand_only: true,
    });
  }
  if (!extra.length) return rows;
  // only titles still active in the catalog
  const active = new Set((await query(
    inventoryPool,
    'SELECT bv.id::text AS id FROM book_variants bv JOIN books b ON b.id = bv.book_id WHERE bv.id = ANY($1::uuid[]) AND bv.is_active AND b.is_active',
    [[...new Set(extra.map((r) => r.variant_id))]],
  )).map((r) => r.id));
  return [...rows, ...extra.filter((r) => active.has(r.variant_id))];
}

async function getWarehouseVariantStock(warehouseId = null) {
  return addDemandOnlyRows(await getWarehouseVariantStockRows(warehouseId), warehouseId);
}

async function getWarehouseVariantStockRows(warehouseId = null) {
  return query(
    inventoryPool,
    `
    SELECT
      w.id::text AS warehouse_id,
      w.name AS warehouse_name,
      w.code AS warehouse_code,
      sb.variant_id::text AS variant_id,
      COALESCE(SUM(sb.available_qty), 0) AS available_qty,
      COALESCE(SUM(sb.on_hand_qty), 0) AS on_hand_qty,
      COALESCE(SUM(sb.reserved_qty), 0) AS reserved_qty,
      COALESCE(SUM(sb.borrowed_qty), 0) AS borrowed_qty,
      COALESCE(MAX(sb.reorder_point), 0) AS reorder_point
    FROM warehouses w
    LEFT JOIN stock_balances sb ON sb.warehouse_id = w.id
    WHERE w.is_active = true
      AND ($1::uuid IS NULL OR w.id = $1::uuid)
    GROUP BY w.id, w.name, w.code, sb.variant_id
    `,
    [warehouseId],
  );
}

const getWarehouseStockRisk = asyncHandler(async (req, res) => {
  const rows = (await getWarehouseVariantStock()).filter((row) => inScope(req.warehouseScope, row.warehouse_id));
  res.json({
    data: summarizeWarehouses(rows, LOW_STOCK_THRESHOLD)
      .map((row) => ({ ...row, reasoning: buildWarehouseRiskReasoning(row) })),
  });
});

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STOCK_ITEM_STATUSES = new Set(['ATTENTION', 'OUT_OF_STOCK', 'LOW_STOCK', 'ALL']);

// The variant rows behind one warehouse's /warehouse-stock-risk counts, same
// definition (warehouse-stock.js), so "7 đầu sách hết hàng" and the list of
// those 7 can never disagree. status=ATTENTION (default) = OUT_OF_STOCK + LOW_STOCK.
const getWarehouseStockItems = asyncHandler(async (req, res) => {
  const warehouseId = String(req.query.warehouseId || '').trim();
  if (!UUID_RE.test(warehouseId)) {
    throw createHttpError(400, 'warehouseId phải là UUID');
  }
  if (!inScope(req.warehouseScope, warehouseId)) {
    throw createHttpError(403, 'Bạn không có quyền xem kho này');
  }
  const status = String(req.query.status || 'ATTENTION').toUpperCase();
  if (!STOCK_ITEM_STATUSES.has(status)) {
    throw createHttpError(400, 'status phải là một trong ATTENTION, OUT_OF_STOCK, LOW_STOCK, ALL');
  }
  const limit = parseLimit(req.query.limit, 50, 200);
  const rows = (await getWarehouseVariantStock(warehouseId)).filter((row) => row.variant_id);
  const warehouse = rows[0] || (await queryOne(
    inventoryPool,
    'SELECT id::text AS warehouse_id, name AS warehouse_name, code AS warehouse_code FROM warehouses WHERE id = $1::uuid AND is_active = true',
    [warehouseId],
  ));
  if (!warehouse) {
    throw createHttpError(404, 'Không tìm thấy kho');
  }
  const classified = rows.map((row) => ({ ...row, status: stockStatus(row, LOW_STOCK_THRESHOLD) }));
  const selected = classified
    .filter((row) => status === 'ALL'
      || (status === 'ATTENTION' ? row.status !== 'OK' : row.status === status))
    .sort((a, b) => (a.status === 'OUT_OF_STOCK' ? 0 : 1) - (b.status === 'OUT_OF_STOCK' ? 0 : 1)
      || number(a.available_qty) - number(b.available_qty));
  const titles = await getTitlesByVariantIds(selected.slice(0, limit).map((row) => row.variant_id));
  res.json({
    data: {
      warehouse_id: warehouse.warehouse_id,
      warehouse_name: warehouse.warehouse_name,
      warehouse_code: warehouse.warehouse_code,
      low_stock_threshold: LOW_STOCK_THRESHOLD,
      counts: {
        out_of_stock: classified.filter((row) => row.status === 'OUT_OF_STOCK').length,
        low_stock_including_out: classified.filter((row) => row.status !== 'OK').length,
        variants: classified.length,
      },
      items: selected.slice(0, limit).map((row) => ({
        variant_id: row.variant_id,
        title: titles.get(row.variant_id) || null,
        status: row.status,
        available_qty: number(row.available_qty),
        on_hand_qty: number(row.on_hand_qty),
        reserved_qty: number(row.reserved_qty),
        borrowed_qty: number(row.borrowed_qty),
        reorder_point: number(row.reorder_point),
      })),
      truncated: selected.length > limit,
    },
  });
});

async function getBorrowDemandByVariant(from, to, wh = null) {
  const rows = await query(
    borrowPool,
    `
    SELECT li.variant_id::text AS variant_id, COUNT(*) AS borrow_count
    FROM loan_items li
    JOIN loan_transactions lt ON lt.id = li.loan_id
    WHERE lt.borrow_date >= $1::timestamptz AND lt.borrow_date <= $2::timestamptz
      AND ($3::uuid[] IS NULL OR lt.warehouse_id = ANY($3::uuid[]))
    GROUP BY li.variant_id
    `,
    [from, to, wh],
  );
  return rowsToNumberMap(rows, 'variant_id', 'borrow_count');
}

async function getYearlyBorrowCountByVariant(to, wh = null) {
  const from = new Date(to.getTime() - YEAR_MS);
  return getBorrowDemandByVariant(from, to, wh);
}

// Daily borrow-count series per variant (oldest -> newest, zero-filled) over
// the COMPLETE days [date_trunc(from), date_trunc(to)) - i.e. with the default
// 30-day window, the 30 full days ending yesterday. Only variants with at least
// one borrow in those days are included; variants with no activity simply have
// no entry, and callers treat that as an empty series (forecast helpers already
// return 0 for []).
//
// Complete days only: the series used to run up to date_trunc(to) inclusive,
// so its last bucket was "today so far" (and its first bucket a partial day).
// EWMA (alpha 0.35) weights that last bucket most, so the same history gave a
// lower forecast - and a smaller reorder quantity - when the endpoint was
// called in the morning than in the evening (see
// docs/ANALYSIS/REORDER_DECISION_EVALUATION.md). The reorder backtest
// (eval/point-in-time.js dailySeries) mirrors exactly this window.
async function getDailyBorrowSeriesByVariant(from, to, wh = null) {
  const rows = await query(
    borrowPool,
    `
    WITH buckets AS (
      SELECT generate_series(
        date_trunc('day', $1::timestamptz),
        date_trunc('day', $2::timestamptz) - '1 day'::interval,
        '1 day'::interval
      ) AS bucket
    ),
    variant_days AS (
      SELECT li.variant_id::text AS variant_id, date_trunc('day', lt.borrow_date) AS bucket, COUNT(*) AS count
      FROM loan_items li
      JOIN loan_transactions lt ON lt.id = li.loan_id
      WHERE lt.borrow_date >= date_trunc('day', $1::timestamptz)
        AND lt.borrow_date < date_trunc('day', $2::timestamptz)
        AND ($3::uuid[] IS NULL OR lt.warehouse_id = ANY($3::uuid[]))
      GROUP BY 1, 2
    ),
    active_variants AS (
      SELECT DISTINCT variant_id FROM variant_days
    )
    SELECT
      active_variants.variant_id,
      buckets.bucket,
      COALESCE(variant_days.count, 0) AS count
    FROM active_variants
    CROSS JOIN buckets
    LEFT JOIN variant_days
      ON variant_days.variant_id = active_variants.variant_id
      AND variant_days.bucket = buckets.bucket
    ORDER BY active_variants.variant_id, buckets.bucket ASC
    `,
    [from, to, wh],
  );

  const series = new Map();
  for (const row of rows) {
    const list = series.get(row.variant_id) || [];
    list.push(number(row.count));
    series.set(row.variant_id, list);
  }
  return series;
}

// Seasonal index per variant = (borrow count in the same calendar window last
// year) / (expected count for a window this size, based on the trailing-year
// average). Clamped to avoid wild swings on thin history, and left at neutral
// (no entry) for variants without enough trailing-year samples.
async function getSeasonalIndexByVariant(ranges, wh = null) {
  const lastYearFrom = new Date(ranges.from.getTime() - YEAR_MS);
  const lastYearTo = new Date(ranges.to.getTime() - YEAR_MS);

  const [samePeriodLastYearByVariant, yearlyTotalByVariant] = await Promise.all([
    getBorrowDemandByVariant(lastYearFrom, lastYearTo, wh),
    getYearlyBorrowCountByVariant(ranges.to, wh),
  ]);

  const index = new Map();
  for (const [variantId, yearlyTotal] of yearlyTotalByVariant.entries()) {
    const value = seasonalIndexFromCounts({
      samePeriodLastYear: samePeriodLastYearByVariant.get(variantId) || 0,
      yearlyTotal,
      days: ranges.days,
    });
    if (value !== null) index.set(variantId, value);
  }
  return index;
}

async function getReservationDemandByVariant(from, to, wh = null) {
  const rows = await query(
    borrowPool,
    `
    SELECT variant_id::text AS variant_id, COUNT(*) AS reservation_count
    FROM loan_reservations
    WHERE reserved_at >= $1::timestamptz
      AND reserved_at <= $2::timestamptz
      AND status IN ('PENDING', 'CONFIRMED', 'READY_FOR_PICKUP')
      AND ($3::uuid[] IS NULL OR warehouse_id = ANY($3::uuid[]))
    GROUP BY variant_id
    `,
    [from, to, wh],
  );
  return rowsToNumberMap(rows, 'variant_id', 'reservation_count');
}

async function getWishlistDemandByBook() {
  try {
    const rows = await query(
      borrowPool,
      `
      SELECT book_id::text AS book_id, COUNT(*) AS wishlist_count
      FROM book_wishlists
      GROUP BY book_id
      `,
    );
    return rowsToNumberMap(rows, 'book_id', 'wishlist_count');
  } catch (_error) {
    return new Map();
  }
}

async function getAvailabilityAlertDemandByBook() {
  try {
    const rows = await query(
      borrowPool,
      `
      SELECT book_id::text AS book_id, COUNT(*) AS availability_alert_count
      FROM availability_alerts
      WHERE status = 'ACTIVE'
      GROUP BY book_id
      `,
    );
    return rowsToNumberMap(rows, 'book_id', 'availability_alert_count');
  } catch (_error) {
    return new Map();
  }
}

// Real supplier lead times, measured from each purchase order's order_date to the
// received_at of the goods receipt that fulfilled it. Grouping by goods receipt id
// de-duplicates receipts that list the same variant on more than one line.
async function getLeadTimeHistory() {
  const [deliveryRows, supplierVariantRows] = await Promise.all([
    query(
      inventoryPool,
      `
      SELECT
        gri.variant_id::text AS variant_id,
        po.supplier_id::text AS supplier_id,
        EXTRACT(EPOCH FROM (gr.received_at - po.order_date::timestamptz)) / 86400 AS lead_time_days
      FROM goods_receipts gr
      JOIN purchase_orders po ON po.id = gr.purchase_order_id
      JOIN goods_receipt_items gri ON gri.goods_receipt_id = gr.id
      WHERE gr.received_at IS NOT NULL
        AND gr.cancelled_at IS NULL
        AND gr.received_at >= po.order_date::timestamptz
      GROUP BY gr.id, gri.variant_id, po.supplier_id, gr.received_at, po.order_date
      `,
    ),
    query(
      inventoryPool,
      `
      SELECT
        variant_id::text AS variant_id,
        supplier_id::text AS supplier_id,
        lead_time_days,
        is_preferred
      FROM supplier_variants
      ORDER BY is_preferred DESC
      `,
    ),
  ]);

  const observationsByVariant = new Map();
  const observationsBySupplier = new Map();
  for (const row of deliveryRows) {
    const days = number(row.lead_time_days);
    if (!Number.isFinite(days)) continue;
    if (!observationsByVariant.has(row.variant_id)) observationsByVariant.set(row.variant_id, []);
    observationsByVariant.get(row.variant_id).push(days);
    if (row.supplier_id) {
      if (!observationsBySupplier.has(row.supplier_id)) observationsBySupplier.set(row.supplier_id, []);
      observationsBySupplier.get(row.supplier_id).push(days);
    }
  }

  // Rows arrive preferred-first, so the first supplier seen for a variant is the
  // preferred one when there is one.
  const supplierByVariant = new Map();
  const declaredByVariant = new Map();
  for (const row of supplierVariantRows) {
    if (supplierByVariant.has(row.variant_id)) continue;
    supplierByVariant.set(row.variant_id, row.supplier_id);
    if (row.lead_time_days !== null && row.lead_time_days !== undefined) {
      declaredByVariant.set(row.variant_id, number(row.lead_time_days));
    }
  }

  return { observationsByVariant, observationsBySupplier, supplierByVariant, declaredByVariant };
}

async function getInventorySnapshot(wh = null) {
  return query(
    inventoryPool,
    `
    SELECT
      bv.id::text AS variant_id,
      b.id::text AS book_id,
      b.title,
      COALESCE(author_row.full_name, '') AS author,
      COALESCE(category_row.name, '') AS category,
      COALESCE(bv.isbn13, bv.isbn10, bv.internal_barcode, bv.sku, '') AS isbn,
      COALESCE(SUM(sb.available_qty), 0) AS available_qty,
      COALESCE(SUM(sb.on_hand_qty), 0) AS on_hand_qty,
      COALESCE(SUM(sb.reserved_qty), 0) AS reserved_qty,
      COALESCE(SUM(sb.borrowed_qty), 0) AS borrowed_qty,
      COALESCE(MAX(sb.reorder_point), 0) AS reorder_point,
      bv.unit_cost,
      b.purchasing_stopped_at IS NOT NULL AS purchasing_stopped
    FROM book_variants bv
    JOIN books b ON b.id = bv.book_id
    LEFT JOIN LATERAL (
      SELECT a.full_name
      FROM book_authors ba
      JOIN authors a ON a.id = ba.author_id
      WHERE ba.book_id = b.id
      ORDER BY ba.author_order ASC
      LIMIT 1
    ) author_row ON true
    LEFT JOIN LATERAL (
      SELECT c.name
      FROM book_categories bc
      JOIN categories c ON c.id = bc.category_id
      WHERE bc.book_id = b.id
      ORDER BY c.name ASC
      LIMIT 1
    ) category_row ON true
    LEFT JOIN stock_balances sb ON sb.variant_id = bv.id AND ($1::uuid[] IS NULL OR sb.warehouse_id = ANY($1::uuid[]))
    WHERE bv.is_active = true AND b.is_active = true
    GROUP BY
      bv.id,
      b.id,
      b.title,
      author_row.full_name,
      category_row.name,
      bv.isbn13,
      bv.isbn10,
      bv.internal_barcode,
      bv.sku,
      bv.unit_cost
    `,
    [wh],
  );
}

// Budget mode only (?budgetVnd=). Loans for the expected-returns estimate:
// every loan still out (censored at its age) and the loans returned in the
// last year (observed durations), pooled over the catalog for one
// Kaplan-Meier curve (expected-returns.js), as in the backtest.
async function getLoanReturnView(to, wh = null) {
  const rows = await query(
    borrowPool,
    `
    SELECT
      li.variant_id::text AS variant_id,
      EXTRACT(EPOCH FROM ($1::timestamptz - lt.borrow_date)) / 86400 AS age_days,
      CASE WHEN li.return_date IS NULL THEN NULL
           ELSE EXTRACT(EPOCH FROM (li.return_date - lt.borrow_date)) / 86400 END AS duration_days
    FROM loan_items li
    JOIN loan_transactions lt ON lt.id = li.loan_id
    WHERE lt.borrow_date <= $1::timestamptz
      AND ((li.return_date IS NULL AND li.status IN ('BORROWED', 'OVERDUE'))
           OR li.return_date >= $1::timestamptz - INTERVAL '365 days')
      AND ($2::uuid[] IS NULL OR lt.warehouse_id = ANY($2::uuid[]))
    `,
    [to, wh],
  );
  const openAgesByVariant = new Map();
  const openAges = [];
  const returnedDurations = [];
  for (const row of rows) {
    if (row.duration_days === null || row.duration_days === undefined) {
      const age = Math.max(0, number(row.age_days));
      openAges.push(age);
      if (!openAgesByVariant.has(row.variant_id)) openAgesByVariant.set(row.variant_id, []);
      openAgesByVariant.get(row.variant_id).push(age);
    } else {
      returnedDurations.push(Math.max(0, number(row.duration_days)));
    }
  }
  return { openAgesByVariant, survival: loanSurvival(returnedDurations, openAges), returned: returnedDurations.length, open: openAges.length };
}

// Copies ordered and not yet received on purchase orders a supplier is working
// on. A shortage report describes a delivery discrepancy, not closure of all
// remaining PO lines. Only explicitly closed lines stop being incoming.
const INCOMING_PO_STATUSES = ['APPROVED', 'SENT_TO_SUPPLIER', 'SUPPLIER_CONFIRMED', 'PARTIALLY_RECEIVED', 'SHORTAGE_REPORTED'];

async function getIncomingQtyByVariant(wh = null) {
  const rows = await query(
    inventoryPool,
    `
    SELECT poi.variant_id::text AS variant_id, SUM(GREATEST(poi.ordered_qty - poi.received_qty, 0)) AS incoming_qty
    FROM purchase_order_items poi
    JOIN purchase_orders po ON po.id = poi.purchase_order_id
    WHERE po.status = ANY($1::text[])
      -- A line the warehouse closed with remaining (purchase-order-line-closure.controller.js)
      -- will never actually arrive, even though the parent PO's own status can stay
      -- PARTIALLY_RECEIVED/APPROVED/etc. because another line on it is still open.
      AND poi.closure_status != 'CLOSED_WITH_REMAINING'
      AND ($2::uuid[] IS NULL OR po.warehouse_id = ANY($2::uuid[]))
    GROUP BY poi.variant_id
    `,
    [INCOMING_PO_STATUSES, wh],
  );
  return rowsToNumberMap(rows, 'variant_id', 'incoming_qty');
}

// An explicit ?leadTimeDays= is an instruction, not a hint: it overrides the
// learned value, and says so in lead_time_source so the answer stays honest
// about where the number came from.
function resolveItemLeadTime(variantId, history, ranges) {
  const resolved = resolveBaseLeadTime(variantId, history, ranges);
  // ?leadTimeDelayDays= (Phase 6 what-if "nhà cung cấp giao chậm thêm N ngày"):
  // added to each item's own lead time; the source still says where the base came from.
  return ranges.leadTimeDelayDays ? { ...resolved, days: resolved.days + ranges.leadTimeDelayDays } : resolved;
}

function resolveBaseLeadTime(variantId, history, ranges) {
  if (ranges.leadTimeDaysProvided) {
    return { days: ranges.leadTimeDays, source: 'REQUESTED', samples: 0 };
  }
  const supplierId = history.supplierByVariant.get(variantId) || null;
  return resolveLeadTime({
    variantObservations: history.observationsByVariant.get(variantId) || [],
    supplierObservations: supplierId ? history.observationsBySupplier.get(supplierId) || [] : [],
    declaredLeadTimeDays: history.declaredByVariant.get(variantId) ?? null,
    defaultLeadTimeDays: ranges.leadTimeDays,
  });
}

const getReorderSuggestions = asyncHandler(async (req, res) => {
  const ranges = parseReorderDateRanges(req.query);
  const limit = parseLimit(req.query.limit, 20, 100);
  const priority = String(req.query.priority || 'ALL').toUpperCase();
  const includeLowDemand = parseBoolean(req.query.includeLowDemand, false);
  const budgetVnd = parseOptionalBudget(req.query.budgetVnd);
  // Phase 6 what-ifs (both optional; absent = the endpoint as before)
  ranges.leadTimeDelayDays = req.query.leadTimeDelayDays === undefined || req.query.leadTimeDelayDays === ''
    ? 0 : parsePositiveInteger(req.query.leadTimeDelayDays, 0, 180, 'leadTimeDelayDays');
  const priorityWarehouseId = req.query.priorityWarehouseId ? String(req.query.priorityWarehouseId).trim() : null;
  if (priorityWarehouseId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(priorityWarehouseId)) {
    throw createHttpError(400, 'priorityWarehouseId phải là UUID');
  }
  if (priorityWarehouseId && budgetVnd === null) {
    throw createHttpError(400, 'priorityWarehouseId cần đi kèm budgetVnd');
  }
  if (priorityWarehouseId && req.user && !(await canReadWarehouseScope(req.user, priorityWarehouseId))) {
    throw createHttpError(403, 'Bạn không có quyền xem kho này');
  }

  if (!REORDER_PRIORITIES.has(priority)) {
    throw createHttpError(400, 'priority phải là một trong ALL, HIGH, MEDIUM, LOW');
  }
  // Scoped caller: stock, loans, reservations and incoming POs of their own
  // warehouses only. Wishlists / availability alerts and supplier lead times
  // belong to no warehouse and stay library-wide.
  const wh = scopeParam(req);

  const [
    inventoryRows,
    borrowByVariant,
    previousBorrowByVariant,
    reservationByVariant,
    wishlistByBook,
    alertsByBook,
    seasonalIndexByVariant,
    dailySeriesByVariant,
    leadTimeHistory,
  ] = await Promise.all([
    getInventorySnapshot(wh),
    getBorrowDemandByVariant(ranges.from, ranges.to, wh),
    getBorrowDemandByVariant(ranges.previousFrom, ranges.previousTo, wh),
    getReservationDemandByVariant(ranges.from, ranges.to, wh),
    getWishlistDemandByBook(),
    getAvailabilityAlertDemandByBook(),
    getSeasonalIndexByVariant(ranges, wh),
    getDailyBorrowSeriesByVariant(ranges.from, ranges.to, wh),
    getLeadTimeHistory(),
  ]);

  const seasonalEvent = findSeasonalEvent(ranges.to);

  const suggest = (row, options) => calculateSuggestion(row, {
    borrowCount: borrowByVariant.get(row.variant_id) || 0,
    previousBorrowCount: previousBorrowByVariant.get(row.variant_id) || 0,
    reservationCount: reservationByVariant.get(row.variant_id) || 0,
    wishlistCount: wishlistByBook.get(row.book_id) || 0,
    availabilityAlertCount: alertsByBook.get(row.book_id) || 0,
  }, ranges, {
    index: seasonalIndexByVariant.get(row.variant_id) ?? 1,
    event: seasonalEvent,
  }, dailySeriesByVariant.get(row.variant_id) || [], resolveItemLeadTime(row.variant_id, leadTimeHistory, ranges), options);

  const candidates = inventoryRows
    .filter((row) => !row.purchasing_stopped) // "Ngừng nhập": cannot be ordered
    .map((row) => suggest(row))
    .filter((item) => {
      if (priority !== 'ALL' && item.priority !== priority) return false;
      if (includeLowDemand) return true;
      return item.borrow_count > 0
        || item.reservation_count > 0
        || item.wishlist_count > 0
        || item.availability_alert_count > 0
        || item.suggested_reorder_qty > 0;
    })
    .sort(compareReorderCandidates);

  const summary = candidates.reduce((acc, item) => {
    acc.total_candidates += 1;
    acc.estimated_total_reorder_qty += item.suggested_reorder_qty;
    acc.estimated_total_cost = round(acc.estimated_total_cost + item.estimated_cost, 2);
    if (item.priority === 'HIGH') acc.high_priority += 1;
    if (item.priority === 'MEDIUM') acc.medium_priority += 1;
    if (item.priority === 'LOW') acc.low_priority += 1;
    return acc;
  }, {
    total_candidates: 0,
    high_priority: 0,
    medium_priority: 0,
    low_priority: 0,
    estimated_total_reorder_qty: 0,
    estimated_total_cost: 0,
  });

  // Budget is applied over the full candidate set (not just the page being
  // returned), while the list itself stays in priority order with the same
  // suggested_reorder_qty as without a budget. With a budget, each line is
  // re-sized against its inventory position - available + incoming purchase
  // orders + copies on loan expected back within the lead time - without the
  // HIGH/MEDIUM minimums, and the money is spent copy by copy where it most raises
  // the chance of serving demand until the next order can arrive (lead time +
  // review period, protectionDemand) per VND (allocateMarginal). This is
  // SB_NOFLOOR_PROTECT, selected on held-out seeds against realistic library
  // funding rules: docs/ANALYSIS/BUDGET_REALISTIC_BASELINES.md.
  let resultItems = candidates;
  let budget = null;
  if (budgetVnd !== null) {
    const [loanView, incomingByVariant, priorityStock] = await Promise.all([
      getLoanReturnView(ranges.to, wh), getIncomingQtyByVariant(wh),
      priorityWarehouseId ? getWarehouseVariantStock(priorityWarehouseId) : Promise.resolve(null),
    ]);
    // lines out of stock / under their threshold AT the priority warehouse are funded first
    const shortAtPriority = new Set((priorityStock || [])
      .filter((row) => row.variant_id && stockStatus(row, LOW_STOCK_THRESHOLD) !== 'OK')
      .map((row) => row.variant_id));
    const rowById = new Map(inventoryRows.map((row) => [row.variant_id, row]));
    const plans = candidates.map((item) => {
      const row = rowById.get(item.variant_id);
      const incomingQty = incomingByVariant.get(item.variant_id) || 0;
      const openLoanAges = loanView.openAgesByVariant.get(item.variant_id) || [];
      const returns = expectedReturns(openLoanAges, item.lead_time_days, loanView.survival);
      const plan = suggest({ ...row, available_qty: number(row.available_qty) + incomingQty }, {
        // Lending moves stock reserved -> borrowed, so only borrowed_qty copies are outside
        // available_qty; open loans beyond it (borrow_db out of step with inventory_db)
        // are already on the shelf and must not be counted again as returns.
        expectedReturns: Math.min(returns ?? 0, number(row.borrowed_qty)),
        priorityFloors: false,
      });
      // borrow_db (loans) and inventory_db (stock) are each authoritative for their own
      // records; when borrow has more open loans than inventory has copies on loan,
      // the shelf position is unknown - neither side is overwritten or guessed.
      const openLoans = openLoanAges.length;
      const borrowedQty = number(row.borrowed_qty);
      return {
        ...(openLoans > borrowedQty ? {
          data_issue: 'BORROW_INVENTORY_MISMATCH',
          open_loans_borrow: openLoans,
          borrowed_qty_inventory: borrowedQty,
        } : {}),
        incoming_qty: incomingQty,
        expected_returns: plan.expected_returns,
        inventory_position: plan.inventory_position,
        cap_qty: plan.suggested_reorder_qty,
        lambda: protectionDemand(plan.avg_daily_demand, plan.lead_time_days),
      };
    });
    // unit_cost is NOT NULL DEFAULT 0 in inventory_db, so 0 means "no price entered",
    // not "free": such a line gets no copies (allocateMarginal would fund it at 0 đ).
    // Nor does a line whose stock position is unreliable (data_issue): no purchase
    // recommendation is made on data the two services disagree on.
    const lines = plans.map((plan, i) => ({
      cap: candidates[i].unit_cost > 0 && !plan.data_issue ? plan.cap_qty : 0,
      unitCost: candidates[i].unit_cost, lambda: plan.lambda, position: plan.inventory_position,
    }));
    let allocation;
    let scenarioGain;
    if (priorityWarehouseId) {
      const first = lines.map((line, i) => (shortAtPriority.has(candidates[i].variant_id) ? line : { ...line, cap: 0 }));
      const a1 = allocateMarginal(first, budgetVnd, { trace: true });
      const rest = lines.map((line, i) => (shortAtPriority.has(candidates[i].variant_id) ? { ...line, cap: 0 } : line));
      const a2 = allocateMarginal(rest, a1.remaining, { trace: true });
      allocation = { qty: a1.qty.map((q, i) => q + a2.qty[i]), spent: round(a1.spent + a2.spent, 2), remaining: a2.remaining };
      scenarioGain = [...a1.trace, ...a2.trace].reduce((sum, step) => sum + step.gain, 0);
    } else {
      allocation = allocateMarginal(lines, budgetVnd, { trace: true });
      scenarioGain = allocation.trace.reduce((sum, step) => sum + step.gain, 0);
    }
    // the whole re-sized plan, funded without a budget limit: the cost / service curve
    const full = serviceCurve(allocateMarginal(lines, lines.reduce((sum, l) => sum + l.cap * l.unitCost, 0), { trace: true }).trace);
    resultItems = candidates.map((item, i) => {
      const fundedQty = allocation.qty[i];
      const { lambda, ...plan } = plans[i];
      return {
        ...item,
        within_budget: fundedQty > 0,
        funded_qty: fundedQty,
        funded_cost: round(fundedQty * item.unit_cost, 2),
        budget_plan: plan,
      };
    });
    const funded = resultItems.filter((item) => item.funded_qty > 0);
    const unpriced = resultItems.filter((item) => item.budget_plan.cap_qty > 0 && !(item.unit_cost > 0));
    const unreliable = resultItems.filter((item) => item.budget_plan.data_issue);
    budget = {
      budget_vnd: budgetVnd,
      funded_cost: allocation.spent,
      remaining_vnd: allocation.remaining,
      funded_lines: funded.length,
      funded_qty: funded.reduce((sum, item) => sum + item.funded_qty, 0),
      partially_funded_lines: funded.filter((item) => item.funded_qty < item.budget_plan.cap_qty).length,
      // every re-sized line in full: what this budget mode would need (priced lines only)
      capped_need_cost: round(resultItems.reduce((sum, item) => sum + item.budget_plan.cap_qty * item.unit_cost, 0), 2),
      // lines the plan needs but cannot fund until a unit cost is entered
      unpriced_lines: unpriced.length,
      unpriced_qty: unpriced.reduce((sum, item) => sum + item.budget_plan.cap_qty, 0),
      // lines left unfunded because borrow_db and inventory_db disagree on their loans
      unreliable_lines: unreliable.length,
      unreliable_qty: unreliable.reduce((sum, item) => sum + item.budget_plan.cap_qty, 0),
      data_consistency: {
        status: unreliable.length ? 'MISMATCH' : 'CONSISTENT',
        check: 'open loans in borrow_db <= borrowed_qty in inventory_db, per variant',
        mismatched_lines: unreliable.length,
        excess_open_loans: unreliable.reduce(
          (sum, item) => sum + item.budget_plan.open_loans_borrow - item.budget_plan.borrowed_qty_inventory, 0),
      },
      // funded lines ranked below `limit`: returned after the top-`limit` items so every funded line can be ordered
      funded_lines_outside_limit: resultItems.slice(limit).filter((item) => item.funded_qty > 0).length,
      funding_order: priorityWarehouseId ? 'PRIORITY_WAREHOUSE_THEN_MARGINAL' : 'MARGINAL_SERVICE_PER_COST',
      quantity_rule: 'POSITION_WITH_INCOMING_AND_RETURNS',
      // expected lead-time demand (Poisson model) the funded copies serve, as a share of
      // what the whole re-sized plan serves - the service level of this budget
      expected_service_pct: full.expected_demand_served > 0
        ? Math.round((scenarioGain / full.expected_demand_served) * 1000) / 10 : null,
      service_curve: full,
      ...(priorityWarehouseId ? {
        priority_warehouse_id: priorityWarehouseId,
        priority_lines: resultItems.filter((item) => shortAtPriority.has(item.variant_id)).length,
        priority_lines_funded: resultItems.filter((item) => shortAtPriority.has(item.variant_id) && item.funded_qty > 0).length,
      } : {}),
      ...(ranges.leadTimeDelayDays ? { lead_time_delay_days: ranges.leadTimeDelayDays } : {}),
      returns_model: {
        method: 'KAPLAN_MEIER',
        available: Boolean(loanView.survival),
        returned_loans: loanView.returned,
        open_loans: loanView.open,
      },
      assumptions: [
        'Tồn dùng cho ngân sách = khả dụng + số bản đang về từ phiếu nhập đã duyệt/đã gửi nhà cung cấp + số bản đang mượn dự kiến trả trong thời gian chờ hàng (không vượt số bản kho ghi nhận đang cho mượn).',
        loanView.survival
          ? `Khả năng trả sách ước lượng từ ${loanView.returned} lượt trả trong 365 ngày và ${loanView.open} lượt đang mượn (Kaplan-Meier, gộp toàn thư viện).`
          : 'Chưa đủ lịch sử trả sách để ước lượng: không tính bản đang mượn sẽ trả.',
        'Mỗi bản được duyệt cho dòng có mức tăng xác suất đáp ứng nhu cầu đến khi đơn nhập kế tiếp có thể về (thời gian chờ hàng + 7 ngày) trên mỗi đồng cao nhất (nhu cầu giả định phân phối Poisson); một dòng có thể chỉ được duyệt một phần.',
        ...(unpriced.length
          ? [`${unpriced.length} dòng cần nhập nhưng danh mục chưa có đơn giá: không được cấp ngân sách và không tính vào chi phí kế hoạch cho đến khi bổ sung giá.`]
          : []),
        ...(unreliable.length
          ? [`${unreliable.length} dòng có số phiếu mượn đang mở (dịch vụ mượn) nhiều hơn số bản kho ghi nhận đang cho mượn: dữ liệu hai hệ thống chưa đồng bộ nên không được cấp ngân sách cho đến khi đối soát.`]
          : []),
      ],
    };
  }

  res.json({
    data: {
      generated_at: new Date().toISOString(),
      range: {
        from: formatDateOnly(ranges.from),
        to: formatDateOnly(ranges.to),
        days: ranges.days,
        leadTimeDays: ranges.leadTimeDays,
        ...(ranges.leadTimeDelayDays ? { leadTimeDelayDays: ranges.leadTimeDelayDays } : {}),
      },
      summary,
      budget,
      // the top `limit` by priority; with a budget, plus every funded line ranked below it
      items: budget
        ? resultItems.filter((item, i) => i < limit || item.funded_qty > 0)
        : resultItems.slice(0, limit),
    },
  });
});

// Makes rollingBacktest (forecast.js) a real reported number instead of dead
// code exercised only by test/forecast-backtest.test.js. Reuses
// getDailyBorrowSeriesByVariant verbatim - no new SQL.
const getForecastAccuracy = asyncHandler(async (req, res) => {
  const days = parsePositiveInteger(req.query.days, 180, 730, 'days');
  const horizonDays = parsePositiveInteger(req.query.horizonDays, 7, 30, 'horizonDays');
  const minTrainDays = parsePositiveInteger(req.query.minTrainDays, 30, 365, 'minTrainDays');
  const limit = parseLimit(req.query.limit, 20, 50);
  const variantId = req.query.variantId ? String(req.query.variantId) : null;

  const to = new Date();
  const from = new Date(to.getTime() - days * DAY_MS);
  const seriesByVariant = await getDailyBorrowSeriesByVariant(from, to);

  let variantIds = Array.from(seriesByVariant.keys());
  if (variantId) variantIds = variantIds.filter((id) => id === variantId);

  const backtests = variantIds
    .map((id) => ({ variant_id: id, backtest: rollingBacktest(seriesByVariant.get(id), { horizonDays, minTrainDays }) }))
    .filter((item) => item.backtest.status === 'OK');

  const windowSummary = { from: formatDateOnly(from), to: formatDateOnly(to), days, horizonDays, minTrainDays };

  if (!backtests.length) {
    return res.json({
      data: {
        generated_at: new Date().toISOString(),
        window: windowSummary,
        overall: { status: 'INSUFFICIENT_DATA', models: [], best_model: null },
        items: [],
      },
    });
  }

  const bookRows = await query(
    inventoryPool,
    `SELECT bv.id::text AS variant_id, b.title FROM book_variants bv JOIN books b ON b.id = bv.book_id WHERE bv.id = ANY($1::uuid[])`,
    [backtests.map((item) => item.variant_id)],
  );
  const titleByVariant = new Map(bookRows.map((row) => [row.variant_id, row.title]));

  // Sample-weighted average per model across every variant that had enough
  // history for a backtest - one table for "which forecast model performs
  // best across the whole catalog", not just for a single title.
  const modelNames = backtests[0].backtest.models.map((m) => m.model);
  const overallByModel = new Map(modelNames.map((name) => [name, {
    model: name, totalSamples: 0, weightedMae: 0, weightedRmse: 0, weightedWape: 0, weightedMape: 0, mapeSamples: 0,
  }]));
  const bestModelVotes = {};

  for (const item of backtests) {
    for (const modelResult of item.backtest.models) {
      const acc = overallByModel.get(modelResult.model);
      acc.totalSamples += modelResult.samples;
      acc.weightedMae += modelResult.mae * modelResult.samples;
      acc.weightedRmse += modelResult.rmse * modelResult.samples;
      if (modelResult.wape !== null) acc.weightedWape += modelResult.wape * modelResult.samples;
      if (modelResult.mape !== null) {
        acc.weightedMape += modelResult.mape * modelResult.mapeSamples;
        acc.mapeSamples += modelResult.mapeSamples;
      }
    }
    bestModelVotes[item.backtest.bestModel] = (bestModelVotes[item.backtest.bestModel] || 0) + 1;
  }

  const overallModels = Array.from(overallByModel.values())
    .map((acc) => ({
      model: acc.model,
      mae: acc.totalSamples ? round(acc.weightedMae / acc.totalSamples, 3) : null,
      rmse: acc.totalSamples ? round(acc.weightedRmse / acc.totalSamples, 3) : null,
      wape: acc.totalSamples ? round(acc.weightedWape / acc.totalSamples, 3) : null,
      mape: acc.mapeSamples ? round(acc.weightedMape / acc.mapeSamples, 3) : null,
      samples: acc.totalSamples,
    }))
    .sort((a, b) => a.mae - b.mae);

  res.json({
    data: {
      generated_at: new Date().toISOString(),
      window: windowSummary,
      overall: { status: 'OK', models: overallModels, best_model: overallModels[0]?.model || null, best_model_votes: bestModelVotes },
      items: backtests.slice(0, limit).map((item) => ({
        variant_id: item.variant_id,
        title: titleByVariant.get(item.variant_id) || null,
        status: item.backtest.status,
        models: item.backtest.models,
        best_model: item.backtest.bestModel,
      })),
    },
  });
});

// Shared SELECT/FROM/JOIN for both the late-return training query and the
// scoring query below - only the WHERE clause (and therefore which rows come
// back) differs, so the feature columns risk-features.js expects are defined
// in exactly one place.
const LATE_RETURN_ROW_SQL = `
  SELECT
    li.id::text AS loan_item_id,
    li.variant_id::text AS variant_id,
    c.full_name AS customer_name,
    lt.borrow_date,
    COALESCE(orig.old_due_date, li.due_date) AS original_due_date,
    li.due_date,
    li.return_date,
    lt.total_items AS items_in_loan,
    COALESCE(prior.prior_loans, 0) AS prior_loans,
    COALESCE(prior.prior_late_count, 0) AS prior_late_count,
    COALESCE(prior.prior_renewal_count, 0) AS prior_renewal_count,
    c.created_at AS customer_created_at,
    COALESCE(unpaid.amount, 0) AS unpaid_fines_at_checkout,
    mp.max_loan_days AS plan_max_loan_days,
    mp.fine_per_day AS plan_fine_per_day,
    (lt.source_reservation_id IS NOT NULL) AS from_reservation,
    (li.item_condition_on_checkout <> 'GOOD') AS condition_worn_at_checkout
  FROM loan_items li
  JOIN loan_transactions lt ON lt.id = li.loan_id
  JOIN customers c ON c.id = lt.customer_id
  LEFT JOIN LATERAL (
    SELECT cm.plan_id FROM customer_memberships cm
    WHERE cm.customer_id = c.id AND cm.start_date <= lt.borrow_date
    ORDER BY cm.start_date DESC LIMIT 1
  ) cm_at ON true
  LEFT JOIN membership_plans mp ON mp.id = cm_at.plan_id
  -- Original due date (pre-renewal) - see risk-features.js leakage rules.
  LEFT JOIN LATERAL (
    SELECT MIN(lr.old_due_date) AS old_due_date FROM loan_renewals lr WHERE lr.loan_item_id = li.id
  ) orig ON true
  -- Everything below is scoped to what the customer's history looked like
  -- strictly before THIS loan: a prior loan counts only once its outcome was
  -- known (returned before this borrow_date), and a fine counts as unpaid if
  -- it had not been paid yet AT borrow_date (not by its current status).
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) AS prior_loans,
      COUNT(*) FILTER (WHERE li2.return_date > li2.due_date) AS prior_late_count,
      COUNT(*) FILTER (WHERE EXISTS (SELECT 1 FROM loan_renewals lr2 WHERE lr2.loan_item_id = li2.id)) AS prior_renewal_count
    FROM loan_items li2
    JOIN loan_transactions lt2 ON lt2.id = li2.loan_id
    WHERE lt2.customer_id = c.id AND lt2.borrow_date < lt.borrow_date
      AND li2.return_date IS NOT NULL AND li2.return_date < lt.borrow_date
  ) prior ON true
  LEFT JOIN LATERAL (
    SELECT SUM(f.amount - f.waived_amount) AS amount FROM fines f
    WHERE f.customer_id = c.id AND f.issued_at < lt.borrow_date
      AND (f.status = 'UNPAID' OR (f.status = 'PAID' AND f.paid_at > lt.borrow_date))
  ) unpaid ON true
`;

async function getLateReturnTrainingRows() {
  return query(borrowPool, `${LATE_RETURN_ROW_SQL} WHERE li.return_date IS NOT NULL`, []);
}

// Every open item is scored: `limit` is applied after ranking (riskiest first), never to the candidates.
// The rows carry reader names: only loans lent by the caller's branches (null = every branch).
async function getLateReturnScoringRows(dueWithinDays, warehouseIds) {
  const params = [warehouseIds];
  let where = `WHERE li.return_date IS NULL AND li.status IN ('BORROWED', 'OVERDUE')
    AND ($1::uuid[] IS NULL OR lt.warehouse_id = ANY($1::uuid[]))`;
  if (dueWithinDays !== null) {
    where += ` AND li.due_date <= now() + ($2 || ' days')::interval`;
    params.push(dueWithinDays);
  }
  return query(borrowPool, `${LATE_RETURN_ROW_SQL} ${where}`, params);
}

async function trainLateReturnModel() {
  const rows = await getLateReturnTrainingRows();
  const samples = rows.map(toLateReturnSample).filter((sample) => sample.label !== null);
  return trainAndEvaluate(samples, { featureNames: LATE_RETURN_FEATURES });
}

/** The `limit` riskiest rows, riskiest first. */
function topByRisk(rows, limit) {
  return [...rows].sort((a, b) => b.risk_score - a.risk_score).slice(0, limit);
}

function riskBand(score, evaluation) {
  const threshold = evaluation?.best_threshold?.threshold ?? 0.5;
  if (score >= threshold) return 'HIGH';
  if (score >= threshold / 2) return 'MEDIUM';
  return 'LOW';
}

const getLateReturnRisk = asyncHandler(async (req, res) => {
  const limit = parseLimit(req.query.limit, 50, 200);
  const dueWithinDays = req.query.dueWithinDays !== undefined
    ? parsePositiveInteger(req.query.dueWithinDays, 3, 90, 'dueWithinDays')
    : null;

  const trained = await getOrTrain('late_return', trainLateReturnModel);
  if (trained.status !== 'OK') {
    return res.json({ data: { generated_at: new Date().toISOString(), status: trained.status, reason: trained.reason, items: [] } });
  }

  const scoringRows = await getLateReturnScoringRows(dueWithinDays, scopeParam(req));
  const scoredRows = topByRisk(scoreRows(trained.model, scoringRows, toLateReturnSample), limit);
  const titleByVariant = await getTitlesByVariantIds(scoredRows.map((item) => item.variant_id));
  const scored = scoredRows
    .map((item) => ({
      loan_item_id: item.loan_item_id,
      customer_name: item.customer_name,
      title: titleByVariant.get(item.variant_id) || null,
      borrow_date: item.borrow_date,
      due_date: item.due_date,
      risk_score: item.risk_score,
      risk_band: riskBand(item.risk_score, trained.evaluation),
      top_factors: item.top_factors,
    }));

  res.json({
    data: {
      generated_at: new Date().toISOString(),
      model: { feature_names: trained.model.feature_names, weights: trained.model.weights, bias: trained.model.bias, trained_at: new Date().toISOString(), train_size: trained.trainSize },
      evaluation: trained.evaluation,
      items: scored,
    },
  });
});

// Same shape as the late-return query above: shared row SQL, WHERE clause
// picks training vs. scoring rows. Every aggregate is point-in-time as of
// r.reserved_at: prior outcomes only once known (picked up / expired before
// reserved_at), fines unpaid at that moment, loans open at that moment
// (borrowed before and not closed until after reserved_at).
const NO_SHOW_ROW_SQL = `
  SELECT
    r.id::text AS reservation_id,
    r.variant_id::text AS variant_id,
    c.full_name AS customer_name,
    r.status,
    r.reserved_at,
    r.expires_at,
    r.pickup_code_issued_at,
    r.pickup_code_used_at,
    r.quantity,
    r.source_channel,
    c.created_at AS customer_created_at,
    COALESCE(prior.prior_reservations, 0) AS prior_reservations,
    COALESCE(prior.prior_no_show_count, 0) AS prior_no_show_count,
    COALESCE(unpaid.amount, 0) AS unpaid_fines_at_reservation,
    COALESCE(active.active_loans, 0) AS active_loans_at_reservation
  FROM loan_reservations r
  JOIN customers c ON c.id = r.customer_id
  LEFT JOIN LATERAL (
    SELECT
      COUNT(*) AS prior_reservations,
      COUNT(*) FILTER (WHERE r2.pickup_code_used_at IS NULL AND r2.status = 'EXPIRED') AS prior_no_show_count
    FROM loan_reservations r2
    WHERE r2.customer_id = r.customer_id AND r2.reserved_at < r.reserved_at
      AND r2.pickup_code_issued_at IS NOT NULL AND r2.status <> 'CANCELLED'
      AND (r2.pickup_code_used_at IS NOT NULL OR r2.status = 'EXPIRED')
      AND COALESCE(r2.pickup_code_used_at, r2.expires_at) < r.reserved_at
  ) prior ON true
  LEFT JOIN LATERAL (
    SELECT SUM(f.amount - f.waived_amount) AS amount FROM fines f
    WHERE f.customer_id = r.customer_id AND f.issued_at < r.reserved_at
      AND (f.status = 'UNPAID' OR (f.status = 'PAID' AND f.paid_at > r.reserved_at))
  ) unpaid ON true
  LEFT JOIN LATERAL (
    SELECT COUNT(*) AS active_loans FROM loan_transactions lt
    WHERE lt.customer_id = r.customer_id AND lt.borrow_date < r.reserved_at
      AND (lt.closed_at IS NULL OR lt.closed_at > r.reserved_at)
  ) active ON true
`;

async function getNoShowTrainingRows() {
  return query(
    borrowPool,
    `${NO_SHOW_ROW_SQL} WHERE r.pickup_code_issued_at IS NOT NULL AND r.status <> 'CANCELLED'
       AND (r.pickup_code_used_at IS NOT NULL OR r.status = 'EXPIRED')`,
    [],
  );
}

// Every waiting reservation is scored; `limit` is applied after ranking (see getLateReturnScoringRows).
// Reader names again: only reservations held at the caller's branches (null = every branch).
async function getNoShowScoringRows(warehouseIds) {
  return query(
    borrowPool,
    `${NO_SHOW_ROW_SQL} WHERE r.status = 'READY_FOR_PICKUP' AND r.pickup_code_used_at IS NULL
       AND ($1::uuid[] IS NULL OR r.warehouse_id = ANY($1::uuid[]))`,
    [warehouseIds],
  );
}

async function trainNoShowModel() {
  const rows = await getNoShowTrainingRows();
  const samples = rows.map(toNoShowSample).filter((sample) => sample && sample.label !== null);
  return trainAndEvaluate(samples, { featureNames: NO_SHOW_FEATURES });
}

const getReservationNoShowRisk = asyncHandler(async (req, res) => {
  const limit = parseLimit(req.query.limit, 50, 200);

  const trained = await getOrTrain('no_show', trainNoShowModel);
  if (trained.status !== 'OK') {
    return res.json({ data: { generated_at: new Date().toISOString(), status: trained.status, reason: trained.reason, items: [] } });
  }

  const scoringRows = await getNoShowScoringRows(scopeParam(req));
  const scoredRows = topByRisk(scoreRows(trained.model, scoringRows, toNoShowSample), limit);
  const titleByVariant = await getTitlesByVariantIds(scoredRows.map((item) => item.variant_id));
  const scored = scoredRows
    .map((item) => ({
      reservation_id: item.reservation_id,
      customer_name: item.customer_name,
      title: titleByVariant.get(item.variant_id) || null,
      reserved_at: item.reserved_at,
      expires_at: item.expires_at,
      risk_score: item.risk_score,
      risk_band: riskBand(item.risk_score, trained.evaluation),
      top_factors: item.top_factors,
    }));

  res.json({
    data: {
      generated_at: new Date().toISOString(),
      model: { feature_names: trained.model.feature_names, weights: trained.model.weights, bias: trained.model.bias, trained_at: new Date().toISOString(), train_size: trained.trainSize },
      evaluation: trained.evaluation,
      items: scored,
    },
  });
});

const getBookTurnover = asyncHandler(async (req, res) => {
  const days = parsePositiveInteger(req.query.days, 90, 365, 'days');
  const to = new Date();
  const from = new Date(to.getTime() - days * DAY_MS);

  const borrowByVariant = await getBorrowDemandByVariant(from, to);

  res.json({
    data: {
      generated_at: new Date().toISOString(),
      days,
      items: Array.from(borrowByVariant.entries()).map(([variant_id, borrow_count]) => ({ variant_id, borrow_count })),
    },
  });
});

// Discovery signals for the public website's popular / trending / top-rated
// sections (inventory-service /public/catalog calls this with the internal key
// and caches it). Aggregate counts only — no customer ids leave this endpoint.
const getCatalogSignals = asyncHandler(async (req, res) => {
  const borrowDays = parsePositiveInteger(req.query.borrowDays, 365, 730, 'borrowDays');
  const recentDays = parsePositiveInteger(req.query.recentDays, 90, 365, 'recentDays');
  const now = Date.now();
  const borrowFrom = new Date(now - borrowDays * DAY_MS);
  const recentFrom = new Date(now - recentDays * DAY_MS);

  const [loanRows, reservationRows, wishlistRows, ratingRows] = await Promise.all([
    query(
      borrowPool,
      `
      SELECT li.variant_id::text AS variant_id,
             COUNT(*) AS borrow_count,
             COUNT(*) FILTER (WHERE lt.borrow_date >= $2::timestamptz) AS recent_borrow_count
      FROM loan_items li
      JOIN loan_transactions lt ON lt.id = li.loan_id
      WHERE lt.borrow_date >= $1::timestamptz
      GROUP BY li.variant_id
      `,
      [borrowFrom, recentFrom],
    ),
    query(
      borrowPool,
      `
      SELECT variant_id::text AS variant_id, COUNT(*) AS reservation_count
      FROM loan_reservations
      WHERE reserved_at >= $1::timestamptz
      GROUP BY variant_id
      `,
      [recentFrom],
    ),
    query(
      borrowPool,
      `
      SELECT book_id::text AS book_id, COUNT(*) AS wishlist_count
      FROM book_wishlists
      WHERE created_at >= $1::timestamptz
      GROUP BY book_id
      `,
      [recentFrom],
    ),
    query(
      borrowPool,
      `
      SELECT book_id::text AS book_id, AVG(rating) AS rating_avg, COUNT(*) AS rating_count
      FROM book_reviews
      WHERE status = 'VISIBLE'
      GROUP BY book_id
      `,
    ),
  ]);

  const variantIds = Array.from(new Set([...loanRows, ...reservationRows].map((row) => row.variant_id)));
  const variantBookRows = variantIds.length
    ? await query(
      inventoryPool,
      'SELECT id::text AS variant_id, book_id::text AS book_id FROM book_variants WHERE id = ANY($1::uuid[])',
      [variantIds],
    )
    : [];

  res.json({
    data: {
      generated_at: new Date(now).toISOString(),
      windows: { borrow_days: borrowDays, recent_days: recentDays },
      books: mergeCatalogSignals({ loanRows, reservationRows, wishlistRows, ratingRows, variantBookRows }),
    },
  });
});

const getAgingInventory = asyncHandler(async (req, res) => {
  const days = parsePositiveInteger(req.query.days, 90, 365, 'days');
  const limit = parseLimit(req.query.limit, 50, 200);
  const cutoff = new Date(Date.now() - days * DAY_MS);

  const [stockRows, lastBorrowRows, lastMovementRows] = await Promise.all([
    query(
      inventoryPool,
      `
      SELECT
        sb.variant_id::text AS variant_id,
        sb.warehouse_id::text AS warehouse_id,
        b.id::text AS book_id,
        b.title,
        w.name AS warehouse_name,
        SUM(sb.on_hand_qty) AS on_hand_qty
      FROM stock_balances sb
      JOIN book_variants bv ON bv.id = sb.variant_id
      JOIN books b ON b.id = bv.book_id
      JOIN warehouses w ON w.id = sb.warehouse_id
      WHERE bv.is_active = true AND b.is_active = true
      GROUP BY sb.variant_id, sb.warehouse_id, b.id, b.title, w.name
      HAVING SUM(sb.on_hand_qty) > 0
      `,
    ),
    query(
      borrowPool,
      `
      SELECT li.variant_id::text AS variant_id, lt.warehouse_id::text AS warehouse_id, MAX(lt.borrow_date) AS last_borrowed_at
      FROM loan_items li
      JOIN loan_transactions lt ON lt.id = li.loan_id
      GROUP BY li.variant_id, lt.warehouse_id
      `,
    ),
    query(
      inventoryPool,
      `
      SELECT variant_id::text AS variant_id, warehouse_id::text AS warehouse_id, MAX(created_at) AS last_movement_at
      FROM stock_movements
      GROUP BY variant_id, warehouse_id
      `,
    ),
  ]);

  // Keyed by variant+warehouse, not variant alone - a borrow fulfilled from
  // warehouse A must not mask warehouse B's copy of the same title as
  // "recently active" when it has sat untouched.
  const lastBorrowByVariantWarehouse = new Map(
    lastBorrowRows.map((row) => [`${row.variant_id}:${row.warehouse_id}`, row.last_borrowed_at]),
  );
  const lastMovementByVariantWarehouse = new Map(
    lastMovementRows.map((row) => [`${row.variant_id}:${row.warehouse_id}`, row.last_movement_at]),
  );

  const items = stockRows
    .filter((row) => inScope(req.warehouseScope, row.warehouse_id))
    .map((row) => {
      const lastBorrowedAt = lastBorrowByVariantWarehouse.get(`${row.variant_id}:${row.warehouse_id}`) || null;
      const lastMovementAt = lastMovementByVariantWarehouse.get(`${row.variant_id}:${row.warehouse_id}`) || null;
      const lastActivityAt = [lastBorrowedAt, lastMovementAt]
        .filter(Boolean)
        .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] || null;
      const daysSinceLastActivity = lastActivityAt
        ? Math.floor((Date.now() - new Date(lastActivityAt).getTime()) / DAY_MS)
        : null;

      return {
        variant_id: row.variant_id,
        book_id: row.book_id,
        title: row.title,
        warehouse_id: row.warehouse_id,
        warehouse_name: row.warehouse_name,
        on_hand_qty: number(row.on_hand_qty),
        last_activity_at: toIso(lastActivityAt),
        days_since_last_activity: daysSinceLastActivity,
      };
    })
    .filter((item) => item.days_since_last_activity === null || item.days_since_last_activity >= days)
    .sort((a, b) => (b.days_since_last_activity ?? Infinity) - (a.days_since_last_activity ?? Infinity));

  res.json({
    data: {
      generated_at: new Date().toISOString(),
      threshold_days: days,
      cutoff: cutoff.toISOString(),
      items: items.slice(0, limit),
    },
  });
});

// Weeding (liquidation) candidates: same "no activity" signal as aging
// inventory, plus unit_cost to size the value tied up and a per-book demand
// check so a copy that is merely misallocated (another warehouse/variant of
// the same title is still moving) is flagged for REDISTRIBUTE rather than
// LIQUIDATE. Deliberately a separate query from getAgingInventory - the two
// endpoints answer different questions and evolve independently.
const getWeedingSuggestions = asyncHandler(async (req, res) => {
  const days = parsePositiveInteger(req.query.days, 180, 365, 'days');
  const limit = parseLimit(req.query.limit, 50, 200);
  const cutoff = new Date(Date.now() - days * DAY_MS);
  const now = new Date();

  const [stockRows, lastBorrowRows, lastMovementRows, inventorySnapshot, borrowByVariantInWindow] = await Promise.all([
    query(
      inventoryPool,
      `
      SELECT
        sb.variant_id::text AS variant_id,
        sb.warehouse_id::text AS warehouse_id,
        b.id::text AS book_id,
        b.title,
        w.name AS warehouse_name,
        SUM(sb.on_hand_qty) AS on_hand_qty,
        bv.unit_cost
      FROM stock_balances sb
      JOIN book_variants bv ON bv.id = sb.variant_id
      JOIN books b ON b.id = bv.book_id
      JOIN warehouses w ON w.id = sb.warehouse_id
      WHERE bv.is_active = true AND b.is_active = true
      GROUP BY sb.variant_id, sb.warehouse_id, b.id, b.title, w.name, bv.unit_cost
      HAVING SUM(sb.on_hand_qty) > 0
      `,
    ),
    query(
      borrowPool,
      `
      SELECT li.variant_id::text AS variant_id, lt.warehouse_id::text AS warehouse_id, MAX(lt.borrow_date) AS last_borrowed_at
      FROM loan_items li
      JOIN loan_transactions lt ON lt.id = li.loan_id
      GROUP BY li.variant_id, lt.warehouse_id
      `,
    ),
    query(
      inventoryPool,
      `
      SELECT variant_id::text AS variant_id, warehouse_id::text AS warehouse_id, MAX(created_at) AS last_movement_at
      FROM stock_movements
      GROUP BY variant_id, warehouse_id
      `,
    ),
    getInventorySnapshot(),
    getBorrowDemandByVariant(cutoff, now),
  ]);

  // A book_id's total borrow count across all its variants/warehouses in the
  // window. Because last-borrowed-at below is scoped per warehouse, a
  // candidate row's own (variant, warehouse) is guaranteed 0 here - so any
  // count above 0 means the same title is moving at a different variant or
  // warehouse, which is exactly the REDISTRIBUTE signal.
  const bookIdByVariant = new Map(inventorySnapshot.map((row) => [row.variant_id, row.book_id]));
  const borrowCountByBook = new Map();
  for (const [variantId, count] of borrowByVariantInWindow.entries()) {
    const bookId = bookIdByVariant.get(variantId);
    if (!bookId) continue;
    borrowCountByBook.set(bookId, (borrowCountByBook.get(bookId) || 0) + count);
  }

  // Keyed by variant+warehouse, not variant alone - a borrow fulfilled from
  // warehouse A must not mask warehouse B's copy of the same title as
  // "recently active" when it has sat untouched (see getAgingInventory).
  const lastBorrowByVariantWarehouse = new Map(
    lastBorrowRows.map((row) => [`${row.variant_id}:${row.warehouse_id}`, row.last_borrowed_at]),
  );
  const lastMovementByVariantWarehouse = new Map(
    lastMovementRows.map((row) => [`${row.variant_id}:${row.warehouse_id}`, row.last_movement_at]),
  );

  const items = stockRows
    .filter((row) => inScope(req.warehouseScope, row.warehouse_id))
    .map((row) => {
      const lastBorrowedAt = lastBorrowByVariantWarehouse.get(`${row.variant_id}:${row.warehouse_id}`) || null;
      const lastMovementAt = lastMovementByVariantWarehouse.get(`${row.variant_id}:${row.warehouse_id}`) || null;
      const lastActivityAt = [lastBorrowedAt, lastMovementAt]
        .filter(Boolean)
        .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0] || null;
      const daysSinceLastActivity = lastActivityAt
        ? Math.floor((Date.now() - new Date(lastActivityAt).getTime()) / DAY_MS)
        : null;

      const classification = classifyWeedingCandidate({
        daysSinceLastActivity,
        thresholdDays: days,
        onHandQty: number(row.on_hand_qty),
        unitCost: number(row.unit_cost),
        hasDemandElsewhere: (borrowCountByBook.get(row.book_id) || 0) > 0,
      });
      if (!classification) return null;

      return {
        variant_id: row.variant_id,
        book_id: row.book_id,
        title: row.title,
        warehouse_id: row.warehouse_id,
        warehouse_name: row.warehouse_name,
        on_hand_qty: number(row.on_hand_qty),
        unit_cost: number(row.unit_cost),
        last_activity_at: toIso(lastActivityAt),
        days_since_last_activity: daysSinceLastActivity,
        ...classification,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.tied_up_value - a.tied_up_value);

  const summary = items.reduce((acc, item) => {
    acc.total_items += 1;
    acc.total_tied_up_value = round(acc.total_tied_up_value + item.tied_up_value, 2);
    if (item.severity === 'CRITICAL') acc.critical_count += 1;
    if (item.severity === 'HIGH') acc.high_count += 1;
    if (item.suggested_action === 'REDISTRIBUTE') acc.redistribute_count += 1;
    if (item.suggested_action === 'LIQUIDATE') acc.liquidate_count += 1;
    return acc;
  }, {
    total_items: 0,
    total_tied_up_value: 0,
    critical_count: 0,
    high_count: 0,
    redistribute_count: 0,
    liquidate_count: 0,
  });

  res.json({
    data: {
      generated_at: new Date().toISOString(),
      threshold_days: days,
      cutoff: cutoff.toISOString(),
      summary,
      items: items.slice(0, limit),
    },
  });
});

const getReservationFunnel = asyncHandler(async (req, res) => {
  const rows = await query(
    borrowPool,
    `
    SELECT status, COUNT(*) AS count
    FROM loan_reservations
    WHERE status IN ('PENDING', 'CONFIRMED', 'READY_FOR_PICKUP', 'CONVERTED_TO_LOAN', 'CANCELLED', 'EXPIRED')
      AND ($1::uuid[] IS NULL OR warehouse_id = ANY($1::uuid[]))
    GROUP BY status
    `,
    [scopeParam(req)],
  );

  const data = {
    total: rows.reduce((sum, row) => sum + number(row.count), 0),
    pending: statusCount(rows, 'PENDING'),
    confirmed: statusCount(rows, 'CONFIRMED'),
    ready_for_pickup: statusCount(rows, 'READY_FOR_PICKUP'),
    converted_to_loan: statusCount(rows, 'CONVERTED_TO_LOAN'),
    cancelled: statusCount(rows, 'CANCELLED'),
    expired: statusCount(rows, 'EXPIRED'),
    conversion_rate: 0,
  };
  data.conversion_rate = data.total ? round((data.converted_to_loan / data.total) * 100, 1) : 0;

  res.json({ data });
});

module.exports = {
  getDashboardKpis,
  getBorrowTrends,
  getBorrowReport,
  getStockFlowReport,
  getTopBooks,
  getOverdueSummary,
  getFineSummary,
  getWarehouseOptions,
  getWarehouseStockRisk,
  getWarehouseStockItems,
  getReorderSuggestions,
  getReservationFunnel,
  getAgingInventory,
  getBookTurnover,
  getCatalogSignals,
  getWeedingSuggestions,
  getForecastAccuracy,
  getLateReturnRisk,
  getReservationNoShowRisk,
  // Exported for unit tests: resolves one variant's lead time from the
  // delivery history maps built by getLeadTimeHistory().
  resolveItemLeadTime,
  // Shared with rebalancing.controller.js (same demand/lead-time model).
  parseReorderDateRanges,
  parseOptionalBudget,
  getLeadTimeHistory,
  getSeasonalIndexByVariant,
};
