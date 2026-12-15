/**
 * A student's money month by month, for the profile: for each month how much rent, meal and service was billed
 * and how much of it is paid, and the months that money paid ahead already covers.
 *
 * Inside each account (rent / meal / service) the money paid pays the oldest month first — the same rule the
 * ledger and the tokens use. Extra money stays in its own account (see keepExtraInItsAccount), so rent paid
 * ahead covers the next months' rent and meal paid ahead covers the next months' meal deposit.
 * Pure: integer paisa, no database.
 */
import { addMonths, type Period } from "@/lib/dates";
import type { Paisa } from "@/lib/money";
import type { LedgerHead } from "./billing";

export type Account = "rent" | "meal" | "service";
export const ACCOUNTS: Account[] = ["rent", "meal", "service"];

const ACCOUNT_HEADS: Record<Account, LedgerHead[]> = {
  rent: ["rent", "credit"],
  meal: ["meal", "baburchi"],
  service: ["service_charge", "other"],
};

/** A charge (or a discount / give-back on a charge) made by the hostel. Everything else is money moving. */
const CHARGE_SOURCES = new Set(["token", "admission", "adjustment", "opening", "leave", "meal_settlement"]);

export type MonthLedgerLine = {
  head: LedgerHead;
  period: string;
  sourceType: string;
  debitPaisa: Paisa;
  creditPaisa: Paisa;
};

export type CellState = "paid" | "partial" | "due" | "ahead" | "ahead_partial";

export type MonthCell = {
  /** What the month asks for (net of give-backs). For an ahead month: the monthly rate. */
  billedPaisa: Paisa;
  /** Paid towards it (for an ahead month: covered by money paid ahead). */
  paidPaisa: Paisa;
  state: CellState;
  /** Meal only: the deposit billed, and what the meal settlement changed (+ ate more, − ate less). */
  depositPaisa?: Paisa;
  settledPaisa?: Paisa;
};

export type MonthRow = {
  period: Period;
  /** A month with no token yet, covered by money paid ahead. */
  ahead: boolean;
  cells: Partial<Record<Account, MonthCell>>;
};

export type MonthBreakdown = {
  /** Newest first: the months paid ahead, then the billed months. */
  rows: MonthRow[];
  /** Money paid ahead per account (not used by any bill yet). */
  extraPaisa: Record<Account, Paisa>;
  /** Still unpaid per account. */
  duePaisa: Record<Account, Paisa>;
  /** The last month fully covered (billed and paid, or paid ahead), per account. */
  paidUpTo: Partial<Record<Account, Period>>;
  /** Money paid ahead after the months shown (more than `maxAhead` months). */
  moreAheadPaisa: Record<Account, Paisa>;
};

const zero = (): Record<Account, Paisa> => ({ rent: 0, meal: 0, service: 0 });

function stateOf(billed: Paisa, paid: Paisa): CellState {
  if (paid >= billed) return "paid";
  return paid > 0 ? "partial" : "due";
}

export function monthBreakdown(
  lines: readonly MonthLedgerLine[],
  opts: {
    /** First month with no bill yet (the month after the newest token). Null: no months ahead (student left). */
    nextPeriod: Period | null;
    /** What one future month asks for. Service has no monthly charge. */
    rates: { rentPaisa: Paisa; mealDepositPaisa: Paisa };
    maxAhead?: number;
  },
): MonthBreakdown {
  const maxAhead = opts.maxAhead ?? 12;
  const rows = new Map<Period, MonthRow>();
  const row = (period: Period, ahead: boolean) => {
    let r = rows.get(period);
    if (!r) rows.set(period, (r = { period, ahead, cells: {} }));
    return r;
  };
  const extraPaisa = zero();
  const duePaisa = zero();
  const moreAheadPaisa = zero();
  const paidUpTo: Partial<Record<Account, Period>> = {};

  for (const account of ACCOUNTS) {
    const own = lines.filter((l) => ACCOUNT_HEADS[account].includes(l.head));
    const billed = new Map<Period, Paisa>();
    const deposit = new Map<Period, Paisa>();
    const settled = new Map<Period, Paisa>();
    let pool = 0;
    for (const l of own) {
      const net = l.debitPaisa - l.creditPaisa;
      if (!CHARGE_SOURCES.has(l.sourceType)) {
        pool -= net;
        continue;
      }
      billed.set(l.period, (billed.get(l.period) ?? 0) + net);
      if (account === "meal") {
        const into = l.sourceType === "meal_settlement" ? settled : deposit;
        into.set(l.period, (into.get(l.period) ?? 0) + net);
      }
    }
    // A month that gives back more than it asks (e.g. rent back on leaving) is money for the other months.
    for (const [p, v] of billed) {
      if (v < 0) {
        pool += -v;
        billed.set(p, 0);
      }
    }

    for (const period of [...billed.keys()].sort()) {
      const b = billed.get(period)!;
      const hasMeal = account === "meal" && ((deposit.get(period) ?? 0) !== 0 || (settled.get(period) ?? 0) !== 0);
      if (b === 0 && !hasMeal) continue;
      const paid = Math.max(0, Math.min(pool, b));
      pool -= paid;
      const cell: MonthCell = { billedPaisa: b, paidPaisa: paid, state: stateOf(b, paid) };
      if (account === "meal") {
        cell.depositPaisa = deposit.get(period) ?? 0;
        cell.settledPaisa = settled.get(period) ?? 0;
      }
      row(period, false).cells[account] = cell;
      duePaisa[account] += b - paid;
      if (cell.state === "paid") paidUpTo[account] = period;
    }

    // Money left after every bill is paid ahead: it covers the next months.
    const left = Math.max(0, pool);
    extraPaisa[account] = left;
    if (pool < 0) duePaisa[account] += -pool;
    const rate = account === "rent" ? opts.rates.rentPaisa : account === "meal" ? opts.rates.mealDepositPaisa : 0;
    let ahead = left;
    if (opts.nextPeriod && rate > 0 && duePaisa[account] === 0) {
      for (let i = 0; i < maxAhead && ahead > 0; i++) {
        const period = addMonths(opts.nextPeriod, i);
        const covered = Math.min(ahead, rate);
        ahead -= covered;
        row(period, true).cells[account] = {
          billedPaisa: rate,
          paidPaisa: covered,
          state: covered >= rate ? "ahead" : "ahead_partial",
        };
        if (covered >= rate) paidUpTo[account] = period;
      }
      moreAheadPaisa[account] = ahead;
    }
  }

  return {
    rows: [...rows.values()].sort((a, b) => b.period.localeCompare(a.period)),
    extraPaisa,
    duePaisa,
    paidUpTo,
    moreAheadPaisa,
  };
}
