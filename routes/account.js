const express = require("express");
const auth = require("../middleware/auth");
const db = require("../config/db");
const { buildBalancesQuery, rowToBalance, sumTotal } = require("../utils/accountBalance");
const { DELTA_SQL, TOUCH_SQL, lastMonths } = require("../utils/accountLedger");
const { netWorthQuerySchema, netWorthTrend } = require("../utils/accountEdit");

const router = express.Router();

router.use(auth);

// Monthly net per own account over the shared-account ledger (member rows included).
const MONTHLY_NETS_SQL = `
  WITH sc AS (SELECT * FROM finx_ledger_scope($1))
  SELECT sc.account_id, to_char(t.date, 'YYYY-MM') AS month, SUM(${DELTA_SQL}) AS net
  FROM sc
  JOIN transactions t ON t.user_id = sc.member_id
  LEFT JOIN sources ts ON ts.id = t.source_id
  LEFT JOIN targets tt ON tt.id = t.target_id
  WHERE ${TOUCH_SQL} AND sc.owner_id = $1
  GROUP BY sc.account_id, month`;

// Net worth (own accounts with include_in_net_worth) and its month-end trend.
// Currency-blind: sources carry no currency. No synced_balance column in this repo.
router.get("/net-worth", async (req, res) => {
  const parsed = netWorthQuerySchema.safeParse(req.query);
  if (!parsed.success) {
    return res.status(400).json({ success: false, message: "months must be an integer 1..36" });
  }
  try {
    const { text, values } = buildBalancesQuery(req.user.id, { withSynced: false });
    const [balRes, monthRes] = await Promise.all([
      db.query(text, values),
      db.query(MONTHLY_NETS_SQL, [req.user.id]),
    ]);
    const balances = balRes.rows.map(rowToBalance);
    const netWorth = Math.round(sumTotal(balances) * 100) / 100;
    const trend = netWorthTrend(balances, monthRes.rows, lastMonths(parsed.data.months), netWorth);
    res.json({ netWorth, trend, currencyBlind: true });
  } catch (err) {
    console.error("Get net worth error:", err.message);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
