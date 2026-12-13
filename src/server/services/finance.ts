import "server-only";
import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNull, lte, notInArray, sql } from "drizzle-orm";
import {
  addMonths,
  currentPeriod,
  dhakaDate,
  periodEnd,
  periodOf,
  periodStart,
  type DateString,
  type Period,
} from "@/lib/dates";
import { formatTaka, type Paisa } from "@/lib/money";
import type { FinanceEntryInput, TransferInput, VoidFinanceEntryInput } from "@/lib/validation/finance";
import { writeAudit } from "@/server/audit";
import { assertRole, type SessionUser } from "@/server/auth/session";
import { nextCounter } from "@/server/counters";
import { db } from "@/server/db/client";
import {
  buildings,
  expenseCategories,
  financeEntries,
  ledgerEntries,
  memberships,
  paymentAccounts,
  payments,
  refunds,
  seatAssignments,
  students,
  tokens,
  TRANSFER_KINDS,
  type FinanceEntryKind,
  type PaymentMethod,
} from "@/server/db/schema";
import { HEAD_LABEL, LEDGER_HEADS, mealCost, type LedgerHead } from "@/server/domain/billing";
import {
  CASH_SOURCES,
  chargedIncome,
  fundOfHead,
  FUND_LABEL,
  FUNDS,
  nettingOtherFund,
  sumFunds,
  zeroFunds,
  type Fund,
  type FundMovement,
} from "@/server/domain/finance";
import { cashSteps, incomeLines, sumLines, type StatementLine } from "@/server/domain/income-statement";
import { DEFAULT_WASTE_TITLE, splitTransfer, walletSign } from "@/server/domain/transfer";
import { AppError } from "@/server/errors";
import { computeMealCounts } from "./meals";
import { getEffectiveRates } from "./rates";

/**
 * Finance: expenses, the three accounts, profit & loss, balance sheet. Admin only.
 *
 * Money IN is never stored twice: it is read from the student ledger (a payment credited to the "meal" head
 * is money in the meal account). Money OUT lives in finance_entries. So the accounts can never disagree with
 * the students' accounts.
 */

const num = (v: unknown) => Number(v ?? 0);
const isCash = (s: string) => (CASH_SOURCES as readonly string[]).includes(s);
/** + for money coming into the account, − for money leaving it. */
const effect = (kind: FinanceEntryKind, amountPaisa: Paisa) => (kind === "owner_deposit" ? amountPaisa : -amountPaisa);

// ---------------------------------------------------------------------------
// Expenses and owner money
// ---------------------------------------------------------------------------

/** Entries can be dated from the 1st of last month up to today (bazar slips are often typed a few days late). */
export function entryDateError(date: DateString, today = dhakaDate()): string | null {
  if (date > today) return "The date cannot be in the future.";
  const earliest = periodStart(addMonths(currentPeriod(), -1));
  if (date < earliest) return `The date cannot be before ${earliest}.`;
  return null;
}

const KIND_TITLE: Record<FinanceEntryKind, string> = {
  expense: "Expense",
  owner_withdraw: "Owner took money out",
  owner_deposit: "Owner put money in",
  transfer_out: "Transfer out",
  transfer_in: "Transfer in",
  transfer_waste: "Waste",
};

export async function listExpenseCategories(actor: SessionUser): Promise<string[]> {
  assertRole(actor, "admin");
  const rows = await db()
    .select({ name: expenseCategories.name })
    .from(expenseCategories)
    .where(and(eq(expenseCategories.orgId, actor.orgId), eq(expenseCategories.isActive, true)))
    .orderBy(asc(expenseCategories.name));
  return rows.map((r) => r.name);
}

export type SavedEntry = { id: string; voucherNo: string; duplicate: boolean };

type Tx = Parameters<Parameters<ReturnType<typeof db>["transaction"]>[0]>[0];

/** The expense category with this name (any case), made the first time it is used. */
async function ensureCategory(tx: Tx, actor: SessionUser, name: string) {
  const find = () =>
    tx
      .select({ id: expenseCategories.id, name: expenseCategories.name })
      .from(expenseCategories)
      .where(and(eq(expenseCategories.orgId, actor.orgId), sql`lower(${expenseCategories.name}) = lower(${name})`))
      .limit(1);
  let [category] = await find();
  if (!category) {
    await tx.insert(expenseCategories).values({ orgId: actor.orgId, name }).onConflictDoNothing();
    [category] = await find();
    await writeAudit(tx, {
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      action: "expense_category.create",
      entityType: "expense_category",
      entityId: category.id,
      after: { name: category.name },
    });
  }
  return category;
}

const nextVoucher = async (tx: Tx, orgId: string) =>
  `V-${String(await nextCounter(tx, orgId, "voucher", 1)).padStart(6, "0")}`;

export async function createFinanceEntry(actor: SessionUser, input: FinanceEntryInput): Promise<SavedEntry> {
  assertRole(actor, "admin");
  const dateError = entryDateError(input.entryDate);
  if (dateError) throw new AppError("VALIDATION", dateError);

  // Same form submitted twice (double click, network retry): return the first result.
  const [existing] = await db()
    .select({ id: financeEntries.id, voucherNo: financeEntries.voucherNo })
    .from(financeEntries)
    .where(and(eq(financeEntries.orgId, actor.orgId), eq(financeEntries.requestId, input.requestId)))
    .limit(1);
  if (existing) return { ...existing, duplicate: true };

  return db().transaction(async (tx) => {
    const [account] = await tx
      .select()
      .from(paymentAccounts)
      .where(and(eq(paymentAccounts.id, input.accountId), eq(paymentAccounts.orgId, actor.orgId)))
      .limit(1);
    if (!account || !account.isActive)
      throw new AppError("VALIDATION", "Choose an active cash / bKash / bank account.");

    if (input.buildingId) {
      const [b] = await tx
        .select({ id: buildings.id })
        .from(buildings)
        .where(and(eq(buildings.id, input.buildingId), eq(buildings.orgId, actor.orgId)))
        .limit(1);
      if (!b) throw new AppError("VALIDATION", "Building not found.");
    }

    const category = input.kind === "expense" ? await ensureCategory(tx, actor, input.category!) : null;

    const voucherNo = `V-${String(await nextCounter(tx, actor.orgId, "voucher", 1)).padStart(6, "0")}`;
    const title = input.title ?? KIND_TITLE[input.kind];
    const [row] = await tx
      .insert(financeEntries)
      .values({
        orgId: actor.orgId,
        kind: input.kind,
        fund: input.fund,
        accountId: account.id,
        buildingId: input.buildingId,
        categoryId: category?.id ?? null,
        voucherNo,
        title,
        amountPaisa: input.amount,
        entryDate: input.entryDate,
        note: input.note,
        requestId: input.requestId,
        createdBy: actor.membershipId,
      })
      .returning({ id: financeEntries.id });

    await writeAudit(tx, {
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      action: `finance.${input.kind}`,
      entityType: "finance_entry",
      entityId: row.id,
      after: {
        voucherNo,
        title,
        category: category?.name ?? null,
        amountPaisa: input.amount,
        fund: input.fund,
        account: account.name,
        buildingId: input.buildingId,
        entryDate: input.entryDate,
        note: input.note,
      },
    });
    return { id: row.id, voucherNo, duplicate: false };
  });
}

/**
 * Money moved from one cash box / bKash / bank to another (e.g. bKash cashed out and handed over as cash).
 * Saves a transfer_out and a transfer_in row with the amount that arrived; when less arrived, the difference
 * is a transfer_waste row on the first cash box (gone to Waste, no account pays it). All share transfer_id.
 */
export async function createTransfer(actor: SessionUser, input: TransferInput): Promise<SavedEntry> {
  assertRole(actor, "admin");
  const dateError = entryDateError(input.entryDate);
  if (dateError) throw new AppError("VALIDATION", dateError);
  let split: ReturnType<typeof splitTransfer>;
  try {
    split = splitTransfer(input.fromAmount, input.toAmount);
  } catch (e) {
    throw new AppError("VALIDATION", (e as Error).message);
  }

  const [existing] = await db()
    .select({ id: financeEntries.id, voucherNo: financeEntries.voucherNo })
    .from(financeEntries)
    .where(and(eq(financeEntries.orgId, actor.orgId), eq(financeEntries.requestId, input.requestId)))
    .limit(1);
  if (existing) return { ...existing, duplicate: true };

  return db().transaction(async (tx) => {
    const accounts = await tx
      .select()
      .from(paymentAccounts)
      .where(
        and(
          eq(paymentAccounts.orgId, actor.orgId),
          inArray(paymentAccounts.id, [input.fromAccountId, input.toAccountId]),
        ),
      );
    const from = accounts.find((a) => a.id === input.fromAccountId);
    const to = accounts.find((a) => a.id === input.toAccountId);
    if (!from || !from.isActive || !to || !to.isActive)
      throw new AppError("VALIDATION", "Choose two active cash / bKash / bank accounts.");
    if (from.id === to.id) throw new AppError("VALIDATION", "Choose two different accounts.");

    const transferId = randomUUID();
    const common = {
      orgId: actor.orgId,
      entryDate: input.entryDate,
      note: input.note,
      transferId,
      createdBy: actor.membershipId,
    };
    const outVoucher = await nextVoucher(tx, actor.orgId);
    const [out] = await tx
      .insert(financeEntries)
      .values({
        ...common,
        kind: "transfer_out",
        fund: null,
        accountId: from.id,
        voucherNo: outVoucher,
        title: `Transfer to ${to.name}`,
        amountPaisa: split.movedPaisa,
        requestId: input.requestId,
      })
      .returning({ id: financeEntries.id });
    const inVoucher = await nextVoucher(tx, actor.orgId);
    await tx.insert(financeEntries).values({
      ...common,
      kind: "transfer_in",
      fund: null,
      accountId: to.id,
      voucherNo: inVoucher,
      title: `Transfer from ${from.name}`,
      amountPaisa: split.movedPaisa,
    });
    let chargeVoucher: string | null = null;
    const chargeTitle = input.chargeTitle ?? DEFAULT_WASTE_TITLE;
    if (split.chargePaisa > 0) {
      chargeVoucher = await nextVoucher(tx, actor.orgId);
      await tx.insert(financeEntries).values({
        ...common,
        kind: "transfer_waste",
        fund: null,
        accountId: from.id,
        voucherNo: chargeVoucher,
        title: chargeTitle,
        amountPaisa: split.chargePaisa,
      });
    }

    await writeAudit(tx, {
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      action: "finance.transfer",
      entityType: "finance_entry",
      entityId: out.id,
      after: {
        voucherNo: outVoucher,
        from: from.name,
        to: to.name,
        sentPaisa: input.fromAmount,
        receivedPaisa: input.toAmount,
        chargePaisa: split.chargePaisa,
        chargeTitle: split.chargePaisa > 0 ? chargeTitle : null,
        chargeVoucher,
        entryDate: input.entryDate,
        note: input.note,
      },
    });
    return { id: out.id, voucherNo: outVoucher, duplicate: false };
  });
}

/** Cancel a wrong entry: the original stays (marked void) and an opposite entry is added today. */
export async function voidFinanceEntry(actor: SessionUser, input: VoidFinanceEntryInput): Promise<void> {
  assertRole(actor, "admin");
  await db().transaction(async (tx) => {
    const [entry] = await tx
      .select()
      .from(financeEntries)
      .where(and(eq(financeEntries.id, input.entryId), eq(financeEntries.orgId, actor.orgId)))
      .for("update")
      .limit(1);
    if (!entry || entry.reversesId) throw new AppError("NOT_FOUND", "Entry not found.");
    if (entry.voidedAt) throw new AppError("CONFLICT", "This entry is already cancelled.");

    // A transfer is cancelled as a whole: both sides and its charge.
    const group = entry.transferId
      ? await tx
          .select()
          .from(financeEntries)
          .where(
            and(
              eq(financeEntries.orgId, actor.orgId),
              eq(financeEntries.transferId, entry.transferId),
              isNull(financeEntries.reversesId),
              isNull(financeEntries.voidedAt),
            ),
          )
          .for("update")
      : [entry];
    for (const row of group) await voidOne(tx, actor, row, input.reason);
  });
}

async function voidOne(tx: Tx, actor: SessionUser, entry: typeof financeEntries.$inferSelect, reason: string) {
  {
    const input = { reason };
    const voucherNo = await nextVoucher(tx, actor.orgId);
    await tx.insert(financeEntries).values({
      orgId: entry.orgId,
      kind: entry.kind,
      fund: entry.fund,
      accountId: entry.accountId,
      buildingId: entry.buildingId,
      categoryId: entry.categoryId,
      voucherNo,
      title: `Cancelled ${entry.voucherNo}: ${entry.title}`,
      amountPaisa: -entry.amountPaisa,
      entryDate: dhakaDate(),
      note: input.reason,
      reversesId: entry.id,
      transferId: entry.transferId,
      createdBy: actor.membershipId,
    });
    await tx
      .update(financeEntries)
      .set({ voidedAt: new Date(), voidedBy: actor.membershipId, voidReason: input.reason })
      .where(eq(financeEntries.id, entry.id));

    await writeAudit(tx, {
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      action: "finance.void",
      entityType: "finance_entry",
      entityId: entry.id,
      before: {
        voucherNo: entry.voucherNo,
        kind: entry.kind,
        title: entry.title,
        amountPaisa: entry.amountPaisa,
        fund: entry.fund,
        entryDate: entry.entryDate,
      },
      after: { reason: input.reason, reversedBy: voucherNo },
    });
  }
}

export type EntryFilters = { period: Period; fund?: Fund; kind?: FinanceEntryKind };

/** What the admin typed in a month (the automatic opposite rows of cancelled entries are not listed). */
export async function listFinanceEntries(actor: SessionUser, f: EntryFilters) {
  assertRole(actor, "admin");
  const where = [
    eq(financeEntries.orgId, actor.orgId),
    isNull(financeEntries.reversesId),
    gte(financeEntries.entryDate, periodStart(f.period)),
    lte(financeEntries.entryDate, periodEnd(f.period)),
  ];
  if (f.fund) where.push(eq(financeEntries.fund, f.fund));
  if (f.kind) where.push(eq(financeEntries.kind, f.kind));
  return db()
    .select({
      id: financeEntries.id,
      voucherNo: financeEntries.voucherNo,
      kind: financeEntries.kind,
      fund: financeEntries.fund,
      transferId: financeEntries.transferId,
      title: financeEntries.title,
      amountPaisa: financeEntries.amountPaisa,
      entryDate: financeEntries.entryDate,
      note: financeEntries.note,
      voidedAt: financeEntries.voidedAt,
      voidReason: financeEntries.voidReason,
      category: expenseCategories.name,
      accountName: paymentAccounts.name,
      buildingCode: buildings.code,
      byName: memberships.fullName,
    })
    .from(financeEntries)
    .innerJoin(paymentAccounts, eq(paymentAccounts.id, financeEntries.accountId))
    .leftJoin(expenseCategories, eq(expenseCategories.id, financeEntries.categoryId))
    .leftJoin(buildings, eq(buildings.id, financeEntries.buildingId))
    .leftJoin(memberships, eq(memberships.id, financeEntries.createdBy))
    .where(and(...where))
    .orderBy(desc(financeEntries.entryDate), desc(financeEntries.createdAt))
    .limit(500);
}

// ---------------------------------------------------------------------------
// Building blocks (each is one grouped query)
// ---------------------------------------------------------------------------

type Range = { start: DateString; to: DateString };

/** The month as a date range. `to` never passes today, so "closing" of the current month is the balance now. */
function monthRange(period: Period): Range & { until: DateString | undefined } {
  const today = dhakaDate();
  const end = periodEnd(period);
  return { start: periodStart(period), to: end < today ? end : today, until: end < today ? undefined : today };
}

const moneyIn = sql`(${ledgerEntries.creditPaisa} - ${ledgerEntries.debitPaisa})`;
const charged = sql`(${ledgerEntries.debitPaisa} - ${ledgerEntries.creditPaisa})`;

/** Student money that reached each ledger head: before the range, and inside it. */
async function ledgerCash(orgId: string, r: Range) {
  return db()
    .select({
      head: ledgerEntries.head,
      sourceType: ledgerEntries.sourceType,
      before: sql`coalesce(sum(${moneyIn}) filter (where ${ledgerEntries.entryDate} < ${r.start}), 0)`.mapWith(num),
      during: sql`coalesce(sum(${moneyIn}) filter (where ${ledgerEntries.entryDate} >= ${r.start}), 0)`.mapWith(num),
    })
    .from(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.orgId, orgId),
        inArray(ledgerEntries.sourceType, [...CASH_SOURCES]),
        lte(ledgerEntries.entryDate, r.to),
      ),
    )
    .groupBy(ledgerEntries.head, ledgerEntries.sourceType);
}

/** Student credit moved between accounts inside the range, per head and the head named in the description. */
async function ledgerMoves(orgId: string, r: Range) {
  return db()
    .select({
      head: ledgerEntries.head,
      description: ledgerEntries.description,
      during: sql`coalesce(sum(${moneyIn}), 0)`.mapWith(num),
    })
    .from(ledgerEntries)
    .where(
      and(
        eq(ledgerEntries.orgId, orgId),
        eq(ledgerEntries.sourceType, "netting"),
        gte(ledgerEntries.entryDate, r.start),
        lte(ledgerEntries.entryDate, r.to),
      ),
    )
    .groupBy(ledgerEntries.head, ledgerEntries.description);
}

/** Everything in the ledger that belongs to billing month `period` (or to all months up to it). */
async function ledgerOfPeriod(orgId: string, period: Period, upTo = false) {
  const rows = await db()
    .select({
      head: ledgerEntries.head,
      sourceType: ledgerEntries.sourceType,
      amountPaisa: sql`coalesce(sum(${charged}), 0)`.mapWith(num),
    })
    .from(ledgerEntries)
    .where(
      and(eq(ledgerEntries.orgId, orgId), upTo ? lte(ledgerEntries.period, period) : eq(ledgerEntries.period, period)),
    )
    .groupBy(ledgerEntries.head, ledgerEntries.sourceType);
  return rows as { head: LedgerHead; sourceType: string; amountPaisa: Paisa }[];
}

/** Expenses and owner money per account and category: before the range, and inside it. */
async function financeSums(orgId: string, r: Range) {
  return db()
    .select({
      kind: financeEntries.kind,
      fund: financeEntries.fund,
      category: expenseCategories.name,
      before:
        sql`coalesce(sum(${financeEntries.amountPaisa}) filter (where ${financeEntries.entryDate} < ${r.start}), 0)`.mapWith(
          num,
        ),
      during:
        sql`coalesce(sum(${financeEntries.amountPaisa}) filter (where ${financeEntries.entryDate} >= ${r.start}), 0)`.mapWith(
          num,
        ),
    })
    .from(financeEntries)
    .leftJoin(expenseCategories, eq(expenseCategories.id, financeEntries.categoryId))
    .where(
      and(
        eq(financeEntries.orgId, orgId),
        lte(financeEntries.entryDate, r.to),
        // Transfers only move money between cash boxes: no account (fund) changes.
        notInArray(financeEntries.kind, [...TRANSFER_KINDS]),
      ),
    )
    .groupBy(financeEntries.kind, financeEntries.fund, expenseCategories.name)
    .then((rows) => rows.map((r) => ({ ...r, fund: r.fund as Fund })));
}

export type Wallet = {
  id: string;
  name: string;
  method: PaymentMethod;
  openingPaisa: Paisa;
  inPaisa: Paisa;
  outPaisa: Paisa;
  closingPaisa: Paisa;
};

/** How much is in the cash box, each bKash / Nagad number and each bank account. */
async function walletBalances(orgId: string, r: Range): Promise<Wallet[]> {
  const split = (date: unknown, amount: unknown) => ({
    before: sql`coalesce(sum(${amount}) filter (where ${date} < ${r.start}::date), 0)`.mapWith(num),
    during: sql`coalesce(sum(${amount}) filter (where ${date} >= ${r.start}::date), 0)`.mapWith(num),
  });
  // A cancelled payment leaves the box on the day it was cancelled, like its ledger rows.
  const voidDate = sql`(${payments.voidedAt} at time zone 'Asia/Dhaka')::date`;
  const [accounts, paid, voided, refunded, entries] = await Promise.all([
    db()
      .select({ id: paymentAccounts.id, name: paymentAccounts.name, method: paymentAccounts.method })
      .from(paymentAccounts)
      .where(eq(paymentAccounts.orgId, orgId))
      .orderBy(asc(paymentAccounts.method), asc(paymentAccounts.name)),
    db()
      .select({ id: payments.accountId, ...split(payments.paidDate, payments.amountPaisa) })
      .from(payments)
      .where(and(eq(payments.orgId, orgId), lte(payments.paidDate, r.to)))
      .groupBy(payments.accountId),
    db()
      .select({ id: payments.accountId, ...split(voidDate, payments.amountPaisa) })
      .from(payments)
      .where(and(eq(payments.orgId, orgId), sql`${voidDate} <= ${r.to}::date`))
      .groupBy(payments.accountId),
    db()
      .select({ id: refunds.accountId, ...split(refunds.paidDate, refunds.amountPaisa) })
      .from(refunds)
      .where(and(eq(refunds.orgId, orgId), lte(refunds.paidDate, r.to)))
      .groupBy(refunds.accountId),
    db()
      .select({
        id: financeEntries.accountId,
        kind: financeEntries.kind,
        ...split(financeEntries.entryDate, financeEntries.amountPaisa),
      })
      .from(financeEntries)
      .where(and(eq(financeEntries.orgId, orgId), lte(financeEntries.entryDate, r.to)))
      .groupBy(financeEntries.accountId, financeEntries.kind),
  ]);

  return accounts.map((a) => {
    const w = { ...a, openingPaisa: 0, inPaisa: 0, outPaisa: 0, closingPaisa: 0 };
    const add = (row: { id: string; before: number; during: number } | undefined, sign: 1 | -1) => {
      if (!row) return;
      w.openingPaisa += sign * row.before;
      if (sign * row.during >= 0) w.inPaisa += sign * row.during;
      else w.outPaisa += -sign * row.during;
    };
    add(
      paid.find((x) => x.id === a.id),
      1,
    );
    add(
      voided.find((x) => x.id === a.id),
      -1,
    );
    add(
      refunded.find((x) => x.id === a.id),
      -1,
    );
    for (const e of entries.filter((x) => x.id === a.id)) add(e, walletSign(e.kind));
    w.closingPaisa = w.openingPaisa + w.inPaisa - w.outPaisa;
    return w;
  });
}

/**
 * Money gone to Waste (what did not arrive in transfers, e.g. a bKash cash-out charge): before the range and
 * inside it. It left a cash box, but none of the three accounts paid it.
 */
async function wasteSums(orgId: string, r: Range) {
  const [row] = await db()
    .select({
      before:
        sql`coalesce(sum(${financeEntries.amountPaisa}) filter (where ${financeEntries.entryDate} < ${r.start}), 0)`.mapWith(
          num,
        ),
      during:
        sql`coalesce(sum(${financeEntries.amountPaisa}) filter (where ${financeEntries.entryDate} >= ${r.start}), 0)`.mapWith(
          num,
        ),
    })
    .from(financeEntries)
    .where(
      and(
        eq(financeEntries.orgId, orgId),
        eq(financeEntries.kind, "transfer_waste"),
        lte(financeEntries.entryDate, r.to),
      ),
    );
  const before = row?.before ?? 0;
  const during = row?.during ?? 0;
  return { openingPaisa: before, duringPaisa: during, closingPaisa: before + during };
}

/** Meals of one month: eaten (up to today) and expected (if nobody had turned a meal off), with their money value. */
async function mealMonth(orgId: string, period: Period, until: DateString | undefined) {
  const [effective, eaten, expected] = await Promise.all([
    getEffectiveRates(db(), orgId, period),
    computeMealCounts(db(), orgId, period, null, { until }),
    computeMealCounts(db(), orgId, period, null, { allOn: true }),
  ]);
  const total = (rows: typeof eaten) => ({
    meals: rows.reduce((s, r) => s + r.breakfast + r.lunch + r.dinner, 0),
    halfUnits: rows.reduce((s, r) => s + r.halfUnits, 0),
    costPaisa: effective ? rows.reduce((s, r) => s + mealCost(r, effective.rates), 0) : 0,
  });
  return { eaten: total(eaten), expected: total(expected), students: expected.length, ratesMissing: !effective };
}

/** Each account's totals out of the grouped rows above. */
function fundTotals(
  cash: Awaited<ReturnType<typeof ledgerCash>>,
  sums: Awaited<ReturnType<typeof financeSums>>,
  moves: Awaited<ReturnType<typeof ledgerMoves>> = [],
) {
  const out = Object.fromEntries(
    FUNDS.map((f) => [
      f,
      {
        fund: f,
        openingPaisa: 0,
        studentInPaisa: 0,
        movedPaisa: 0,
        movedWith: {} as Partial<Record<Fund, Paisa>>,
        refundedPaisa: 0,
        ownerInPaisa: 0,
        ownerOutPaisa: 0,
        expensePaisa: 0,
        expenses: [] as { name: string; amountPaisa: Paisa }[],
        closingPaisa: 0,
      },
    ]),
  ) as Record<Fund, FundMovement & { openingPaisa: Paisa; expensePaisa: Paisa; closingPaisa: Paisa }>;

  for (const r of cash) {
    const t = out[fundOfHead(r.head)];
    t.openingPaisa += r.before;
    if (r.sourceType === "netting") t.movedPaisa += r.during;
    else if (r.sourceType === "refund") t.refundedPaisa += -r.during;
    else t.studentInPaisa += r.during;
  }
  for (const r of moves) {
    const own = fundOfHead(r.head as LedgerHead);
    const other = nettingOtherFund(r.description);
    if (!other || other === own || r.during === 0) continue;
    const w = out[own].movedWith!;
    w[other] = (w[other] ?? 0) + r.during;
  }
  for (const r of sums) {
    const t = out[r.fund];
    t.openingPaisa += effect(r.kind, r.before);
    if (r.kind === "owner_deposit") t.ownerInPaisa += r.during;
    else if (r.kind === "owner_withdraw") t.ownerOutPaisa += r.during;
    else {
      t.expensePaisa += r.during;
      if (r.during !== 0) t.expenses.push({ name: r.category ?? "Other", amountPaisa: r.during });
    }
  }
  for (const f of FUNDS) {
    const t = out[f];
    t.expenses.sort((a, b) => b.amountPaisa - a.amountPaisa);
    t.closingPaisa =
      t.openingPaisa +
      t.studentInPaisa +
      t.movedPaisa -
      t.refundedPaisa +
      t.ownerInPaisa -
      t.ownerOutPaisa -
      t.expensePaisa;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Overview (dashboard)
// ---------------------------------------------------------------------------

export async function getFinanceOverview(actor: SessionUser, period: Period) {
  assertRole(actor, "admin");
  const orgId = actor.orgId;
  const range = monthRange(period);

  const [cash, sums, month, wallets, meals, studentRows, [tokenCount], moves, waste] = await Promise.all([
    ledgerCash(orgId, range),
    financeSums(orgId, range),
    ledgerOfPeriod(orgId, period),
    walletBalances(orgId, range),
    mealMonth(orgId, period, range.until),
    // What every student owes or has with the hostel right now, per head.
    db()
      .select({
        studentId: ledgerEntries.studentId,
        status: students.status,
        head: ledgerEntries.head,
        balance: sql`coalesce(sum(${charged}), 0)`.mapWith(num),
        paid: sql`coalesce(sum(${moneyIn}) filter (where ${ledgerEntries.sourceType} in ('payment','payment_void','netting','opening_payment')), 0)`.mapWith(
          num,
        ),
      })
      .from(ledgerEntries)
      .innerJoin(students, eq(students.id, ledgerEntries.studentId))
      .where(eq(ledgerEntries.orgId, orgId))
      .groupBy(ledgerEntries.studentId, students.status, ledgerEntries.head),
    db()
      .select({ n: sql`count(*)`.mapWith(num) })
      .from(tokens)
      .where(and(eq(tokens.orgId, orgId), eq(tokens.period, period))),
    ledgerMoves(orgId, range),
    wasteSums(orgId, range),
  ]);

  const totals = fundTotals(cash, sums, moves);
  const income = chargedIncome(month);
  income.meal += meals.eaten.costPaisa;

  const dueNow = zeroFunds();
  const creditNow = zeroFunds();
  let advanceHeldPaisa = 0;
  for (const r of studentRows) {
    if (r.balance > 0) dueNow[fundOfHead(r.head)] += r.balance;
    else creditNow[fundOfHead(r.head)] += -r.balance;
    if (r.head === "advance" && r.status === "active") advanceHeldPaisa += Math.max(0, r.paid);
  }

  const of = (head: LedgerHead, sources: string[]) =>
    month.filter((r) => r.head === head && sources.includes(r.sourceType)).reduce((s, r) => s + r.amountPaisa, 0);
  const receivedFor = (heads: LedgerHead[]) =>
    -month.filter((r) => heads.includes(r.head) && isCash(r.sourceType)).reduce((s, r) => s + r.amountPaisa, 0);

  const accounts = FUNDS.map((f) => ({
    ...totals[f],
    incomePaisa: income[f],
    profitPaisa: income[f] - totals[f].expensePaisa,
    dueNowPaisa: dueNow[f],
    creditNowPaisa: creditNow[f],
  }));

  return {
    period,
    asOf: range.to,
    isCurrent: period === currentPeriod(),
    accounts,
    totals: {
      incomePaisa: sumFunds(income),
      expensePaisa: accounts.reduce((s, a) => s + a.expensePaisa, 0),
      profitPaisa: accounts.reduce((s, a) => s + a.profitPaisa, 0),
      inHandPaisa: wallets.reduce((s, w) => s + w.closingPaisa, 0),
      /** Gone in transfers; the three accounts together = money in hand + this. */
      wastePaisa: waste.closingPaisa,
      accountsPaisa: accounts.reduce((s, a) => s + a.closingPaisa, 0),
      ownerInPaisa: accounts.reduce((s, a) => s + a.ownerInPaisa, 0),
      ownerOutPaisa: accounts.reduce((s, a) => s + a.ownerOutPaisa, 0),
    },
    rent: {
      tokens: tokenCount?.n ?? 0,
      expectedPaisa: of("rent", ["token", "admission"]),
      changedPaisa: of("rent", ["adjustment", "leave"]),
      receivedPaisa: receivedFor(["rent"]),
      advanceHeldPaisa,
    },
    meal: {
      ...meals,
      /** Deposit and meal bills of this month that students have paid. */
      receivedPaisa: receivedFor(["meal", "baburchi"]),
      costPerMealPaisa:
        meals.eaten.halfUnits > 0 && totals.meal.expensePaisa !== 0
          ? Math.round((totals.meal.expensePaisa * 2) / meals.eaten.halfUnits)
          : null,
    },
    service: {
      chargedPaisa: income.service,
      receivedPaisa: receivedFor(["service_charge", "other"]),
    },
    wallets,
    waste,
  };
}
export type FinanceOverview = Awaited<ReturnType<typeof getFinanceOverview>>;

// ---------------------------------------------------------------------------
// Cash book of one account
// ---------------------------------------------------------------------------

export type CashbookRow = {
  key: string;
  date: DateString;
  text: string;
  detail: string | null;
  ref: string | null;
  href: string | null;
  /** + money in, − money out. */
  amountPaisa: Paisa;
};

const CASH_TEXT: Record<string, string> = {
  payment: "Payment",
  payment_void: "Payment cancelled",
  netting: "Student's credit moved between accounts",
  refund: "Refund",
};

/** Cash-book wording; for credit moved between accounts it names the other account. */
function cashText(sourceType: string, amountPaisa: Paisa, notes: string | null, fund: Fund): string {
  if (sourceType === "netting") {
    const others = [
      ...new Set(
        (notes ?? "")
          .split("|")
          .map(nettingOtherFund)
          .filter((f): f is Fund => !!f && f !== fund),
      ),
    ];
    if (others.length) {
      const names = others.map((f) => FUND_LABEL[f]).join(" / ");
      return amountPaisa >= 0
        ? `Student's extra money from ${names} paid a due here`
        : `Student's extra money kept here paid a due in ${names}`;
    }
  }
  return CASH_TEXT[sourceType] ?? sourceType;
}

export async function getCashbook(actor: SessionUser, fund: Fund, period: Period) {
  assertRole(actor, "admin");
  const orgId = actor.orgId;
  const range = monthRange(period);
  const heads = LEDGER_HEADS.filter((h) => fundOfHead(h) === fund);

  const [cash, sums, ledgerRows, entryRows] = await Promise.all([
    ledgerCash(orgId, range),
    financeSums(orgId, range),
    db()
      .select({
        date: ledgerEntries.entryDate,
        sourceType: ledgerEntries.sourceType,
        sourceId: ledgerEntries.sourceId,
        studentId: ledgerEntries.studentId,
        studentName: students.fullName,
        studentCode: students.studentCode,
        receiptNo: payments.receiptNo,
        amountPaisa: sql`sum(${moneyIn})`.mapWith(num),
        notes: sql<string | null>`string_agg(distinct ${ledgerEntries.description}, '|')`,
        at: sql<string>`min(${ledgerEntries.createdAt})`,
      })
      .from(ledgerEntries)
      .innerJoin(students, eq(students.id, ledgerEntries.studentId))
      .leftJoin(
        payments,
        and(eq(payments.id, ledgerEntries.sourceId), inArray(ledgerEntries.sourceType, ["payment", "payment_void"])),
      )
      .where(
        and(
          eq(ledgerEntries.orgId, orgId),
          inArray(ledgerEntries.sourceType, [...CASH_SOURCES]),
          inArray(ledgerEntries.head, heads),
          gte(ledgerEntries.entryDate, range.start),
          lte(ledgerEntries.entryDate, range.to),
        ),
      )
      .groupBy(
        ledgerEntries.entryDate,
        ledgerEntries.sourceType,
        ledgerEntries.sourceId,
        ledgerEntries.studentId,
        students.fullName,
        students.studentCode,
        payments.receiptNo,
      ),
    db()
      .select({
        id: financeEntries.id,
        date: financeEntries.entryDate,
        kind: financeEntries.kind,
        title: financeEntries.title,
        voucherNo: financeEntries.voucherNo,
        amountPaisa: financeEntries.amountPaisa,
        category: expenseCategories.name,
        accountName: paymentAccounts.name,
        at: financeEntries.createdAt,
      })
      .from(financeEntries)
      .innerJoin(paymentAccounts, eq(paymentAccounts.id, financeEntries.accountId))
      .leftJoin(expenseCategories, eq(expenseCategories.id, financeEntries.categoryId))
      .where(
        and(
          eq(financeEntries.orgId, orgId),
          eq(financeEntries.fund, fund),
          gte(financeEntries.entryDate, range.start),
          lte(financeEntries.entryDate, range.to),
        ),
      ),
  ]);

  const rows: (CashbookRow & { at: string })[] = [
    ...ledgerRows
      .filter((r) => r.amountPaisa !== 0)
      .map((r) => ({
        key: `l-${r.sourceType}-${r.sourceId ?? r.studentId}-${r.date}`,
        date: r.date,
        text: `${cashText(r.sourceType, r.amountPaisa, r.notes, fund)} · ${r.studentName}`,
        detail: `ID ${r.studentCode}`,
        ref: r.receiptNo,
        href: r.receiptNo && r.sourceId ? `/receipts/${r.sourceId}` : null,
        amountPaisa: r.amountPaisa,
        at: new Date(r.at).toISOString(),
      })),
    ...entryRows.map((r) => ({
      key: `e-${r.id}`,
      date: r.date,
      text: r.title,
      detail: [r.kind === "expense" ? r.category : KIND_TITLE[r.kind], r.accountName].filter(Boolean).join(" · "),
      ref: r.voucherNo,
      href: null,
      amountPaisa: effect(r.kind, r.amountPaisa),
      at: r.at.toISOString(),
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));

  const t = fundTotals(cash, sums)[fund];
  return { fund, period, asOf: range.to, openingPaisa: t.openingPaisa, closingPaisa: t.closingPaisa, rows };
}

/**
 * Cash book of one cash box / bKash number / bank account: every taka that came in or went out of it,
 * whichever of the three accounts it belongs to. Transfers between cash boxes show here.
 */
export async function getWalletCashbook(actor: SessionUser, walletId: string, period: Period) {
  assertRole(actor, "admin");
  const orgId = actor.orgId;
  const range = monthRange(period);
  const voidDate = sql<string>`((${payments.voidedAt} at time zone 'Asia/Dhaka')::date)::text`;
  const [wallets, paid, voided, refunded, entryRows] = await Promise.all([
    walletBalances(orgId, range),
    db()
      .select({
        id: payments.id,
        date: payments.paidDate,
        receiptNo: payments.receiptNo,
        amountPaisa: payments.amountPaisa,
        studentName: students.fullName,
        studentCode: students.studentCode,
        at: payments.createdAt,
      })
      .from(payments)
      .innerJoin(students, eq(students.id, payments.studentId))
      .where(
        and(
          eq(payments.orgId, orgId),
          eq(payments.accountId, walletId),
          gte(payments.paidDate, range.start),
          lte(payments.paidDate, range.to),
        ),
      ),
    db()
      .select({
        id: payments.id,
        date: voidDate,
        receiptNo: payments.receiptNo,
        amountPaisa: payments.amountPaisa,
        studentName: students.fullName,
        studentCode: students.studentCode,
        at: payments.voidedAt,
      })
      .from(payments)
      .innerJoin(students, eq(students.id, payments.studentId))
      .where(
        and(
          eq(payments.orgId, orgId),
          eq(payments.accountId, walletId),
          sql`${payments.voidedAt} is not null`,
          sql`(${payments.voidedAt} at time zone 'Asia/Dhaka')::date >= ${range.start}::date`,
          sql`(${payments.voidedAt} at time zone 'Asia/Dhaka')::date <= ${range.to}::date`,
        ),
      ),
    db()
      .select({
        id: refunds.id,
        date: refunds.paidDate,
        amountPaisa: refunds.amountPaisa,
        studentName: students.fullName,
        studentCode: students.studentCode,
        at: refunds.createdAt,
      })
      .from(refunds)
      .innerJoin(students, eq(students.id, refunds.studentId))
      .where(
        and(
          eq(refunds.orgId, orgId),
          eq(refunds.accountId, walletId),
          gte(refunds.paidDate, range.start),
          lte(refunds.paidDate, range.to),
        ),
      ),
    db()
      .select({
        id: financeEntries.id,
        date: financeEntries.entryDate,
        kind: financeEntries.kind,
        fund: financeEntries.fund,
        title: financeEntries.title,
        voucherNo: financeEntries.voucherNo,
        amountPaisa: financeEntries.amountPaisa,
        category: expenseCategories.name,
        at: financeEntries.createdAt,
      })
      .from(financeEntries)
      .leftJoin(expenseCategories, eq(expenseCategories.id, financeEntries.categoryId))
      .where(
        and(
          eq(financeEntries.orgId, orgId),
          eq(financeEntries.accountId, walletId),
          gte(financeEntries.entryDate, range.start),
          lte(financeEntries.entryDate, range.to),
        ),
      ),
  ]);
  const wallet = wallets.find((x) => x.id === walletId);
  if (!wallet) throw new AppError("NOT_FOUND", "Account not found.");
  const iso = (d: Date | string | null) => (d ? new Date(d).toISOString() : "");

  const rows: (CashbookRow & { at: string })[] = [
    ...paid.map((r) => ({
      key: `p-${r.id}`,
      date: r.date,
      text: `Payment · ${r.studentName}`,
      detail: `ID ${r.studentCode}`,
      ref: r.receiptNo,
      href: `/receipts/${r.id}`,
      amountPaisa: r.amountPaisa,
      at: iso(r.at),
    })),
    ...voided.map((r) => ({
      key: `pv-${r.id}`,
      date: r.date,
      text: `Payment cancelled · ${r.studentName}`,
      detail: `ID ${r.studentCode}`,
      ref: r.receiptNo,
      href: `/receipts/${r.id}`,
      amountPaisa: -r.amountPaisa,
      at: iso(r.at),
    })),
    ...refunded.map((r) => ({
      key: `r-${r.id}`,
      date: r.date,
      text: `Given back to student · ${r.studentName}`,
      detail: `ID ${r.studentCode}`,
      ref: null,
      href: null,
      amountPaisa: -r.amountPaisa,
      at: iso(r.at),
    })),
    ...entryRows.map((r) => ({
      key: `e-${r.id}`,
      date: r.date,
      text: r.title,
      detail: [r.kind === "expense" ? r.category : KIND_TITLE[r.kind], r.fund ? FUND_LABEL[r.fund] : null]
        .filter(Boolean)
        .join(" · "),
      ref: r.voucherNo,
      href: null,
      amountPaisa: walletSign(r.kind) * r.amountPaisa,
      at: iso(r.at),
    })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));

  return {
    wallet: { id: wallet.id, name: wallet.name, method: wallet.method },
    period,
    asOf: range.to,
    openingPaisa: wallet.openingPaisa,
    closingPaisa: wallet.closingPaisa,
    rows,
  };
}

// ---------------------------------------------------------------------------
// Profit & loss and balance sheet
// ---------------------------------------------------------------------------

/** First month the hostel has any seat in the software (meals are counted from there). */
async function firstPeriod(orgId: string, fallback: Period): Promise<Period> {
  const [row] = await db()
    .select({ first: sql<string | null>`min(${seatAssignments.startDate})` })
    .from(seatAssignments)
    .where(eq(seatAssignments.orgId, orgId));
  const first = row?.first ? periodOf(String(row.first).slice(0, 10)) : fallback;
  return first < fallback ? first : fallback;
}

export async function getStatements(actor: SessionUser, period: Period) {
  assertRole(actor, "admin");
  const orgId = actor.orgId;
  const range = monthRange(period);

  const months: Period[] = [];
  for (let p = await firstPeriod(orgId, period); p <= period; p = addMonths(p, 1)) months.push(p);

  const [sums, monthLedger, allLedger, wallets, matrix, mealMonths, waste] = await Promise.all([
    financeSums(orgId, range),
    ledgerOfPeriod(orgId, period),
    ledgerOfPeriod(orgId, period, true),
    walletBalances(orgId, range),
    // Per student: charges of months up to this one, and money received up to the last day.
    db()
      .select({
        studentId: ledgerEntries.studentId,
        isCash: sql<boolean>`${ledgerEntries.sourceType} in ('payment','payment_void','netting','refund')`,
        chargedPaisa: sql`coalesce(sum(${charged}) filter (where ${ledgerEntries.period} <= ${period}), 0)`.mapWith(
          num,
        ),
        paidPaisa: sql`coalesce(sum(${moneyIn}) filter (where ${ledgerEntries.entryDate} <= ${range.to}), 0)`.mapWith(
          num,
        ),
      })
      .from(ledgerEntries)
      .where(eq(ledgerEntries.orgId, orgId))
      .groupBy(
        ledgerEntries.studentId,
        sql`${ledgerEntries.sourceType} in ('payment','payment_void','netting','refund')`,
      ),
    // ponytail: one meal count per month since the start; store monthly snapshots if this page gets slow.
    Promise.all(months.map((p) => mealMonth(orgId, p, p === period ? range.until : undefined))),
    wasteSums(orgId, range),
  ]);

  // ---- profit & loss ----
  const thisMeals = mealMonths[mealMonths.length - 1];
  const eatenAllPaisa = mealMonths.reduce((s, m) => s + m.eaten.costPaisa, 0);
  const incomeMonth = chargedIncome(monthLedger);
  const incomeAll = chargedIncome(allLedger);
  const otherMeal = { month: incomeMonth.meal, all: incomeAll.meal };
  incomeMonth.meal += thisMeals.eaten.costPaisa;
  incomeAll.meal += eatenAllPaisa;

  const expenseMonth = zeroFunds();
  const expenseAll = zeroFunds();
  const categories = new Map<string, { name: string; fund: Fund; monthPaisa: Paisa; allPaisa: Paisa }>();
  let ownerIn = 0;
  let ownerOut = 0;
  for (const r of sums) {
    if (r.kind === "owner_deposit") ownerIn += r.before + r.during;
    else if (r.kind === "owner_withdraw") ownerOut += r.before + r.during;
    else {
      expenseMonth[r.fund] += r.during;
      expenseAll[r.fund] += r.before + r.during;
      const name = r.category ?? "Other";
      const key = `${r.fund}|${name}`;
      const c = categories.get(key) ?? { name, fund: r.fund, monthPaisa: 0, allPaisa: 0 };
      c.monthPaisa += r.during;
      c.allPaisa += r.before + r.during;
      categories.set(key, c);
    }
  }
  const profitAllPaisa = sumFunds(incomeAll) - sumFunds(expenseAll);

  // ---- balance sheet ----
  const perStudent = new Map<string, Paisa>();
  for (const r of matrix) {
    const net = r.isCash ? -r.paidPaisa : r.chargedPaisa;
    perStudent.set(r.studentId, (perStudent.get(r.studentId) ?? 0) + net);
  }
  let receivablePaisa = 0;
  let studentCreditPaisa = 0;
  for (const v of perStudent.values()) {
    if (v > 0) receivablePaisa += v;
    else studentCreditPaisa += -v;
  }
  const sumAll = (pick: (r: (typeof allLedger)[number]) => boolean) =>
    allLedger.filter(pick).reduce((s, r) => s + r.amountPaisa, 0);
  // The advance is the student's money: whatever was charged as advance has to be given back one day.
  const advancePaisa = sumAll(
    (r) => r.head === "advance" && !isCash(r.sourceType) && r.sourceType !== "opening_payment",
  );
  // Meal money billed (deposits + settlements) minus the meals really eaten = billed for days still to come.
  const mealAheadPaisa =
    sumAll((r) => r.head === "meal" && ["token", "admission", "meal_settlement"].includes(r.sourceType)) -
    eatenAllPaisa;
  const openingPaisa =
    sumAll((r) => r.sourceType === "opening" || r.sourceType === "opening_payment") -
    sumAll((r) => r.head === "advance" && r.sourceType === "opening");

  const cashPaisa = wallets.reduce((s, w) => s + w.closingPaisa, 0);
  const assetsPaisa = cashPaisa + receivablePaisa + Math.max(0, -mealAheadPaisa);
  const liabilitiesPaisa = advancePaisa + studentCreditPaisa + Math.max(0, mealAheadPaisa);
  const equityPaisa = assetsPaisa - liabilitiesPaisa;
  const ownerNetPaisa = ownerIn - ownerOut;

  return {
    period,
    asOf: range.to,
    profitLoss: {
      income: FUNDS.map((f) => ({ fund: f, monthPaisa: incomeMonth[f], allPaisa: incomeAll[f] })),
      mealsEaten: { monthPaisa: thisMeals.eaten.costPaisa, allPaisa: eatenAllPaisa, meals: thisMeals.eaten.meals },
      otherMeal,
      expenses: [...categories.values()]
        // A cancelled entry and its opposite row add up to 0: nothing to show.
        .filter((c) => c.monthPaisa !== 0 || c.allPaisa !== 0)
        .sort((a, b) => FUNDS.indexOf(a.fund) - FUNDS.indexOf(b.fund) || b.allPaisa - a.allPaisa),
      expenseByFund: FUNDS.map((f) => ({ fund: f, monthPaisa: expenseMonth[f], allPaisa: expenseAll[f] })),
      profitByFund: FUNDS.map((f) => ({
        fund: f,
        monthPaisa: incomeMonth[f] - expenseMonth[f],
        allPaisa: incomeAll[f] - expenseAll[f],
      })),
      profitMonthPaisa: sumFunds(incomeMonth) - sumFunds(expenseMonth),
      profitAllPaisa,
      ratesMissing: mealMonths.some((m) => m.ratesMissing && m.eaten.meals > 0),
    },
    balanceSheet: {
      wallets,
      cashPaisa,
      receivablePaisa,
      mealNotBilledPaisa: Math.max(0, -mealAheadPaisa),
      assetsPaisa,
      advancePaisa,
      studentCreditPaisa,
      mealAheadPaisa: Math.max(0, mealAheadPaisa),
      liabilitiesPaisa,
      equityPaisa,
      ownerInPaisa: ownerIn,
      ownerOutPaisa: ownerOut,
      profitAllPaisa,
      openingPaisa,
      /** Money gone in transfers (Waste): a loss no account paid, so it lowers the owner's equity. */
      wastePaisa: waste.closingPaisa,
      /** Should be 0: anything else means the books do not explain themselves. */
      differencePaisa: equityPaisa - (ownerNetPaisa + profitAllPaisa + openingPaisa - waste.closingPaisa),
    },
  };
}
export type Statements = Awaited<ReturnType<typeof getStatements>>;

// ---------------------------------------------------------------------------
// Income statement of each account (page + Excel)
// ---------------------------------------------------------------------------

/** Earned, spent and profit of each account for the last `count` months up to `period` (oldest first). */
async function monthlyTrend(orgId: string, period: Period, count: number) {
  const first = await firstPeriod(orgId, period);
  const months: Period[] = [];
  for (let p = addMonths(period, -(count - 1)); p <= period; p = addMonths(p, 1)) if (p >= first) months.push(p);
  return Promise.all(
    months.map(async (p) => {
      const range = monthRange(p);
      const [ledger, sums, meals] = await Promise.all([
        ledgerOfPeriod(orgId, p),
        financeSums(orgId, range),
        mealMonth(orgId, p, range.until),
      ]);
      const income = chargedIncome(ledger);
      income.meal += meals.eaten.costPaisa;
      const spent = zeroFunds();
      for (const r of sums) if (r.kind === "expense") spent[r.fund] += r.during;
      return {
        period: p,
        funds: FUNDS.map((f) => ({
          fund: f,
          earnedPaisa: income[f],
          spentPaisa: spent[f],
          profitPaisa: income[f] - spent[f],
        })),
      };
    }),
  );
}

export async function getIncomeStatement(actor: SessionUser, period: Period) {
  assertRole(actor, "admin");
  const orgId = actor.orgId;
  const [st, ov, entries, monthLedger, allLedger, trend] = await Promise.all([
    getStatements(actor, period),
    getFinanceOverview(actor, period),
    listFinanceEntries(actor, { period }),
    ledgerOfPeriod(orgId, period),
    ledgerOfPeriod(orgId, period, true),
    monthlyTrend(orgId, period, 6),
  ]);
  const pl = st.profitLoss;
  const lines = incomeLines(monthLedger, allLedger, pl.mealsEaten);

  const accounts = FUNDS.map((f) => {
    const a = ov.accounts.find((x) => x.fund === f)!;
    const income = lines[f];
    const expenses: StatementLine[] = pl.expenses
      .filter((e) => e.fund === f)
      .map((e) => ({ key: `exp-${e.name}`, label: e.name, monthPaisa: e.monthPaisa, allPaisa: e.allPaisa }));
    const earned = sumLines(income);
    const spent = sumLines(expenses);
    const memo: { label: string; value: string; tone?: "ok" | "bad" }[] = [];
    if (f === "rent") {
      memo.push(
        { label: `Rent expected (${ov.rent.tokens} tokens)`, value: formatTaka(ov.rent.expectedPaisa) },
        { label: "Rent received for this month", value: formatTaka(ov.rent.receivedPaisa), tone: "ok" },
        {
          label: "Rent not received yet",
          value: formatTaka(Math.max(0, ov.rent.expectedPaisa + ov.rent.changedPaisa - ov.rent.receivedPaisa)),
          tone: "bad",
        },
        { label: "Advance held (students' money, not income)", value: formatTaka(ov.rent.advanceHeldPaisa) },
      );
    } else if (f === "meal") {
      memo.push(
        {
          label: "Meals expected (nobody turns a meal off)",
          value: `${ov.meal.expected.meals} · ${formatTaka(ov.meal.expected.costPaisa)}`,
        },
        { label: "Meals eaten so far", value: `${ov.meal.eaten.meals} · ${formatTaka(ov.meal.eaten.costPaisa)}` },
        { label: "Meal money received for this month", value: formatTaka(ov.meal.receivedPaisa), tone: "ok" },
      );
      if (ov.meal.costPerMealPaisa !== null)
        memo.push({
          label: "Cost of one full meal (spent ÷ meals eaten)",
          value: formatTaka(ov.meal.costPerMealPaisa),
        });
    } else {
      memo.push(
        { label: "Charged this month", value: formatTaka(ov.service.chargedPaisa) },
        { label: "Received for this month", value: formatTaka(ov.service.receivedPaisa), tone: "ok" },
      );
    }
    memo.push(
      {
        label: "Students still owe this account (now)",
        value: formatTaka(a.dueNowPaisa),
        tone: a.dueNowPaisa > 0 ? "bad" : undefined,
      },
      { label: "Students' extra money kept in this account (now)", value: formatTaka(a.creditNowPaisa) },
    );
    const progress: { label: string; part: number; whole: number; unit: "taka" | "meals" }[] =
      f === "rent"
        ? [
            {
              label: "Rent of this month received",
              part: ov.rent.receivedPaisa,
              whole: ov.rent.expectedPaisa + ov.rent.changedPaisa,
              unit: "taka",
            },
          ]
        : f === "meal"
          ? [
              {
                label: "Meals eaten of meals expected",
                part: ov.meal.eaten.meals,
                whole: ov.meal.expected.meals,
                unit: "meals",
              },
              {
                label: "Meal money of this month received",
                part: ov.meal.receivedPaisa,
                whole: ov.meal.expected.costPaisa,
                unit: "taka",
              },
            ]
          : [
              {
                label: "Service charges received",
                part: ov.service.receivedPaisa,
                whole: ov.service.chargedPaisa,
                unit: "taka",
              },
            ];
    return {
      fund: f,
      progress,
      income,
      earned,
      expenses,
      spent,
      profit: { monthPaisa: earned.monthPaisa - spent.monthPaisa, allPaisa: earned.allPaisa - spent.allPaisa },
      cash: cashSteps({ ...a, fundLabel: (x) => FUND_LABEL[x] }),
      closingPaisa: a.closingPaisa,
      memo,
    };
  });

  return {
    period,
    asOf: st.asOf,
    accounts,
    trend,
    ratesMissing: pl.ratesMissing,
    entries: entries.map((e) => ({ ...e, fundLabel: e.fund ? FUND_LABEL[e.fund] : "Transfer" })),
    totals: {
      earned: sumLines(accounts.map((a) => a.earned)),
      spent: sumLines(accounts.map((a) => a.spent)),
      profit: sumLines(accounts.map((a) => a.profit)),
    },
  };
}
export type IncomeStatement = Awaited<ReturnType<typeof getIncomeStatement>>;

// ---------------------------------------------------------------------------
// Actual (cash) income statement: money that really came in and went out
// ---------------------------------------------------------------------------

export type CashLine = { key: string; label: string; note?: string; paisa: Paisa };

const addLine = (list: CashLine[], line: CashLine) => {
  if (line.paisa === 0) return;
  const same = list.find((l) => l.label === line.label);
  if (same) same.paisa += line.paisa;
  else list.push({ ...line });
};

/**
 * What really happened to the money in the month (or since the start): students' payments, owner money and
 * credit moved in; expenses, refunds, owner money and credit moved out. Net = in − out, so
 * balance at the start + net = balance at the end of each account. Transfers and Waste do not belong to an
 * account; they only show where the money is kept.
 */
export async function getCashStatement(actor: SessionUser, period: Period, scope: "month" | "all") {
  assertRole(actor, "admin");
  const orgId = actor.orgId;
  const month = monthRange(period);
  const range: Range = scope === "month" ? month : { start: "2000-01-01", to: month.to };
  const [cash, sums, moves, wallets, waste] = await Promise.all([
    ledgerCash(orgId, range),
    financeSums(orgId, range),
    ledgerMoves(orgId, range),
    walletBalances(orgId, range),
    wasteSums(orgId, range),
  ]);
  const totals = fundTotals(cash, sums, moves);
  const paidByHead = new Map<LedgerHead, Paisa>();
  for (const r of cash)
    if (r.sourceType === "payment" || r.sourceType === "payment_void")
      paidByHead.set(r.head, (paidByHead.get(r.head) ?? 0) + r.during);

  const accounts = FUNDS.map((f) => {
    const t = totals[f];
    const moneyIn: CashLine[] = [];
    const moneyOut: CashLine[] = [];
    for (const h of LEDGER_HEADS.filter((h) => fundOfHead(h) === f)) {
      const v = paidByHead.get(h) ?? 0;
      if (v > 0) addLine(moneyIn, { key: `paid-${h}`, label: `Students paid · ${HEAD_LABEL[h]}`, paisa: v });
      else addLine(moneyOut, { key: `paid-${h}`, label: `Payments cancelled · ${HEAD_LABEL[h]}`, paisa: -v });
    }
    addLine(moneyIn, { key: "owner-in", label: "Owner put in", paisa: t.ownerInPaisa });
    let named = 0;
    for (const [other, v] of Object.entries(t.movedWith ?? {}) as [Fund, Paisa][]) {
      if (!v) continue;
      named += v;
      if (v > 0)
        addLine(moneyIn, {
          key: `from-${other}`,
          label: `Student credit from ${FUND_LABEL[other]}`,
          note: "a student's extra money there paid a due here",
          paisa: v,
        });
      else
        addLine(moneyOut, {
          key: `to-${other}`,
          label: `Student credit used in ${FUND_LABEL[other]}`,
          note: "a student's extra money here paid a due there",
          paisa: -v,
        });
    }
    const rest = t.movedPaisa - named;
    if (rest > 0) addLine(moneyIn, { key: "moved-in", label: "Student credit moved in", paisa: rest });
    if (rest < 0) addLine(moneyOut, { key: "moved-out", label: "Student credit moved out", paisa: -rest });
    for (const e of t.expenses) addLine(moneyOut, { key: `exp-${e.name}`, label: e.name, paisa: e.amountPaisa });
    addLine(moneyOut, { key: "refund", label: "Given back to students", paisa: t.refundedPaisa });
    addLine(moneyOut, { key: "owner-out", label: "Owner took out", paisa: t.ownerOutPaisa });
    const totalIn = moneyIn.reduce((s, l) => s + l.paisa, 0);
    const totalOut = moneyOut.reduce((s, l) => s + l.paisa, 0);
    return {
      fund: f,
      moneyIn,
      moneyOut,
      totalIn,
      totalOut,
      net: totalIn - totalOut,
      openingPaisa: t.openingPaisa,
      closingPaisa: t.closingPaisa,
    };
  });

  return {
    period,
    scope,
    asOf: range.to,
    accounts,
    wallets: wallets.map((w) => ({ id: w.id, name: w.name, method: w.method, closingPaisa: w.closingPaisa })),
    waste,
  };
}
export type CashStatement = Awaited<ReturnType<typeof getCashStatement>>;
