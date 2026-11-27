/** Port of APP MerchantMatcher.normalize + findRule; pinned by tests/fixtures/matcher-vectors.json. */
const MAX_LEN = 100;
const LEGAL_SUFFIXES = new Set([
  "gmbh", "ag", "ug", "kg", "ohg", "ltd", "limited", "llc", "inc",
  "incorporated", "corp", "corporation", "co", "company", "plc",
  "spa", "srl", "sa", "sas", "sarl", "bv", "nv", "oy", "ab", "as",
  "se", "sociedade", "sociedad", "soc",
]);
// Java \b counts every letter/digit (umlauts included) as a word char; JS \b is ASCII-only.
// \w itself stays ASCII in both, so the "*x" and "#x" patterns keep plain \w.
const B = String.raw`(?<![\p{L}\p{N}_])`;
const E = String.raw`(?![\p{L}\p{N}_])`;
const word = (w) => new RegExp(`${B}${w}${E}`, "giu");
const NOISE_PATTERNS = [
  /\*+\w+/g, /#\w+/g, new RegExp(B + String.raw`\d{4,}` + E, "gu"),
  word("pos"), word("mktplc"), word("mkt"), word("amzn"), word("sumup"),
  word("visa"), word("mastercard"), word("paypal"),
];

function normalize(raw) {
  if (raw == null || String(raw).trim() === "") return "";
  let s = String(raw).toLowerCase();
  for (const p of NOISE_PATTERNS) s = s.replace(p, "");
  const tokens = s.split(/[\s&.,/]+/).filter((t) => t.trim() !== "");
  while (tokens.length > 0 && LEGAL_SUFFIXES.has(tokens[tokens.length - 1])) tokens.pop();
  return tokens.join(" ").trim().slice(0, MAX_LEN).trim();
}

/** Exact key first, else the longest rule keyword contained in the haystack (first wins on ties). */
function findRule(key, haystack, rules) {
  if (key && key.trim() !== "") {
    const exact = rules.find((r) => r.merchant_normalized === key);
    if (exact) return exact;
  }
  const text = String(haystack == null ? "" : haystack).toLowerCase();
  let best = null;
  for (const r of rules) {
    const k = r.merchant_normalized;
    if (!k || k.trim() === "" || !text.includes(k)) continue;
    if (best === null || k.length > best.merchant_normalized.length) best = r;
  }
  return best;
}

/** Counterparty of a row: expense -> target name, income -> source name, transfer -> none. */
function counterpartyOf(row) {
  if (row.type === "expense") return row.target_name || "";
  if (row.type === "income") return row.source_name || "";
  return "";
}

module.exports = { MAX_LEN, normalize, findRule, counterpartyOf };
