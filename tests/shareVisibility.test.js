const { test } = require("node:test");
const assert = require("node:assert/strict");
const { parseShareFilterIds, buildShareVisibilityClause, isLedgerOnly } = require("../utils/shareVisibility");

test("parseShareFilterIds: missing, empty, malformed or non-array filter = no filter", () => {
  assert.equal(parseShareFilterIds(null), null);
  assert.equal(parseShareFilterIds(""), null);
  assert.equal(parseShareFilterIds("[]"), null);
  assert.equal(parseShareFilterIds("{bad"), null);
  assert.equal(parseShareFilterIds('{"a":1}'), null);
});

test("parseShareFilterIds keeps integer ids from numbers and numeric strings", () => {
  assert.deepEqual(parseShareFilterIds('[3, "7", " 9 ", 1.5, 99999999999]'), [3, 7, 9]);
});

test("parseShareFilterIds: a filter without numeric ids admits nothing", () => {
  assert.deepEqual(parseShareFilterIds('["Joint"]'), []);
});

test("clause: requester always visible, unfiltered owners as one int array", () => {
  const r = buildShareVisibilityClause(
    [{ owner_user_id: 5, source_filter: null }, { owner_user_id: 6, source_filter: "[]" }],
    3,
    { requesterIndex: 1 },
  );
  assert.ok(r.clause.includes("t.user_id = $1"));
  assert.ok(r.clause.includes("t.user_id = ANY($3::int[])"));
  assert.deepEqual(r.values, [[5, 6]]);
  assert.equal(r.nextIndex, 4);
});

test("clause: filtered owner matches source/target id or income/transfer target name of an allowed source", () => {
  const r = buildShareVisibilityClause([{ owner_user_id: 8, source_filter: "[11, 12]" }], 2, { requesterIndex: 1 });
  assert.deepEqual(r.values, [[], 8, [11, 12]]);
  assert.equal(r.nextIndex, 5);
  assert.ok(r.clause.includes("t.user_id = $3"));
  assert.ok(r.clause.includes("t.source_id = ANY($4::int[])"));
  assert.ok(r.clause.includes("t.target_id = ANY($4::int[])"));
  assert.ok(r.clause.includes("t.type IN ('income', 'transfer')"));
  assert.ok(r.clause.includes("LOWER(TRIM(tg.name))"));
  assert.ok(r.clause.includes("so.user_id = $3 AND so.id = ANY($4::int[])"));
});

test("clause: requester's own perm row and duplicate owners are ignored, last row wins", () => {
  const r = buildShareVisibilityClause(
    [
      { owner_user_id: 1, source_filter: null },
      { owner_user_id: 4, source_filter: "[2]" },
      { owner_user_id: 4, source_filter: null },
    ],
    2,
    { requesterIndex: 1, requesterId: 1 },
  );
  assert.deepEqual(r.values, [[4]]);
});

test("clause honours a custom transaction alias", () => {
  const r = buildShareVisibilityClause([{ owner_user_id: 8, source_filter: "[1]" }], 2, { requesterIndex: 1, t: "x", tg: "xt" });
  assert.ok(!/\bt\./.test(r.clause));
  assert.ok(r.clause.includes("x.user_id = $1"));
  assert.ok(r.clause.includes("LOWER(TRIM(xt.name))"));
});

test("isLedgerOnly: own rows and share-visible rows are false, the rest true", () => {
  assert.equal(isLedgerOnly({ user_id: 1, share_visible: true }, 1), false);
  assert.equal(isLedgerOnly({ user_id: 1, share_visible: false }, "1"), false);
  assert.equal(isLedgerOnly({ user_id: 2, share_visible: true }, 1), false);
  assert.equal(isLedgerOnly({ user_id: 2, share_visible: false }, 1), true);
  assert.equal(isLedgerOnly({ user_id: 2 }, 1), true);
});
