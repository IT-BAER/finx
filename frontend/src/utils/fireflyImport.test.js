import { describe, it, expect } from "vitest";
import { mapFireflyType, mapFireflyRow } from "./fireflyImport";

describe("mapFireflyType", () => {
  it("maps the three Firefly types", () => {
    expect(mapFireflyType("Withdrawal")).toBe("expense");
    expect(mapFireflyType("Deposit")).toBe("income");
    expect(mapFireflyType("Transfer")).toBe("transfer");
  });
  it("is case-insensitive and keeps the legacy income fallback", () => {
    expect(mapFireflyType(" transfer ")).toBe("transfer");
    expect(mapFireflyType("Opening balance")).toBe("income");
    expect(mapFireflyType("expense")).toBe("expense");
  });
});

describe("mapFireflyRow", () => {
  const base = { date: "2025-07-31T10:11:59+02:00", description: "x", amount: "-100.5", category: "Food", source_name: "Checking", destination_name: "Savings" };
  it("maps a transfer with both accounts and no category", () => {
    expect(mapFireflyRow({ ...base, type: "Transfer" })).toEqual({
      date: "2025-07-31", description: "x", amount: 100.5, type: "transfer", category: null, source: "Checking", target: "Savings",
    });
  });
  it("maps a deposit as payer -> own account (source = revenue account, target = asset account)", () => {
    expect(mapFireflyRow({ ...base, type: "Deposit", source_name: "ACME", destination_name: "Checking" })).toMatchObject({
      type: "income", source: "ACME", target: "Checking",
    });
  });
  it("keeps the category for a withdrawal", () => {
    expect(mapFireflyRow({ ...base, type: "Withdrawal" })).toMatchObject({ type: "expense", category: "Food" });
  });
  it("returns null for an invalid or missing date", () => {
    expect(mapFireflyRow({ ...base, date: "nope", type: "Deposit" })).toBeNull();
    expect(mapFireflyRow({ ...base, date: "", type: "Deposit" })).toBeNull();
  });
});
