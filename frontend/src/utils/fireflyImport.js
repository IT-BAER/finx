const TYPES = { withdrawal: "expense", deposit: "income", transfer: "transfer", expense: "expense", income: "income" };

/** Firefly III (or native FinX) type -> FinX type; unknown types keep the legacy income fallback. */
export const mapFireflyType = (type) => TYPES[String(type || "").trim().toLowerCase()] || "income";

/** One Firefly CSV row -> POST /transactions body, or null when the date is missing/invalid. */
export function mapFireflyRow(t) {
  if (!t.date) return null;
  const date = new Date(t.date);
  if (isNaN(date.getTime())) return null;
  const type = mapFireflyType(t.type);
  return {
    date: date.toISOString().split("T")[0],
    description: t.description,
    amount: Math.abs(parseFloat(t.amount)),
    type,
    category: type === "transfer" ? null : t.category,
    source: t.source_name,
    target: t.destination_name,
  };
}
