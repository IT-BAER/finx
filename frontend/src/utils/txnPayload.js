/**
 * Form <-> API mapping for a transaction. Backend sides are the same for every type:
 * expense source = own account, target = vendor; income source = payer, target = own account;
 * transfer source = from, target = to. Never swap.
 */
const trim = (v) => String(v || "").trim();

/** Form state -> POST/PUT body. `misc` fills the blank counterparty (vendor or payer). */
export function buildTxnPayload(form, misc) {
  const source = trim(form.source);
  const target = trim(form.target);
  if (form.type === "transfer") {
    return { ...form, category: null, category_id: null, source, target, exclude_from_reports: false };
  }
  if (form.type === "income") {
    return { ...form, category: null, category_id: null, source: source || misc, target, exclude_from_reports: !!form.exclude_from_reports };
  }
  return { ...form, category: trim(form.category), source, target: target || misc, exclude_from_reports: !!form.exclude_from_reports };
}

/** API row -> the side/category/flag fields of the form. */
export function formFromTxn(row) {
  const isExpense = row.type === "expense";
  return {
    type: row.type || "expense",
    category_id: isExpense && row.category_id ? String(row.category_id) : "",
    category: isExpense ? row.category_name || row.category || "" : "",
    source: row.source_name || row.source || "",
    target: row.target_name || row.target || "",
    exclude_from_reports: row.type !== "transfer" && !!row.exclude_from_reports,
  };
}
