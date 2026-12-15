import { describe, expect, it } from "vitest";
import { compareCategories, DEFAULT_EXPENSE_CATEGORIES, offeredCategories } from "./expense-categories";

describe("expense categories", () => {
  it("has the seven heads of the two cost sheets the hostel uses", () => {
    expect(DEFAULT_EXPENSE_CATEGORIES.map((c) => c.name)).toEqual([
      "Electricity",
      "Market Expense",
      "Others Expense",
      "Product Invest",
      "Building Rent",
      "Staff Salary",
      "Advance Pay",
    ]);
  });

  it("offers the defaults (minus hidden ones) first, then the hostel's own, A–Z", () => {
    const names = offeredCategories([
      { name: "market expense", isActive: true },
      { name: "Advance Pay", isActive: false },
      { name: "Wifi", isActive: true },
      { name: "Gas", isActive: true },
      { name: "Old thing", isActive: false },
    ]);
    expect(names.slice(0, 3)).toEqual(["Electricity", "market expense", "Others Expense"]);
    expect(names).not.toContain("Advance Pay");
    expect(names).not.toContain("Old thing");
    expect(names.slice(-2)).toEqual(["Gas", "Wifi"]);
    expect(names).toHaveLength(8);
  });

  it("sorts defaults by the sheets' order", () => {
    expect(["Zakat", "Building Rent", "Electricity"].sort(compareCategories)).toEqual([
      "Electricity",
      "Building Rent",
      "Zakat",
    ]);
  });
});
