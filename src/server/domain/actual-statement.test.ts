import { describe, expect, it } from "vitest";
import type { CashStatement } from "@/server/services/finance";
import { actualStatement } from "./actual-statement";

const cash = {
  asOf: "2026-12-14",
  accounts: [
    {
      fund: "rent",
      closingPaisa: 50_000,
      moneyIn: [
        { key: "paid-rent", label: "Students paid · Rent", paisa: 100_000 },
        { key: "from-meal", label: "Credit from Meal", paisa: 5_000 },
      ],
      moneyOut: [{ key: "exp-Salary", label: "Salary", paisa: 30_000 }],
    },
    {
      fund: "meal",
      closingPaisa: 20_000,
      moneyIn: [{ key: "paid-meal", label: "Students paid · Meal", paisa: 40_000 }],
      moneyOut: [
        { key: "exp-Salary", label: "Salary", paisa: 10_000 },
        { key: "to-rent", label: "Credit to Rent & advance", paisa: 5_000 },
      ],
    },
    { fund: "service", closingPaisa: 0, moneyIn: [], moneyOut: [] },
  ],
  wallets: [
    { id: "w1", name: "Cash in hand", method: "cash", closingPaisa: 60_000 },
    { id: "w2", name: "bKash", method: "bkash", closingPaisa: 0 },
  ],
  waste: { closingPaisa: 500 },
  stakeholders: { closingPaisa: 9_500 },
} as unknown as CashStatement;

describe("actual income statement (all accounts)", () => {
  it("adds lines of the same name, leaves out credit moved between accounts, and balances", () => {
    const st = actualStatement(cash, [
      { id: "a", name: "Nayan", shareBp: 5000, paisa: 50_000 },
      { id: "b", name: "X", shareBp: 5000, paisa: 50_000 },
    ]);
    expect(st.moneyIn.map((l) => [l.label, l.paisa])).toEqual([
      ["Students paid · Rent", 100_000],
      ["Students paid · Meal", 40_000],
    ]);
    expect(st.moneyOut.map((l) => [l.label, l.paisa])).toEqual([["Salary", 40_000]]);
    expect(st.net).toBe(100_000);
    expect(st.totalShared).toBe(st.net);
    expect(st.shareRows[0].note).toBe("50%");
    expect(st.keptIn.map((r) => r.label)).toEqual(["Cash in hand", "Waste", "With stakeholders"]);
    expect(st.totalByAccount).toBe(70_000);
    expect(st.totalKeptIn).toBe(70_000);
  });
});
