/**
 * Write rules for the transfer type (spec 4.1). A transfer moves money between two own
 * accounts: both sides required and different, never a category, never excluded.
 */
const norm = (s) => (s == null ? "" : String(s).trim().toLowerCase());

function isTransfer(type) {
  return norm(type) === "transfer";
}

/** null when valid, else {status, code, error} for a 400 response. */
function validateTransfer({ type, source, target } = {}) {
  if (!isTransfer(type)) return null;
  const from = norm(source);
  const to = norm(target);
  if (!from || !to) {
    return { status: 400, code: "TRANSFER_ACCOUNTS_REQUIRED", error: "A transfer needs a from and a to account" };
  }
  if (from === to) {
    return { status: 400, code: "TRANSFER_SAME_ACCOUNT", error: "A transfer needs two different accounts" };
  }
  return null;
}

/**
 * A client without the "transfers" feature never writes a transfer row, neither by creating
 * one nor by editing a stored one (it would save it back as income/expense).
 */
function transferWriteConflict({ hidesTransfers, storedType, newType }) {
  if (!hidesTransfers) return null;
  if (isTransfer(storedType) || isTransfer(newType)) {
    return { status: 409, code: "TRANSFER_REQUIRES_UPDATE", error: "Update the app to edit transfers" };
  }
  return null;
}

/** Category and exclude flag as stored: a transfer has neither. */
function reportFields({ type, categoryId, excludeFromReports }) {
  if (isTransfer(type)) return { categoryId: null, excludeFromReports: false };
  return { categoryId, excludeFromReports };
}

/** Which side of a row is an own account: expense -> source, income -> target, transfer -> both. */
function accountSides(type) {
  const t = norm(type);
  return {
    source: t === "expense" || t === "transfer",
    target: t === "income" || t === "transfer",
  };
}

module.exports = { isTransfer, validateTransfer, transferWriteConflict, reportFields, accountSides };
