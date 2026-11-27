import { describe, it, expect } from "vitest";
import fixtures from "./__fixtures__/ledger-fixtures.json";
import { countsAsIncome, countsAsExpense, signedNet, accountDelta, sumIncome, sumExpense, amountSign } from "./txnInclusion";

describe("accountDelta (shared fixture)", () => {
  for (const c of fixtures.deltaCases) {
    it(c.name, () => {
      expect(accountDelta(c.txn, c.account)).toBe(c.delta);
    });
  }

  it("ledger balances match the fixture", () => {
    const { accounts, txns, balances } = fixtures.ledger;
    for (const a of accounts) {
      const net = txns.reduce((s, t) => s + accountDelta(t, a.name), 0);
      expect(a.opening + net).toBe(balances[a.name]);
    }
  });
});

describe("inclusion rule", () => {
  it("ledger totals skip transfers and excluded rows", () => {
    const { txns, totals } = fixtures.ledger;
    expect(sumIncome(txns)).toBe(totals.income);
    expect(sumExpense(txns)).toBe(totals.expense);
    expect(txns.reduce((s, t) => s + signedNet(t), 0)).toBe(totals.income - totals.expense);
  });

  it("classifies each type", () => {
    expect(countsAsIncome({ type: "income" })).toBe(true);
    expect(countsAsExpense({ type: "income" })).toBe(false);
    expect(countsAsExpense({ type: "expense" })).toBe(true);
    expect(countsAsIncome({ type: "transfer" })).toBe(false);
    expect(countsAsExpense({ type: "transfer" })).toBe(false);
    expect(countsAsExpense({ type: "expense", exclude_from_reports: true })).toBe(false);
    expect(countsAsIncome({ type: "income", exclude_from_reports: true })).toBe(false);
    expect(countsAsExpense(null)).toBe(false);
  });

  it("signedNet is +income, -expense, 0 otherwise; amounts may be strings", () => {
    expect(signedNet({ type: "income", amount: "12.5" })).toBe(12.5);
    expect(signedNet({ type: "expense", amount: 3 })).toBe(-3);
    expect(signedNet({ type: "transfer", amount: 100 })).toBe(0);
    expect(signedNet({ type: "expense", amount: 9, exclude_from_reports: true })).toBe(0);
  });
});

describe("amountSign", () => {
  it("is + for income, - for expense, none for a transfer (excluded rows keep their sign)", () => {
    expect(amountSign({ type: "income" })).toBe("+");
    expect(amountSign({ type: "expense", exclude_from_reports: true })).toBe("-");
    expect(amountSign({ type: "transfer" })).toBe("");
  });
});

describe("ledger_only rows", () => {
  const row = { type: "expense", amount: "30.00", source_name: "Joint", ledger_only: true };
  it("count in no report sum", () => {
    expect(countsAsExpense(row)).toBe(false);
    expect(countsAsIncome({ ...row, type: "income" })).toBe(false);
    expect(sumExpense([row, { ...row, ledger_only: false }, { ...row, ledger_only: undefined }])).toBe(60);
    expect(signedNet(row)).toBe(0);
  });
  it("still move the account balance", () => {
    expect(accountDelta(row, "Joint")).toBe(-30);
  });
});
