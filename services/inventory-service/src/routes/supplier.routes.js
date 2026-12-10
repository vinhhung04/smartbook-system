const express = require('express');
const { authorizeManagerDecision, authorizeManagerRead } = require('../middlewares/auth.middleware');
const { prisma } = require('../lib/prisma');
const { compare: compareSupplierQuotes } = require('../controllers/supplier-quote.controller');
const router = express.Router();

router.get('/quotes', authorizeManagerRead(['inventory.supplier.read', 'inventory.purchase.read']), compareSupplierQuotes);

router.get('/', authorizeManagerRead(['inventory.supplier.read', 'inventory.purchase.read']), async (req, res) => {
  try {
    const suppliers = await prisma.suppliers.findMany({
      orderBy: { created_at: 'desc' },
      include: { _count: { select: { purchase_orders: true, supplier_variants: true } } },
    });
    return res.json(suppliers);
  } catch (error) {
    console.error('getSuppliers error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.post('/', authorizeManagerDecision(['inventory.supplier.write']), async (req, res) => {
  try {
    const { code, name, contact_name, phone, email, address, tax_code } = req.body;
    if (!name) return res.status(400).json({ message: 'Thiếu tên (name)' });

    const supplier = await prisma.suppliers.create({
      data: {
        code: code ? code.toUpperCase().trim() : null,
        name: name.trim(),
        contact_name: contact_name || null,
        phone: phone || null,
        email: email || null,
        address: address || null,
        tax_code: tax_code || null,
      },
    });
    return res.status(201).json(supplier);
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ message: 'Tên, mã hoặc email nhà cung cấp đã tồn tại' });
    console.error('createSupplier error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.patch('/:id', authorizeManagerDecision(['inventory.supplier.write']), async (req, res) => {
  try {
    const { id } = req.params;
    const allowed = ['name', 'contact_name', 'phone', 'email', 'address', 'tax_code', 'status'];
    const data = {};
    for (const key of allowed) {
      if (req.body[key] !== undefined) data[key] = req.body[key];
    }
    if (data.status !== undefined && !['ACTIVE', 'INACTIVE'].includes(data.status)) {
      return res.status(400).json({ message: 'Trạng thái nhà cung cấp không hợp lệ' });
    }
    data.updated_at = new Date();

    const supplier = await prisma.suppliers.update({ where: { id }, data });
    return res.json(supplier);
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ message: 'Không tìm thấy nhà cung cấp' });
    if (error.code === 'P2002') return res.status(409).json({ message: 'Tên, mã hoặc email nhà cung cấp đã tồn tại' });
    console.error('updateSupplier error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

router.delete('/:id', authorizeManagerDecision(['inventory.supplier.write']), async (req, res) => {
  try {
    await prisma.suppliers.delete({ where: { id: req.params.id } });
    return res.json({ message: 'Đã xóa nhà cung cấp' });
  } catch (error) {
    if (error.code === 'P2025') return res.status(404).json({ message: 'Không tìm thấy nhà cung cấp' });
    // Purchase orders, invoices, returns… still point at this supplier.
    if (error.code === 'P2003') {
      return res.status(409).json({ message: 'Nhà cung cấp đã có giao dịch (đơn mua, hóa đơn…) nên không xóa được. Hãy chuyển sang "Ngừng hợp tác".', code: 'SUPPLIER_IN_USE' });
    }
    console.error('deleteSupplier error:', error);
    return res.status(500).json({ message: 'Internal server error' });
  }
});

module.exports = router;
