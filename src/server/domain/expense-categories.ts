/**
 * The hostel's expense heads, taken from its own monthly cost sheets ("Cost Sheet 01" and "Cost Sheet 02",
 * owner, 15 Dec 2026). They are offered from the start, before anything is spent on them; the admin can add
 * more in Settings and hide the ones not needed.
 */
export const DEFAULT_EXPENSE_CATEGORIES: readonly { name: string; hint: string; sheet: 1 | 2 }[] = [
  { name: "Electricity", hint: "Electricity bill of each building", sheet: 1 },
  { name: "Market Expense", hint: "Bazar for the meals, day by day", sheet: 1 },
  { name: "Others Expense", hint: "Guard, cleaning, Wi-Fi, gas, repairs, bonus, donation and other costs", sheet: 1 },
  { name: "Product Invest", hint: "Furniture, hardware and other things bought for the hostel", sheet: 1 },
  { name: "Personal Pay", hint: "Money paid to a person personally", sheet: 2 },
  { name: "Building Rent", hint: "Rent paid to the building owners", sheet: 2 },
  { name: "Staff Salary", hint: "Staff salary and Eid bonus", sheet: 2 },
  { name: "Advance Pay", hint: "Salary paid to staff in advance", sheet: 2 },
  { name: "Investment", hint: "Advance or investment given for a building", sheet: 2 },
  { name: "Personal Loan", hint: "Loan given to a person", sheet: 2 },
  { name: "Sublist Tour Loan", hint: "Small loans (tour and others)", sheet: 2 },
];

const key = (name: string) => name.trim().toLowerCase();
const ORDER = new Map(DEFAULT_EXPENSE_CATEGORIES.map((c, i) => [key(c.name), i]));

/** The cost-sheet heads first, in the sheets' order; the hostel's own ones after them, A–Z. */
export function compareCategories(a: string, b: string): number {
  const ia = ORDER.get(key(a)) ?? Infinity;
  const ib = ORDER.get(key(b)) ?? Infinity;
  return ia === ib ? a.localeCompare(b) : ia - ib;
}

export const defaultCategory = (name: string) => DEFAULT_EXPENSE_CATEGORIES.find((c) => key(c.name) === key(name));

/**
 * The categories to offer: every default that was not hidden, plus every active category of the hostel.
 * `rows` are the hostel's saved categories (a default is saved the first time it is used or hidden).
 */
export function offeredCategories(rows: readonly { name: string; isActive: boolean }[]): string[] {
  const saved = new Map(rows.map((r) => [key(r.name), r]));
  const names = [
    ...DEFAULT_EXPENSE_CATEGORIES.filter((c) => saved.get(key(c.name))?.isActive ?? true).map(
      (c) => saved.get(key(c.name))?.name ?? c.name,
    ),
    ...rows.filter((r) => r.isActive && !defaultCategory(r.name)).map((r) => r.name),
  ];
  return [...new Set(names)].sort(compareCategories);
}
