import { describe, it, expect } from "vitest";
import { matchesAccountFilter } from "./accountFilter";

const ids = new Set(["7"]);
const names = new Set(["checking"]);

describe("matchesAccountFilter", () => {
  it("expense matches on its source id", () => {
    expect(matchesAccountFilter({ type: "expense", source_id: 7 }, ids, names)).toBe(true);
    expect(matchesAccountFilter({ type: "expense", source_id: 8, target_name: "Checking" }, ids, names)).toBe(false);
  });
  it("income matches on its target (own account) name, never on the payer source", () => {
    expect(matchesAccountFilter({ type: "income", source_id: 9, target_name: " Checking " }, ids, names)).toBe(true);
    expect(matchesAccountFilter({ type: "income", source_id: 7, target_name: "Savings" }, ids, names)).toBe(false);
  });
  it("transfer matches on either side", () => {
    expect(matchesAccountFilter({ type: "transfer", source_id: 7, target_name: "Savings" }, ids, names)).toBe(true);
    expect(matchesAccountFilter({ type: "transfer", source_id: 3, target_name: "checking" }, ids, names)).toBe(true);
    expect(matchesAccountFilter({ type: "transfer", source_id: 3, target_name: "Savings" }, ids, names)).toBe(false);
  });
});
