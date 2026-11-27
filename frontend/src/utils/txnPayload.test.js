import { describe, it, expect } from "vitest";
import { buildTxnPayload, formFromTxn } from "./txnPayload";

const base = { date: "2026-11-27", amount: "10", description: "d", category: " Food ", source: " Checking ", target: " REWE ", exclude_from_reports: true };

describe("buildTxnPayload", () => {
  it("expense: source = own account, target = vendor (Misc when blank)", () => {
    expect(buildTxnPayload({ ...base, type: "expense" }, "Misc")).toMatchObject({ type: "expense", category: "Food", source: "Checking", target: "REWE", exclude_from_reports: true });
    expect(buildTxnPayload({ ...base, type: "expense", target: "" }, "Misc").target).toBe("Misc");
  });

  it("income: source = payer (Misc when blank), target = own account, no category, never swapped", () => {
    const p = buildTxnPayload({ ...base, type: "income", source: "ACME", target: "Checking" }, "Misc");
    expect(p).toMatchObject({ type: "income", category: null, category_id: null, source: "ACME", target: "Checking", exclude_from_reports: true });
    expect(buildTxnPayload({ ...base, type: "income", source: "", target: "Checking" }, "Misc").source).toBe("Misc");
  });

  it("transfer: source = from, target = to, no category, never excluded", () => {
    expect(buildTxnPayload({ ...base, type: "transfer" }, "Misc")).toMatchObject({ type: "transfer", category: null, category_id: null, source: "Checking", target: "REWE", exclude_from_reports: false });
  });
});

describe("formFromTxn", () => {
  it("maps backend sides 1:1 for every type", () => {
    for (const type of ["expense", "income", "transfer"]) {
      const f = formFromTxn({ type, source_name: "S", target_name: "T", category_name: "Food", category_id: 3 });
      expect(f.source).toBe("S");
      expect(f.target).toBe("T");
      expect(f.category).toBe(type === "expense" ? "Food" : "");
      expect(f.category_id).toBe(type === "expense" ? "3" : "");
    }
  });

  it("keeps the exclude flag only for income/expense", () => {
    expect(formFromTxn({ type: "expense", exclude_from_reports: true }).exclude_from_reports).toBe(true);
    expect(formFromTxn({ type: "transfer", exclude_from_reports: true }).exclude_from_reports).toBe(false);
  });

  it("round-trips an income through the payload", () => {
    const row = { type: "income", source_name: "ACME", target_name: "Checking", amount: 5, date: "2026-01-01" };
    const p = buildTxnPayload({ ...formFromTxn(row), amount: "5", date: "2026-01-01" }, "Misc");
    expect([p.source, p.target]).toEqual(["ACME", "Checking"]);
  });
});
