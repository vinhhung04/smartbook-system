const { prisma } = require("../lib/prisma");
const { findAuthenticatedSupplier } = require("./supplier-portal.controller");
const quotes = require("../services/supplier-quote.service");

function handle(label, fn) {
  return async (req, res) => {
    try {
      return await fn(req, res);
    } catch (error) {
      if (error?.statusCode) return res.status(error.statusCode).json({ message: error.message });
      console.error(`${label} error:`, error?.message || error);
      return res.status(500).json({ message: "Internal server error" });
    }
  };
}

// Supplier account: own quotes only.
const listOwn = handle("listSupplierQuotes", async (req, res) => {
  const supplier = await findAuthenticatedSupplier(req);
  return res.json({ data: await quotes.listSupplierQuotes(prisma, supplier.id) });
});

const upsertOwn = handle("upsertSupplierQuote", async (req, res) => {
  const supplier = await findAuthenticatedSupplier(req);
  return res.json({ data: await quotes.upsertSupplierQuote(prisma, supplier.id, req.body) });
});

const deleteOwn = handle("deleteSupplierQuote", async (req, res) => {
  const supplier = await findAuthenticatedSupplier(req);
  await quotes.deleteSupplierQuote(prisma, supplier.id, req.params.variantId);
  return res.json({ message: "Đã xóa báo giá" });
});

const searchVariants = handle("searchQuotableVariants", async (req, res) => {
  await findAuthenticatedSupplier(req);
  return res.json({ data: await quotes.searchQuotableVariants(prisma, req.query.q) });
});

// SmartBook staff: compare every supplier's quote for the given variants.
const compare = handle("compareSupplierQuotes", async (req, res) => {
  const ids = String(req.query.variant_ids || "").split(",");
  return res.json({ data: await quotes.listQuotesForVariants(prisma, ids) });
});

module.exports = { listOwn, upsertOwn, deleteOwn, searchVariants, compare };
