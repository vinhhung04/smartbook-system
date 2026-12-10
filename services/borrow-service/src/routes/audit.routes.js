const express = require('express');
const { prisma } = require('../lib/prisma');
const { authorizeBorrowAdminRead } = require('../middlewares/auth.middleware');
const { parseReportFilters } = require('../lib/list-query');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const router = express.Router();

router.get('/', authorizeBorrowAdminRead, async (req, res) => {
  try {
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(100, Math.max(1, Number(req.query.pageSize) || 20));
    const skip = (page - 1) * pageSize;

    const report = parseReportFilters({ from: req.query.from, to: req.query.to });
    if (!report) return res.status(400).json({ message: 'Bộ lọc ngày không hợp lệ' });
    if (req.query.actor_user_id && !UUID.test(String(req.query.actor_user_id))) {
      return res.status(400).json({ message: 'Người thực hiện không hợp lệ' });
    }

    const where = {};
    if (report.date) where.created_at = report.date;
    if (req.query.entity_type) where.entity_type = String(req.query.entity_type);
    if (req.query.action_name) where.action_name = { contains: String(req.query.action_name), mode: 'insensitive' };
    if (req.query.actor_user_id) where.actor_user_id = String(req.query.actor_user_id).toLowerCase();

    const [items, total] = await Promise.all([
      prisma.borrow_audit_logs.findMany({
        where,
        orderBy: { created_at: 'desc' },
        skip,
        take: pageSize,
      }),
      prisma.borrow_audit_logs.count({ where }),
    ]);

    return res.json({
      data: items,
      meta: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) || 1 },
    });
  } catch (error) {
    console.error('audit logs error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
