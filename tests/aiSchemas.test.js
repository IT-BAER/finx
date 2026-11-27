const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseRequestSchema, parseResponseSchema, ocrRequestSchema } = require("../utils/aiSchemas");

test("parseRequestSchema accepts minimal valid body", () => {
  const r = parseRequestSchema.safeParse({ text: "Spent 5 EUR at Coffee" });
  assert.equal(r.success, true);
});

test("parseRequestSchema rejects missing text", () => {
  const r = parseRequestSchema.safeParse({});
  assert.equal(r.success, false);
});

test("parseRequestSchema rejects text > 2000 chars", () => {
  const r = parseRequestSchema.safeParse({ text: "a".repeat(2001) });
  assert.equal(r.success, false);
});

test("parseRequestSchema strips unknown fields", () => {
  const r = parseRequestSchema.safeParse({ text: "hi", evil: "payload" });
  assert.equal(r.success, true);
  assert.equal(r.data.evil, undefined);
});

test("parseResponseSchema enforces amount + type + 80-char description", () => {
  const ok = parseResponseSchema.safeParse({
    amount: 5.5,
    type: "expense",
    description: "Coffee",
    category: null,
    source: null,
    target: null,
    date: null,
  });
  assert.equal(ok.success, true);
  const bad = parseResponseSchema.safeParse({
    amount: 5.5,
    type: "lol",
    description: "x".repeat(200),
  });
  assert.equal(bad.success, false);
});

test("parseResponseSchema passes is_receipt through (bool + string) and tolerates absence", () => {
  // Anti-hallucination flag must survive validation so the client can reject blank-image fabrications.
  const boolFalse = parseResponseSchema.safeParse({
    is_receipt: false, amount: null, type: null, description: null,
    category: null, source: null, target: null, date: null,
  });
  assert.equal(boolFalse.success, true);
  assert.equal(boolFalse.data.is_receipt, false);

  const strFalse = parseResponseSchema.safeParse({
    is_receipt: "false", amount: 10.5, type: "expense", description: "REWE",
    category: null, source: null, target: "REWE", date: null,
  });
  assert.equal(strFalse.success, true);
  assert.equal(strFalse.data.is_receipt, "false");

  const absent = parseResponseSchema.safeParse({
    amount: 5.5, type: "expense", description: "Coffee",
    category: null, source: null, target: null, date: null,
  });
  assert.equal(absent.success, true);
  assert.equal(absent.data.is_receipt, undefined);
});

test("ocrRequestSchema accepts valid jpeg with categories", () => {
  const b64 = Buffer.from("x".repeat(64)).toString("base64");
  const r = ocrRequestSchema.safeParse({ image: b64, mime: "image/jpeg", categories: ["Food"] });
  assert.equal(r.success, true);
});

test("ocrRequestSchema rejects missing image", () => {
  const r = ocrRequestSchema.safeParse({ mime: "image/jpeg" });
  assert.equal(r.success, false);
});

test("ocrRequestSchema rejects disallowed mime", () => {
  const b64 = Buffer.from("x".repeat(64)).toString("base64");
  const r = ocrRequestSchema.safeParse({ image: b64, mime: "image/gif" });
  assert.equal(r.success, false);
});

test("ocrRequestSchema defaults categories to empty array", () => {
  const b64 = Buffer.from("x".repeat(64)).toString("base64");
  const r = ocrRequestSchema.safeParse({ image: b64, mime: "image/png" });
  assert.equal(r.success, true);
  assert.deepEqual(r.data.categories, []);
});

test("parseResponseSchema reads omitted optional text fields as null (model drops constant-null keys)", () => {
  // OCR models omit `source` (prompt template value is a literal null) on real receipts.
  const r = parseResponseSchema.safeParse({
    is_receipt: true, amount: 11.36, currency: "EUR", type: "expense",
    description: "BILLA AG", category: "Lebensmittel", target: "BILLA AG", date: "2026-10-09",
  });
  assert.equal(r.success, true);
  assert.equal(r.data.source, null);
  const bare = parseResponseSchema.safeParse({ amount: 5, type: "expense" });
  assert.equal(bare.success, true);
  assert.deepEqual(
    [bare.data.description, bare.data.category, bare.data.source, bare.data.target, bare.data.date],
    [null, null, null, null, null],
  );
  assert.equal(parseResponseSchema.safeParse({ type: "expense" }).success, false);
});

test("parse and speech response schemas accept transfer with to_account", () => {
  const { speechResponseSchema } = require("../utils/aiSchemas");
  const p = parseResponseSchema.safeParse({ amount: 200, type: "transfer", source: "Giro", to_account: "Sparkonto" });
  assert.equal(p.success, true);
  assert.equal(p.data.to_account, "Sparkonto");
  assert.equal(parseResponseSchema.safeParse({ amount: 5, type: "expense" }).data.to_account, undefined);
  const s = speechResponseSchema.safeParse({ is_financial: true, intent: "transaction", amount: 50, type: "transfer", to_account: null });
  assert.equal(s.success, true);
});
