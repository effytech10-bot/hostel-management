import { describe, expect, it } from "vitest";
import { completeShares, formatPercent, parsePercent, splitByShares, stakeholderStatement } from "./stakeholders";

describe("stakeholder shares", () => {
  it("reads percentages with up to two decimals", () => {
    expect(parsePercent("33.34")).toBe(3334);
    expect(parsePercent("33.3")).toBe(3330);
    expect(parsePercent("50")).toBe(5000);
    expect(parsePercent("12.5%")).toBe(1250);
    expect(parsePercent("100")).toBe(10000);
    expect(parsePercent("100.01")).toBeNull();
    expect(parsePercent("33.333")).toBeNull();
    expect(parsePercent("-1")).toBeNull();
    expect(parsePercent("abc")).toBeNull();
  });

  it("shows percentages without trailing zeros", () => {
    expect(formatPercent(3334)).toBe("33.34%");
    expect(formatPercent(3330)).toBe("33.3%");
    expect(formatPercent(5000)).toBe("50%");
    expect(formatPercent(5)).toBe("0.05%");
  });

  it("the last share is whatever is left of 100%", () => {
    expect(completeShares([3334, 3333])).toEqual([3334, 3333, 3333]);
    expect(completeShares([])).toEqual([10000]);
    expect(() => completeShares([6000, 5000])).toThrow(/more than 100%/);
  });

  it("splits an amount exactly, the last one takes the rounding", () => {
    expect(splitByShares(10000, [3334, 3333, 3333])).toEqual([3334, 3333, 3333]);
    expect(splitByShares(100, [3334, 3333, 3333])).toEqual([33, 33, 34]);
    const parts = splitByShares(5425000, [3334, 3333, 3333]);
    expect(parts.reduce((s, v) => s + v, 0)).toBe(5425000);
    expect(parts[0]).toBe(1808695);
  });

  it("splits a loss the same way", () => {
    const parts = splitByShares(-100, [3334, 3333, 3333]);
    expect(parts).toEqual([-33, -33, -34]);
    expect(splitByShares(0, [5000, 5000])).toEqual([0, 0]);
  });
});

describe("stakeholder statement", () => {
  it("adds shares, takes withdrawals off, keeps a running balance", () => {
    const lines = stakeholderStatement(
      [
        { period: "2026-08", date: "2026-08-31", label: "Share of Aug", amountPaisa: 2000000, running: false },
        { period: "2026-09", date: "2026-09-30", label: "Share of Sep", amountPaisa: -500000, running: false },
      ],
      [
        { id: "a", date: "2026-08-31", kind: "stakeholder_withdraw", amountPaisa: 1000000, text: "took", ref: "V-1" },
        { id: "b", date: "2026-09-10", kind: "stakeholder_deposit", amountPaisa: 200000, text: "put", ref: "V-2" },
      ],
    );
    expect(lines.map((l) => l.key)).toEqual(["s-2026-08", "m-a", "m-b", "s-2026-09"]);
    expect(lines.map((l) => l.leftPaisa)).toEqual([2000000, 1000000, 1200000, 700000]);
  });
});
