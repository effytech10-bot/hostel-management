import { describe, expect, it } from "vitest";
import { monthBreakdown, type MonthLedgerLine } from "./month-status";

const tk = (t: number) => t * 100;
const charge = (head: MonthLedgerLine["head"], period: string, t: number, sourceType = "token"): MonthLedgerLine => ({
  head,
  period,
  sourceType,
  debitPaisa: t > 0 ? tk(t) : 0,
  creditPaisa: t < 0 ? tk(-t) : 0,
});
const pay = (head: MonthLedgerLine["head"], period: string, t: number): MonthLedgerLine => ({
  head,
  period,
  sourceType: "payment",
  debitPaisa: 0,
  creditPaisa: tk(t),
});

describe("month by month", () => {
  it("rent 5,000 a month, 12,000 paid on the December token: Dec paid, Jan paid ahead, Feb 2,000 of 5,000", () => {
    const b = monthBreakdown(
      [charge("rent", "2026-12", 5000), pay("rent", "2026-12", 5000), pay("credit", "2026-12", 7000)],
      { nextPeriod: "2027-01", rates: { rentPaisa: tk(5000), mealDepositPaisa: tk(3800) } },
    );
    expect(b.rows.map((r) => [r.period, r.ahead, r.cells.rent?.paidPaisa, r.cells.rent?.state])).toEqual([
      ["2027-02", true, tk(2000), "ahead_partial"],
      ["2027-01", true, tk(5000), "ahead"],
      ["2026-12", false, tk(5000), "paid"],
    ]);
    expect(b.extraPaisa.rent).toBe(tk(7000));
    expect(b.paidUpTo.rent).toBe("2027-01");
    expect(b.duePaisa.rent).toBe(0);
  });

  it("Hamim: meal extra 10,695 covers the next deposits; each month's meal = deposit ± settlement", () => {
    const lines: MonthLedgerLine[] = [
      charge("meal", "2026-08", 3500, "admission"),
      pay("meal", "2026-08", 3500),
      charge("meal", "2026-08", -40, "meal_settlement"),
      charge("meal", "2026-09", 3500),
      charge("meal", "2026-09", -490, "meal_settlement"),
      pay("meal", "2026-09", 3460),
      charge("meal", "2026-10", 3500),
      charge("meal", "2026-10", -680, "meal_settlement"),
      pay("meal", "2026-10", 3010),
      charge("meal", "2026-11", 3800),
      charge("meal", "2026-11", -495, "meal_settlement"),
      pay("meal", "2026-11", 3120),
      charge("meal", "2026-12", 3800),
      pay("meal", "2026-12", 14000),
    ];
    const b = monthBreakdown(lines, {
      nextPeriod: "2027-01",
      rates: { rentPaisa: tk(6000), mealDepositPaisa: tk(3800) },
    });
    const aug = b.rows.find((r) => r.period === "2026-08")!.cells.meal!;
    expect([aug.billedPaisa, aug.depositPaisa, aug.settledPaisa, aug.state]).toEqual([
      tk(3460),
      tk(3500),
      tk(-40),
      "paid",
    ]);
    expect(b.extraPaisa.meal).toBe(tk(10695));
    expect(b.rows.filter((r) => r.ahead).map((r) => [r.period, r.cells.meal?.paidPaisa, r.cells.meal?.state])).toEqual([
      ["2027-03", tk(3095), "ahead_partial"],
      ["2027-02", tk(3800), "ahead"],
      ["2027-01", tk(3800), "ahead"],
    ]);
  });

  it("oldest month first; a part paid shows partial and the rest is due; nothing ahead while something is due", () => {
    const b = monthBreakdown(
      [charge("rent", "2026-10", 5000), charge("rent", "2026-11", 5000), pay("rent", "2026-11", 7000)],
      { nextPeriod: "2026-12", rates: { rentPaisa: tk(5000), mealDepositPaisa: 0 } },
    );
    expect(b.rows.map((r) => [r.period, r.cells.rent?.state, r.cells.rent?.paidPaisa])).toEqual([
      ["2026-11", "partial", tk(2000)],
      ["2026-10", "paid", tk(5000)],
    ]);
    expect(b.duePaisa.rent).toBe(tk(3000));
    expect(b.paidUpTo.rent).toBe("2026-10");
  });

  it("rent back on leaving lowers that month; extra moved to another account leaves this one", () => {
    const b = monthBreakdown(
      [
        charge("rent", "2026-12", 6000),
        pay("rent", "2026-12", 6000),
        charge("rent", "2026-12", -2839, "leave"),
        { head: "rent", period: "2026-12", sourceType: "refund", debitPaisa: tk(2839), creditPaisa: 0 },
      ],
      { nextPeriod: null, rates: { rentPaisa: tk(6000), mealDepositPaisa: 0 } },
    );
    expect(b.rows[0].cells.rent).toMatchObject({ billedPaisa: tk(3161), paidPaisa: tk(3161), state: "paid" });
    expect(b.extraPaisa.rent).toBe(0);
    expect(b.rows.some((r) => r.ahead)).toBe(false);
  });

  it("more money ahead than the months shown", () => {
    const b = monthBreakdown([pay("credit", "2026-12", 70000)], {
      nextPeriod: "2027-01",
      rates: { rentPaisa: tk(5000), mealDepositPaisa: 0 },
      maxAhead: 12,
    });
    expect(b.rows.filter((r) => r.ahead)).toHaveLength(12);
    expect(b.moreAheadPaisa.rent).toBe(tk(10000));
  });
});
