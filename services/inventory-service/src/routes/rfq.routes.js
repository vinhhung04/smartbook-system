const express = require("express");
const { authorizeManagerDecision, authorizeManagerRead } = require("../middlewares/auth.middleware");
const rfqs = require("../controllers/rfq.controller");

const router = express.Router();
const canRead = authorizeManagerRead(["inventory.purchase.read", "inventory.purchase.write"]);
const canWrite = authorizeManagerDecision(["inventory.purchase.write"]);

router.get("/", canRead, rfqs.list);
router.post("/", canWrite, rfqs.create);
router.get("/:id", canRead, rfqs.get);
router.post("/:id/award", canWrite, rfqs.award);
router.post("/:id/cancel", canWrite, rfqs.cancel);
router.patch("/:id/deadline", canWrite, rfqs.extend);

module.exports = router;
