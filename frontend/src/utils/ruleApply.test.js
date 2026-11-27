import { describe, it, expect } from "vitest";
import { chunkIds, filterRules, BULK_CHUNK } from "./ruleApply";

describe("chunkIds", () => {
  it("splits into chunks of at most 500", () => {
    const ids = Array.from({ length: 1201 }, (_, i) => i + 1);
    const chunks = chunkIds(ids);
    expect(BULK_CHUNK).toBe(500);
    expect(chunks.map((c) => c.length)).toEqual([500, 500, 201]);
    expect(chunks.flat()).toEqual(ids);
  });

  it("returns no chunks for an empty list and honours a custom size", () => {
    expect(chunkIds([])).toEqual([]);
    expect(chunkIds([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
  });
});

describe("filterRules", () => {
  const rules = [
    { merchant_normalized: "rewe", category_id: 1 },
    { merchant_normalized: "shell", category_id: 2 },
    { merchant_normalized: "aldi", category_id: null },
  ];
  const names = new Map([[1, "Groceries"], [2, "Car"]]);

  it("matches keyword or category name, case-insensitive", () => {
    expect(filterRules(rules, "RE", names).map((r) => r.merchant_normalized)).toEqual(["rewe"]);
    expect(filterRules(rules, "car", names).map((r) => r.merchant_normalized)).toEqual(["shell"]);
  });

  it("returns all rules for a blank query", () => {
    expect(filterRules(rules, "  ", names)).toHaveLength(3);
  });
});
