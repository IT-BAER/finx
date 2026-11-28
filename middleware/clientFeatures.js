/**
 * Clients announce what they understand in X-FinX-Features (comma list). A client without
 * "transfers" (app <= 2.6, a stale web bundle) never receives transfer rows, because it would
 * render them as expenses and its edit forms would save them back as income.
 */
const HEADER = "x-finx-features";
const TOKEN = /^[a-z0-9_-]{1,32}$/;

function parseFeatures(raw) {
  const out = new Set();
  if (typeof raw !== "string") return out;
  for (const part of raw.split(",").slice(0, 20)) {
    const t = part.trim().toLowerCase();
    if (TOKEN.test(t)) out.add(t);
  }
  return out;
}

function clientFeatures(req, _res, next) {
  req.clientFeatures = parseFeatures(req.headers[HEADER]);
  next();
}

function hidesTransfers(req) {
  return !(req && req.clientFeatures instanceof Set && req.clientFeatures.has("transfers"));
}

/** SQL suffix for row queries; "" when the client understands transfers. */
function transferVisibilityClause(req, alias = "t") {
  const a = alias ? `${alias}.` : "";
  return hidesTransfers(req) ? ` AND ${a}type <> 'transfer'` : "";
}

module.exports = { HEADER, parseFeatures, clientFeatures, hidesTransfers, transferVisibilityClause };
