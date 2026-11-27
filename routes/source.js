const express = require("express");
const router = express.Router();
const {
  createSource,
  getSources,
  updateSource,
  updateOpeningBalance,
  deleteSource,
  updateAccount,
  updateOrder,
} = require("../controllers/sourceController");
const auth = require("../middleware/auth");
const { validateParams, validateBody } = require("../middleware/validation");
const { accountUpdateSchema, accountIdParamSchema, sourceOrderSchema } = require("../utils/accountEdit");

// All routes require authentication
router.use(auth);

// Create source
router.post("/", createSource);

// Get all sources for user
router.get("/", getSources);

// Account order (registered before the /:id routes)
router.put("/order", validateBody(sourceOrderSchema), updateOrder);

// Account metadata and current balance (owner only)
router.put("/:id/account", validateParams(accountIdParamSchema), validateBody(accountUpdateSchema), updateAccount);

// Update source
router.put("/:id", updateSource);

// Correct the opening balance (owner only)
router.put("/:id/opening-balance", updateOpeningBalance);

// Delete source
router.delete("/:id", deleteSource);

module.exports = router;
