import { describe, expect, it } from "vitest";
import { leaveTokenCode, leaveTokenLines, leaveTokenState } from "./tokens";

const total = (lines: { amountPaisa: number }[]) => lines.reduce((t, l) => t + l.amountPaisa, 0);

describe("leave token", () => {
  it("Abir (left 15 Dec, everything paid): the token total is the money to give back", () => {
    const lines = leaveTokenLines({
      lastDay: "2026-12-15",
      before: {},
      meal: { range: "1 – 15 Dec", costPaisa: 103000, depositPaisa: 380000, differencePaisa: -277000 },
      unusedDays: 16,
      rentBackPaisa: 283900,
      baburchiBackPaisa: 0,
      advanceChargedPaisa: 550000,
    });
    expect(lines.map((l) => [l.section, l.label, l.amountPaisa])).toEqual([
      ["current", "Meals (leaving)", -277000],
      ["current", "Rent back", -283900],
      ["current", "Advance back", -550000],
    ]);
    expect(lines[0].detail).toBe("1 – 15 Dec: eaten ৳1,030 − deposit ৳3,800");
    expect(lines[1].detail).toBe("16 day(s) after 15 Dec");
    expect(total(lines)).toBe(-1110900);
    expect(lines.every((l) => !l.post)).toBe(true);
  });

  it("what was owed before leaving is on the token too, so the total is the final balance", () => {
    const lines = leaveTokenLines({
      lastDay: "2026-11-20",
      before: { rent: 600000, advance: 200000, credit: -50000 },
      meal: null,
      unusedDays: 10,
      rentBackPaisa: 200000,
      baburchiBackPaisa: 0,
      advanceChargedPaisa: 800000,
    });
    expect(lines.filter((l) => l.section === "due").map((l) => [l.label, l.amountPaisa])).toEqual([
      ["Rent due", 600000],
      ["Advance due", 200000],
      ["Extra paid", -50000],
    ]);
    // 6,000 + 2,000 − 500 − 2,000 (rent back) − 8,000 (advance back) = −2,500: the hostel gives back ৳2,500
    expect(total(lines)).toBe(-250000);
  });

  it("token ID ends in L", () => {
    expect(leaveTokenCode("2612-178101A-001")).toBe("2612-178101A-001L");
  });
});

describe("leave token state", () => {
  it("money still to give back, settled, or still owed", () => {
    expect(leaveTokenState({ balancePaisa: -1110900, paidPaisa: 0 })).toBe("give_back");
    expect(leaveTokenState({ balancePaisa: 0, paidPaisa: 0 })).toBe("paid");
    expect(leaveTokenState({ balancePaisa: 50000, paidPaisa: 0 })).toBe("unpaid");
    expect(leaveTokenState({ balancePaisa: 50000, paidPaisa: 10000 })).toBe("partial");
  });
});
