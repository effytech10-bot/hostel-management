import { describe, expect, it } from "vitest";
import { netCredits } from "./billing";
import { dueLines, keepExtraInItsAccount, monthLines, sameAccount, totalOf } from "./tokens";

const tk = (t: number) => t * 100;

describe("extra money stays in its own account", () => {
  it("rent extra pays only rent; meal deposit is still due", () => {
    // Paid 12,000 rent on the December token (rent 5,000): 7,000 extra. January token: rent 5,000 + meal 3,800.
    const current = monthLines({ period: "2027-01", rentPaisa: tk(5000), mealDepositPaisa: tk(3800) });
    const due = keepExtraInItsAccount(current, dueLines({ credit: -tk(7000) }));
    expect(due.map((l) => [l.label, l.amountPaisa, l.detail])).toEqual([
      ["Extra paid", -tk(5000), "৳2,000 kept for next months"],
    ]);
    expect(totalOf([...current, ...due])).toBe(tk(3800));
    expect(
      netCredits({ rent: tk(5000), meal: tk(3800), credit: -tk(7000) }, ["rent", "meal", "credit"], sameAccount),
    ).toEqual([{ fromHead: "credit", toHead: "rent", amountPaisa: tk(5000) }]);
  });

  it("meal extra pays only meal; rent is still due", () => {
    const current = monthLines({ period: "2027-01", rentPaisa: tk(6000), mealDepositPaisa: tk(3800) });
    const due = keepExtraInItsAccount(current, [
      { section: "due", head: "meal", label: "Meal extra paid", detail: null, amountPaisa: -tk(10695), post: false },
    ]);
    expect(due[0].amountPaisa).toBe(-tk(3800));
    expect(due[0].detail).toBe("৳6,895 kept for next months");
    expect(totalOf([...current, ...due])).toBe(tk(6000));
    expect(netCredits({ rent: tk(6000), meal: -tk(6895) }, ["rent", "meal"], sameAccount)).toEqual([]);
  });

  it("extra less than the account's bill is used in full", () => {
    const current = monthLines({ period: "2027-01", rentPaisa: tk(5000), mealDepositPaisa: tk(3800) });
    const due = keepExtraInItsAccount(current, dueLines({ credit: -tk(2000) }));
    expect(due[0]).toMatchObject({ amountPaisa: -tk(2000), detail: null });
    expect(totalOf([...current, ...due])).toBe(tk(6800));
  });

  it("without the rule (leave), any credit pays any due", () => {
    expect(netCredits({ rent: tk(6000), meal: -tk(6895) }, ["rent", "meal"])).toEqual([
      { fromHead: "meal", toHead: "rent", amountPaisa: tk(6000) },
    ]);
  });
});
