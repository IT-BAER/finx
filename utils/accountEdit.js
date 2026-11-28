const { z } = require("zod");
const { cumulateTrend } = require("./accountLedger");

const ACCOUNT_TYPES = ["cash", "bank", "card", "savings", "loan", "other"];

// NUMERIC(14,2) holds 12 integer digits.
const money = z.number().finite().gt(-1e12).lt(1e12);

const accountUpdateSchema = z
  .object({
    is_account: z.boolean().optional(),
    account_type: z.enum(ACCOUNT_TYPES).optional(),
    include_in_net_worth: z.boolean().optional(),
    is_archived: z.boolean().optional(),
    sort_order: z.number().int().min(0).max(10000).optional(),
    current_balance: money.optional(),
  })
  .strict();

const accountIdParamSchema = z.object({
  id: z.string().regex(/^\d+$/, "ID must be a positive integer").transform(Number),
});

const sourceOrderSchema = z.object({ ids: z.array(z.number().int().positive()).max(500) }).strict();

const netWorthQuerySchema = z.object({
  months: z.coerce.number().int().min(1).max(36).default(12),
});

const round2 = (n) => Math.round(n * 100) / 100;

/** Opening balance that makes opening + net equal the user's stated current balance. */
function openingFromCurrent(current, net) {
  return round2(Number(current) - (Number(net) || 0));
}

/**
 * Month-end net worth of the requester's own included accounts; the last point is the
 * displayed net worth.
 * @param {{id:number, openingBalance:number, includeInNetWorth:boolean, isShared:boolean}[]} balances
 */
function netWorthTrend(balances, monthlyRows, months, netWorth) {
  const own = balances
    .filter((b) => !b.isShared)
    .map((b) => ({
      id: b.id,
      // A synced balance replaces opening + net, so its past months start from the implied opening.
      opening: b.isSynced ? b.syncedBalance - b.net : b.openingBalance,
      include: b.includeInNetWorth,
    }));
  const rows = monthlyRows.map((r) => ({ account_id: Number(r.account_id), month: r.month, net: Number(r.net) }));
  const values = cumulateTrend(own, rows, months);
  if (values.length > 0) values[values.length - 1] = round2(netWorth);
  return months.map((month, i) => ({ month, value: values[i] }));
}

module.exports = {
  ACCOUNT_TYPES,
  accountUpdateSchema,
  accountIdParamSchema,
  sourceOrderSchema,
  netWorthQuerySchema,
  openingFromCurrent,
  netWorthTrend,
};
