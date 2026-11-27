import { describe, it, expect } from "vitest";
import {
  sparklinePaths,
  splitAccounts,
  moveInOrder,
  archivePatch,
  balanceSeries,
} from "./accountsView";

describe("sparklinePaths", () => {
  it("returns null for fewer than two points", () => {
    expect(sparklinePaths([])).toBeNull();
    expect(sparklinePaths([5])).toBeNull();
  });

  it("maps min to the bottom and max to the top of the box", () => {
    const p = sparklinePaths([0, 10], { width: 100, height: 20, padding: 0 });
    expect(p.line).toBe("M 0,20 L 100,0");
    expect(p.area).toBe("M 0,20 L 0,20 L 100,0 L 100,20 Z");
  });

  it("draws a flat series along the bottom without dividing by zero", () => {
    const p = sparklinePaths([7, 7, 7], { width: 10, height: 10, padding: 0 });
    expect(p.line).toBe("M 0,10 L 5,10 L 10,10");
  });
});

describe("splitAccounts", () => {
  const rows = [
    { id: 1, name: "Checking", sortOrder: 1, isShared: false, isArchived: false },
    { id: 2, name: "cash", sortOrder: 0, isShared: false, isArchived: false },
    { id: 3, name: "Old", sortOrder: 2, isShared: false, isArchived: true },
    { id: 4, name: "Joint", sortOrder: 0, isShared: true, isArchived: false, ownerUserId: 9 },
    { id: 5, name: "Gone", sortOrder: 0, isShared: true, isArchived: true, ownerUserId: 9 },
  ];

  it("splits own active by sort order then name, shared, and archived", () => {
    const s = splitAccounts(rows);
    expect(s.active.map((a) => a.id)).toEqual([2, 1]);
    expect(s.shared.map((a) => a.id)).toEqual([4]);
    expect(s.archived.map((a) => a.id)).toEqual([3, 5]);
  });

  it("breaks sort order ties by lowercase name", () => {
    const s = splitAccounts([
      { id: 1, name: "b", sortOrder: 0 },
      { id: 2, name: "A", sortOrder: 0 },
    ]);
    expect(s.active.map((a) => a.id)).toEqual([2, 1]);
  });
});

describe("moveInOrder", () => {
  it("moves an id up and down and ignores moves past the ends", () => {
    expect(moveInOrder([1, 2, 3], 1, -1)).toEqual([2, 1, 3]);
    expect(moveInOrder([1, 2, 3], 1, 1)).toEqual([1, 3, 2]);
    expect(moveInOrder([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moveInOrder([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });
});

describe("archivePatch", () => {
  it("archiving at zero balance also clears include without asking", () => {
    expect(archivePatch({ balance: 0 }, true)).toEqual({ ask: false, patch: { is_archived: true, include_in_net_worth: false } });
  });

  it("archiving at a non-zero balance asks first", () => {
    expect(archivePatch({ balance: 12.5 }, true)).toEqual({ ask: true, patch: null });
  });

  it("applies the keep answer", () => {
    expect(archivePatch({ balance: 12.5 }, true, true)).toEqual({ ask: false, patch: { is_archived: true } });
    expect(archivePatch({ balance: -3 }, true, false)).toEqual({ ask: false, patch: { is_archived: true, include_in_net_worth: false } });
  });

  it("unarchiving only clears the flag", () => {
    expect(archivePatch({ balance: 5 }, false)).toEqual({ ask: false, patch: { is_archived: false } });
  });
});

describe("balanceSeries", () => {
  const ends = [new Date(2026, 0, 31, 23, 59, 59), new Date(2026, 1, 28, 23, 59, 59)];
  const txns = [
    { date: "2026-01-05", type: "expense", amount: "10", source_name: "Checking", target_name: "Shop" },
    { date: "2026-01-20", type: "income", amount: "100", source_name: "Employer", target_name: " checking " },
    { date: "2026-02-02", type: "transfer", amount: "30", source_name: "Checking", target_name: "Savings" },
    { date: "2026-03-01", type: "expense", amount: "99", source_name: "Checking", target_name: "Later" },
  ];
  const accounts = [
    { id: 1, name: "Checking", openingBalance: 50 },
    { id: 2, name: "Savings", openingBalance: 0 },
  ];

  it("cumulates opening plus account delta up to each bucket end", () => {
    const s = balanceSeries(txns, accounts, ends);
    expect(s).toEqual([
      { id: 1, name: "Checking", series: [140, 110] },
      { id: 2, name: "Savings", series: [0, 30] },
    ]);
  });

  it("skips incomes when income tracking is off", () => {
    const s = balanceSeries(txns, accounts, ends, { skipIncome: true });
    expect(s[0].series).toEqual([40, 10]);
  });
});
