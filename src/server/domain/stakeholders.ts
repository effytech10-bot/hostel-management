/**
 * Stakeholders share the hostel's money. Pure functions: integer paisa, shares in basis points (bp).
 *
 * Rules (from the owner, 14 Dec 2026):
 * 1. Each stakeholder has a percentage; together they make 100%. The last one in the list is not typed: it is
 *    always 100% minus the others (e.g. Nayan 33.34%, X 33.33% → the last gets 33.33%).
 * 2. Each month's ACTUAL net income of the hostel (money in − money out of the three accounts, the "Actual"
 *    income statement, all accounts) is shared by these percentages. A loss is shared the same way.
 * 3. Money a stakeholder takes (or puts back) moves between a cash box / bKash / bank and the stakeholder, like a
 *    transfer: it never touches the three accounts. Left to take = share earned − taken + put back.
 */
import type { Paisa } from "@/lib/money";

export const FULL_BP = 10000;

/** "33.34" → 3334. Null when it is not a percentage between 0 and 100 with at most 2 decimals. */
export function parsePercent(input: string): number | null {
  const t = input.trim().replace(/%$/, "").trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  const bp = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  return bp >= 0 && bp <= FULL_BP ? bp : null;
}

/** 3334 → "33.34%"; 5000 → "50%". */
export function formatPercent(bp: number): string {
  const whole = Math.trunc(bp / 100);
  const frac = Math.abs(bp % 100);
  return frac === 0 ? `${whole}%` : `${whole}.${String(frac).padStart(2, "0").replace(/0$/, "")}%`;
}

/**
 * Shares of everyone, in list order, from the typed shares of all but the last.
 * Throws when the typed shares already pass 100%.
 */
export function completeShares(typedBp: readonly number[]): number[] {
  const used = typedBp.reduce((s, v) => s + v, 0);
  if (typedBp.some((v) => !Number.isInteger(v) || v < 0)) throw new Error("Each share must be 0% or more.");
  if (used > FULL_BP) throw new Error("The shares add up to more than 100%.");
  return [...typedBp, FULL_BP - used];
}

/**
 * Split an amount by shares (bp, adding up to 100%). Everyone but the last gets their share rounded to the
 * paisa; the last gets what is left, so the parts always add up to the amount exactly. Works for losses too.
 */
export function splitByShares(amountPaisa: Paisa, sharesBp: readonly number[]): Paisa[] {
  if (sharesBp.length === 0) return [];
  const sign = amountPaisa < 0 ? -1 : 1;
  const abs = Math.abs(amountPaisa);
  const parts = sharesBp.slice(0, -1).map((bp) => sign * Math.round((abs * bp) / FULL_BP));
  const rest = amountPaisa - parts.reduce((s, v) => s + v, 0);
  return [...parts, rest].map((v) => (v === 0 ? 0 : v));
}

export type StakeholderMoveKind = "stakeholder_withdraw" | "stakeholder_deposit";

export type StakeholderLine = {
  key: string;
  date: string;
  kind: "share" | "withdraw" | "deposit";
  text: string;
  ref: string | null;
  /** + adds to what the stakeholder can take (share earned, money put back), − lowers it. */
  amountPaisa: Paisa;
  /** Running "left to take" after this line. */
  leftPaisa: Paisa;
  /** The month is still running: its share is not final. */
  running?: boolean;
};

/**
 * One stakeholder's statement: their share of every month (dated the last day of the month, or today for the
 * running month) and every taka they took or put back, oldest first, with the running balance.
 */
export function stakeholderStatement(
  shares: readonly { period: string; date: string; label: string; amountPaisa: Paisa; running: boolean }[],
  moves: readonly {
    id: string;
    date: string;
    kind: StakeholderMoveKind;
    amountPaisa: Paisa;
    text: string;
    ref: string;
  }[],
): StakeholderLine[] {
  const lines: Omit<StakeholderLine, "leftPaisa">[] = [
    ...shares.map((s) => ({
      key: `s-${s.period}`,
      date: s.date,
      kind: "share" as const,
      text: s.label,
      ref: null,
      amountPaisa: s.amountPaisa,
      running: s.running,
    })),
    ...moves.map((m) => ({
      key: `m-${m.id}`,
      date: m.date,
      kind: m.kind === "stakeholder_withdraw" ? ("withdraw" as const) : ("deposit" as const),
      text: m.text,
      ref: m.ref,
      amountPaisa: m.kind === "stakeholder_withdraw" ? -m.amountPaisa : m.amountPaisa,
    })),
  ];
  // Same day: the month's share first, then money taken against it.
  lines.sort((a, b) => a.date.localeCompare(b.date) || (a.kind === "share" ? -1 : 0) - (b.kind === "share" ? -1 : 0));
  let left = 0;
  return lines.map((l) => {
    left += l.amountPaisa;
    return { ...l, leftPaisa: left };
  });
}
