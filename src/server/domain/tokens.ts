/**
 * Token rules (a token = one month's bill + its payments). Pure functions, integer paisa.
 *
 * - One token per student per month. Made automatically on the 1st at 00:05 for that month,
 *   or earlier by the admin (then the 1st skips that student).
 * - Sections: "this month" (month rent + meal deposit) and "due" (monthly due, pre meal,
 *   advance / service charge, extra paid).
 * - Pre meal = meals eaten from the day after the previous token's meal days up to the token's cut-off,
 *   minus the meal money billed on the previous token. Days after the cut-off go to the next token.
 * - Admission (any day of the month): the token is for THAT month, with the full month's rent and
 *   meal deposit, plus the advance and the one-time service charge. No other due. Meals from the
 *   admission date are settled as pre meal on the next month's (automatic) token.
 */
import { addMonths, periodEnd, periodOf, type DateString, type Period } from "@/lib/dates";
import type { Paisa } from "@/lib/money";
import { advanceAmount, type LedgerHead } from "./billing";
import { fundOfHead, type Fund } from "./finance";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** 2611-207601A-001: year+month, building+room+seat (letters and digits only), last 3 digits of the Student ID. */
export function tokenCode(input: {
  period: Period;
  buildingCode: string;
  roomNumber: string;
  seatLabel: string;
  studentCode: string;
}): string {
  const clean = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const yymm = input.period.slice(2, 4) + input.period.slice(5, 7);
  return `${yymm}-${clean(input.buildingCode)}${clean(input.roomNumber)}${clean(input.seatLabel)}-${input.studentCode.slice(-3).padStart(3, "0")}`;
}

/** Normalise what a cashier types: spaces removed, upper case. */
export function normalizeTokenQuery(q: string): string {
  return q.trim().toUpperCase().replace(/\s+/g, "");
}

/** "25 – 30 Sep", "25 Sep – 31 Oct", "20 Nov". */
export function dayRange(from: DateString, to: DateString): string {
  const d = (x: DateString) => Number(x.slice(8, 10));
  const m = (x: DateString) => MON[Number(x.slice(5, 7)) - 1];
  if (from === to) return `${d(from)} ${m(from)}`;
  if (from.slice(0, 7) === to.slice(0, 7)) return `${d(from)} – ${d(to)} ${m(to)}`;
  return `${d(from)} ${m(from)} – ${d(to)} ${m(to)}`;
}

/** "Oct 2026" */
export function shortMonth(period: Period): string {
  return `${MON[Number(period.slice(5, 7)) - 1]} ${period.slice(0, 4)}`;
}

export type TokenSection = "current" | "due";

export type TokenLineDraft = {
  section: TokenSection;
  head: LedgerHead;
  label: string;
  detail: string | null;
  amountPaisa: Paisa;
  /** true = a new charge posted to the ledger with this token; false = a snapshot of what was already owed. */
  post: boolean;
};

/** "This month": month rent and meal deposit. */
export function monthLines(input: { period: Period; rentPaisa: Paisa; mealDepositPaisa: Paisa }): TokenLineDraft[] {
  const month = shortMonth(input.period);
  const lines: TokenLineDraft[] = [
    { section: "current", head: "rent", label: "Month rent", detail: month, amountPaisa: input.rentPaisa, post: true },
    {
      section: "current",
      head: "meal",
      label: "Meal deposit",
      detail: month,
      amountPaisa: input.mealDepositPaisa,
      post: true,
    },
  ];
  return lines.filter((l) => l.amountPaisa > 0);
}

const DUE_LABEL: Record<LedgerHead, string> = {
  rent: "Monthly due",
  meal: "Pre meal",
  baburchi: "Baburchi due",
  service_charge: "Service charge due",
  advance: "Advance due",
  other: "Other due",
  credit: "Extra paid",
};
const DUE_ORDER: LedgerHead[] = ["rent", "meal", "advance", "service_charge", "baburchi", "other", "credit"];

/**
 * "Due": what the student's account already shows per head when the token is made
 * (after the pre-meal settlement was posted). Negative = money the student has with the hostel.
 */
export function dueLines(
  balances: Partial<Record<LedgerHead, Paisa>>,
  details: Partial<Record<LedgerHead, string | null>> = {},
): TokenLineDraft[] {
  return DUE_ORDER.filter((h) => (balances[h] ?? 0) !== 0).map((head) => ({
    section: "due" as const,
    head,
    label: DUE_LABEL[head],
    detail: details[head] ?? null,
    amountPaisa: balances[head]!,
    post: false,
  }));
}

/** The month an admission token is for: the admission month itself, whatever the day. */
export const admissionTokenPeriod = (admissionDate: DateString): Period => periodOf(admissionDate);

/**
 * Lines of the first token at admission (all new charges, posted). Any day of the month:
 * this month = the full month's rent + meal deposit; due = advance + the one-time service charge.
 * Meals from the admission date are settled as Pre meal on the next month's token.
 */
export function admissionDrafts(input: {
  admissionDate: DateString;
  rentPaisa: Paisa;
  mealDepositPaisa: Paisa;
  advanceMonths: number;
  serviceChargePaisa: Paisa;
}): { period: Period; lines: TokenLineDraft[] } {
  const period = admissionTokenPeriod(input.admissionDate);
  const lines: TokenLineDraft[] = [
    ...monthLines({ period, rentPaisa: input.rentPaisa, mealDepositPaisa: input.mealDepositPaisa }),
    {
      section: "due",
      head: "advance",
      label: "Advance",
      detail: `${input.advanceMonths} months rent`,
      amountPaisa: advanceAmount(input.rentPaisa, input.advanceMonths),
      post: true,
    },
    {
      section: "due",
      head: "service_charge",
      label: "Service charge",
      detail: "One time",
      amountPaisa: input.serviceChargePaisa,
      post: true,
    },
  ];
  return { period, lines: lines.filter((l) => l.amountPaisa > 0) };
}

/** Extra money pays only its own account's dues: rent extra → rent (and advance), meal extra → meal, service → service. */
export const sameAccount = (fromHead: LedgerHead, toHead: LedgerHead) => fundOfHead(fromHead) === fundOfHead(toHead);

/**
 * Extra money stays in its own account. If an account's credit lines (Extra paid, Meal extra paid, a negative
 * pre meal) are more than that account's charges on this token, the rest is not used here: the line shows only
 * what this token uses, and says how much is kept for the next months. The total is then what is really left to
 * pay (it never goes below 0 for one account while another account has a due).
 */
export function keepExtraInItsAccount(
  current: readonly TokenLineDraft[],
  due: readonly TokenLineDraft[],
): TokenLineDraft[] {
  const out = due.map((l) => ({ ...l }));
  for (const fund of ["rent", "meal", "service"] as Fund[]) {
    const inFund = (l: TokenLineDraft) => fundOfHead(l.head) === fund;
    let excess = -[...current, ...out].filter(inFund).reduce((s, l) => s + l.amountPaisa, 0);
    // The plain "extra paid" lines come last, so they are kept back first.
    for (const l of [...out].reverse()) {
      if (excess <= 0) break;
      if (!inFund(l) || l.amountPaisa >= 0) continue;
      const keep = Math.min(excess, -l.amountPaisa);
      l.amountPaisa += keep;
      excess -= keep;
      l.detail = [l.detail, `${taka(keep)} kept for next months`].filter(Boolean).join(" · ");
    }
  }
  return out;
}

export const totalOf = (lines: readonly TokenLineDraft[]) => lines.reduce((s, l) => s + l.amountPaisa, 0);

/**
 * The last day whose meals a token settles. On the 1st (automatic run) = the last day of the previous month.
 * Made early on day D = D itself (its meals were locked the night before).
 */
export function mealCutoff(tokenPeriod: Period, today: DateString): DateString {
  const lastOfPrevious = periodEnd(addMonths(tokenPeriod, -1));
  return today < lastOfPrevious ? today : lastOfPrevious;
}

/** give_back = a leave token where the hostel still owes the student money. */
export type TokenState = "paid" | "partial" | "unpaid" | "carried" | "give_back";

/** A newer token takes over what is still unpaid: an older token is either paid or "carried". */
export function tokenState(input: { isLatest: boolean; remainingPaisa: Paisa; paidPaisa: Paisa }): TokenState {
  if (input.remainingPaisa <= 0) return "paid";
  if (!input.isLatest) return "carried";
  return input.paidPaisa > 0 ? "partial" : "unpaid";
}

// ---------------------------------------------------------------------------
// Leave token (the last token, made when the student leaves)
// ---------------------------------------------------------------------------

export type LeaveTokenInput = {
  lastDay: DateString;
  /** What the student owed (+) or had paid ahead (−) on each head just before leaving. */
  before: Partial<Record<LedgerHead, Paisa>>;
  meal: { range: string | null; costPaisa: Paisa; depositPaisa: Paisa; differencePaisa: Paisa } | null;
  unusedDays: number;
  rentBackPaisa: Paisa;
  baburchiBackPaisa: Paisa;
  advanceChargedPaisa: Paisa;
};

const BEFORE_LABEL: Record<LedgerHead, string> = {
  rent: "Rent",
  meal: "Meal",
  baburchi: "Baburchi",
  service_charge: "Service charge",
  advance: "Advance",
  other: "Other",
  credit: "Extra paid",
};
const HEAD_ORDER: LedgerHead[] = ["rent", "meal", "baburchi", "service_charge", "advance", "other", "credit"];
const taka = (p: Paisa) => `৳${(p / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;

/**
 * The lines of the leave token. "On leaving" (current): the last meals against the meal money already billed,
 * rent (and old-style baburchi) for the days after the last day, and the advance coming back. "Before leaving"
 * (due): what was still owed or paid ahead. The total is the final settlement: + the student pays, − the hostel
 * gives back. Nothing here is posted again: the leave itself already wrote it to the ledger.
 */
export function leaveTokenLines(input: LeaveTokenInput): TokenLineDraft[] {
  const day = `${Number(input.lastDay.slice(8, 10))} ${MON[Number(input.lastDay.slice(5, 7)) - 1]}`;
  const lines: TokenLineDraft[] = [];
  const add = (
    section: "current" | "due",
    head: LedgerHead,
    label: string,
    detail: string | null,
    amountPaisa: Paisa,
  ) => {
    if (amountPaisa !== 0) lines.push({ section, head, label, detail, amountPaisa, post: false });
  };
  if (input.meal) {
    add(
      "current",
      "meal",
      "Meals (leaving)",
      `${input.meal.range ? `${input.meal.range}: ` : ""}eaten ${taka(input.meal.costPaisa)} − deposit ${taka(input.meal.depositPaisa)}`,
      input.meal.differencePaisa,
    );
  }
  add("current", "rent", "Rent back", `${input.unusedDays} day(s) after ${day}`, -input.rentBackPaisa);
  add("current", "baburchi", "Baburchi back", `after ${day}`, -input.baburchiBackPaisa);
  add("current", "advance", "Advance back", "returned on leaving", -input.advanceChargedPaisa);
  for (const head of HEAD_ORDER) {
    const v = input.before[head] ?? 0;
    const label =
      head === "credit" ? "Extra paid" : v > 0 ? `${BEFORE_LABEL[head]} due` : `${BEFORE_LABEL[head]} paid ahead`;
    add("due", head, label, "before leaving", v);
  }
  return lines;
}

/** The leave token's ID: the usual token ID with an "L" at the end (2612-178101A-001L). */
export const leaveTokenCode = (code: string) => `${code}L`;

/**
 * The leave token's state, from the student's whole balance now (+ they still owe, − the hostel still owes them).
 * Settled = "paid"; the hostel still has money to give back = "give_back".
 */
export function leaveTokenState(input: { balancePaisa: Paisa; paidPaisa: Paisa }): TokenState {
  if (input.balancePaisa < 0) return "give_back";
  if (input.balancePaisa === 0) return "paid";
  return input.paidPaisa > 0 ? "partial" : "unpaid";
}
