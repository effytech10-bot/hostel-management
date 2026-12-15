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
  stakeholders,
  STAKEHOLDER_KINDS,
  students,
  tokens,
  NO_FUND_KINDS,
  type FinanceEntryKind,
  type PaymentMethod,
} from "@/server/db/schema";
import { HEAD_LABEL, LEDGER_HEADS, mealCost, type LedgerHead } from "@/server/domain/billing";
import {
  compareCategories,
  defaultCategory,
  DEFAULT_EXPENSE_CATEGORIES,
  offeredCategories,
} from "@/server/domain/expense-categories";
import {
  CASH_SOURCES,
  chargedIncome,
  fundOfHead,
  FUND_LABEL,
  FUND_SHORT,
  EXPENSE_FUND,
  FUNDS,
  nettingOtherFund,
  sumFunds,
  zeroFunds,
  type Fund,
  type FundMovement,
} from "@/server/domain/finance";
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
  stakeholder_withdraw: "Stakeholder took money",
  stakeholder_deposit: "Stakeholder put money in",
};

export async function listExpenseCategories(actor: SessionUser): Promise<string[]> {
  assertRole(actor, "admin");
  const rows = await db()
    .select({ name: expenseCategories.name, isActive: expenseCategories.isActive })
    .from(expenseCategories)
    .where(eq(expenseCategories.orgId, actor.orgId));
  return offeredCategories(rows);
}

export type ExpenseCategoryInfo = {
  name: string;
  hint: string | null;
  /** 1 or 2 = one of the heads of the hostel's cost sheets. */
  sheet: 1 | 2 | null;
  active: boolean;
  count: number;
  totalPaisa: Paisa;
  lastDate: DateString | null;
};

/** Every expense category for Settings: the cost-sheet heads, the hostel's own ones, and how much each was used. */
export async function listExpenseCategoryInfo(actor: SessionUser): Promise<ExpenseCategoryInfo[]> {
  assertRole(actor, "admin");
  const [rows, used] = await Promise.all([
    db()
      .select({ id: expenseCategories.id, name: expenseCategories.name, isActive: expenseCategories.isActive })
      .from(expenseCategories)
      .where(eq(expenseCategories.orgId, actor.orgId)),
    db()
      .select({
        categoryId: financeEntries.categoryId,
        n: sql<number>`count(*)`.mapWith(Number),
        total: sql<number>`coalesce(sum(${financeEntries.amountPaisa}), 0)`.mapWith(Number),
        last: sql<string | null>`max(${financeEntries.entryDate})::text`,
      })
      .from(financeEntries)
      .where(
        and(
          eq(financeEntries.orgId, actor.orgId),
          eq(financeEntries.kind, "expense"),
          isNull(financeEntries.reversesId),
          isNull(financeEntries.voidedAt),
        ),
      )
      .groupBy(financeEntries.categoryId),
  ]);
  const useOf = new Map(used.map((u) => [u.categoryId, u]));
  const out: ExpenseCategoryInfo[] = rows.map((r) => {
    const u = useOf.get(r.id);
    const d = defaultCategory(r.name);
    return {
      name: r.name,
      hint: d?.hint ?? null,
      sheet: d?.sheet ?? null,
      active: r.isActive,
      count: u?.n ?? 0,
      totalPaisa: u?.total ?? 0,
      lastDate: u?.last ?? null,
    };
  });
  for (const d of DEFAULT_EXPENSE_CATEGORIES) {
    if (out.some((c) => c.name.toLowerCase() === d.name.toLowerCase())) continue;
    out.push({ name: d.name, hint: d.hint, sheet: d.sheet, active: true, count: 0, totalPaisa: 0, lastDate: null });
  }
  return out.sort((a, b) => Number(!a.active) - Number(!b.active) || compareCategories(a.name, b.name));
}

async function findCategory(tx: Tx, orgId: string, name: string) {
  const [row] = await tx
    .select({ id: expenseCategories.id, name: expenseCategories.name, isActive: expenseCategories.isActive })
    .from(expenseCategories)
    .where(and(eq(expenseCategories.orgId, orgId), sql`lower(${expenseCategories.name}) = lower(${name})`))
    .limit(1);
  return row ?? null;
}

/** Settings: a new expense category (or a hidden one shown again). */
export async function addExpenseCategory(actor: SessionUser, input: { name: string }): Promise<{ name: string }> {
  assertRole(actor, "admin");
  return db().transaction(async (tx) => {
    const row = await findCategory(tx, actor.orgId, input.name);
    if (row?.isActive || (!row && defaultCategory(input.name))) {
      throw new AppError("CONFLICT", `"${row?.name ?? defaultCategory(input.name)!.name}" is already a category.`);
    }
    if (row) {
      await tx.update(expenseCategories).set({ isActive: true }).where(eq(expenseCategories.id, row.id));
      await writeAudit(tx, {
        orgId: actor.orgId,
        actorMembershipId: actor.membershipId,
        action: "expense_category.show",
        entityType: "expense_category",
        entityId: row.id,
        after: { name: row.name },
      });
      return { name: row.name };
    }
    const [created] = await tx
      .insert(expenseCategories)
      .values({ orgId: actor.orgId, name: input.name })
      .returning({ id: expenseCategories.id, name: expenseCategories.name });
    await writeAudit(tx, {
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      action: "expense_category.create",
      entityType: "expense_category",
      entityId: created.id,
      after: { name: created.name },
    });
    return { name: created.name };
  });
}

/** Settings: hide a category from the expense form (old expenses keep it), or show it again. */
export async function setExpenseCategoryActive(
  actor: SessionUser,
  input: { name: string; active: boolean },
): Promise<{ name: string; changed: boolean }> {
  assertRole(actor, "admin");
  return db().transaction(async (tx) => {
    let row = await findCategory(tx, actor.orgId, input.name);
    if (!row) {
      const d = defaultCategory(input.name);
      if (!d) throw new AppError("NOT_FOUND", "Category not found.");
      if (input.active) return { name: d.name, changed: false };
      // A cost-sheet head that was never used is saved now, so it can be hidden.
      const [created] = await tx
        .insert(expenseCategories)
        .values({ orgId: actor.orgId, name: d.name, isActive: true })
        .returning({ id: expenseCategories.id, name: expenseCategories.name, isActive: expenseCategories.isActive });
      row = created;
    }
    if (row.isActive === input.active) return { name: row.name, changed: false };
    await tx.update(expenseCategories).set({ isActive: input.active }).where(eq(expenseCategories.id, row.id));
    await writeAudit(tx, {
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      action: input.active ? "expense_category.show" : "expense_category.hide",
      entityType: "expense_category",
      entityId: row.id,
      after: { name: row.name },
    });
    return { name: row.name, changed: true };
  });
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
        // One hostel account: the expense is stored on a fixed account, nobody chooses it (see EXPENSE_FUND).
        fund: EXPENSE_FUND,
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
      stakeholderId: entry.stakeholderId,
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
      stakeholderId: financeEntries.stakeholderId,
      stakeholderName: stakeholders.name,
    })
    .from(financeEntries)
    .innerJoin(paymentAccounts, eq(paymentAccounts.id, financeEntries.accountId))
    .leftJoin(expenseCategories, eq(expenseCategories.id, financeEntries.categoryId))
    .leftJoin(stakeholders, eq(stakeholders.id, financeEntries.stakeholderId))
    .leftJoin(buildings, eq(buildings.id, financeEntries.buildingId))
    .leftJoin(memberships, eq(memberships.id, financeEntries.createdBy))
    .where(and(...where))
    .orderBy(desc(financeEntries.entryDate), desc(financeEntries.createdAt))
    .limit(500);
}

// ---------------------------------------------------------------------------
// Expense statement: the whole month, category by category (like the hostel's cost sheets)
// ---------------------------------------------------------------------------

const NO_CATEGORY = "No category";

export type StatementLine = {
  id: string;
  date: DateString;
  voucherNo: string;
  title: string;
  note: string | null;
  buildingCode: string | null;
  paidFrom: string;
  byName: string | null;
  amountPaisa: Paisa;
};

export type StatementSegment = {
  /** "expense" = an expense category; the others are money that left the business in another way. */
  kind: "expense" | "stakeholder" | "refund" | "waste";
  name: string;
  hint: string | null;
  entries: StatementLine[];
  count: number;
  totalPaisa: Paisa;
  prevPaisa: Paisa;
};

/** Money given back to students in a month (refunds are never cancelled). */
async function refundLines(orgId: string, period: Period): Promise<StatementLine[]> {
  const rows = await db()
    .select({
      id: refunds.id,
      date: refunds.paidDate,
      amountPaisa: refunds.amountPaisa,
      note: refunds.note,
      studentName: students.fullName,
      studentCode: students.studentCode,
      paidFrom: paymentAccounts.name,
      buildingCode: buildings.code,
      byName: memberships.fullName,
    })
    .from(refunds)
    .innerJoin(students, eq(students.id, refunds.studentId))
    .innerJoin(paymentAccounts, eq(paymentAccounts.id, refunds.accountId))
    .leftJoin(buildings, eq(buildings.id, refunds.buildingId))
    .leftJoin(memberships, eq(memberships.id, refunds.createdBy))
    .where(
      and(
        eq(refunds.orgId, orgId),
        gte(refunds.paidDate, periodStart(period)),
        lte(refunds.paidDate, periodEnd(period)),
      ),
    );
  return rows.map((r) => ({
    id: r.id,
    date: r.date,
    voucherNo: "Refund",
    title: `${r.studentName} (ID ${r.studentCode})`,
    note: r.note,
    buildingCode: r.buildingCode,
    paidFrom: r.paidFrom,
    byName: r.byName,
    amountPaisa: r.amountPaisa,
  }));
}

const lineOf = (e: Awaited<ReturnType<typeof listFinanceEntries>>[number], title = e.title): StatementLine => ({
  id: e.id,
  date: e.entryDate,
  voucherNo: e.voucherNo,
  title,
  note: e.note,
  buildingCode: e.buildingCode,
  paidFrom: e.accountName,
  byName: e.byName,
  amountPaisa: e.amountPaisa,
});
const byDate = (a: StatementLine, b: StatementLine) =>
  a.date.localeCompare(b.date) || a.voucherNo.localeCompare(b.voucherNo);
const sumLines = (rows: { amountPaisa: Paisa }[]) => rows.reduce((t, r) => t + r.amountPaisa, 0);

/**
 * Every taka that left the business in a month, segment by segment (like the hostel's cost sheets): each
 * expense category, then the money the stakeholders took, money given back to students, and money lost in
 * transfers. Transfers between cash, bKash and bank are not here (the money stays in the business), and
 * cancelled entries are not counted.
 */
export async function getExpenseStatement(actor: SessionUser, period: Period) {
  assertRole(actor, "admin");
  const prevPeriod = addMonths(period, -1);
  const entriesOf = (p: Period) =>
    Promise.all([
      listFinanceEntries(actor, { period: p, kind: "expense" }),
      listFinanceEntries(actor, { period: p, kind: "stakeholder_withdraw" }),
      listFinanceEntries(actor, { period: p, kind: "stakeholder_deposit" }),
      listFinanceEntries(actor, { period: p, kind: "transfer_waste" }),
      refundLines(actor.orgId, p),
    ]);
  const [[expenses, took, putBack, waste, refundRows], [pExpenses, pTook, , pWaste, pRefunds], offered] =
    await Promise.all([entriesOf(period), entriesOf(prevPeriod), listExpenseCategories(actor)]);
  const live = <T extends { voidedAt: unknown }>(rows: T[]) => rows.filter((e) => !e.voidedAt);
  const liveExpenses = live(expenses);
  const nameOf = (e: { category: string | null }) => e.category ?? NO_CATEGORY;
  const prevBy = new Map<string, Paisa>();
  for (const e of live(pExpenses)) {
    const k = nameOf(e).toLowerCase();
    prevBy.set(k, (prevBy.get(k) ?? 0) + e.amountPaisa);
  }

  const names: string[] = [];
  for (const n of [...offered, ...liveExpenses.map(nameOf)])
    if (!names.some((x) => x.toLowerCase() === n.toLowerCase())) names.push(n);
  names.sort(compareCategories);

  const categories: StatementSegment[] = names.map((name) => {
    const rows = liveExpenses
      .filter((e) => nameOf(e).toLowerCase() === name.toLowerCase())
      .map((e) => lineOf(e))
      .sort(byDate);
    return {
      kind: "expense",
      name,
      hint: defaultCategory(name)?.hint ?? null,
      entries: rows,
      count: rows.length,
      totalPaisa: sumLines(rows),
      prevPaisa: prevBy.get(name.toLowerCase()) ?? 0,
    };
  });

  const segment = (
    kind: StatementSegment["kind"],
    name: string,
    hint: string,
    rows: StatementLine[],
    prev: { amountPaisa: Paisa }[],
  ): StatementSegment => ({
    kind,
    name,
    hint,
    entries: rows.sort(byDate),
    count: rows.length,
    totalPaisa: sumLines(rows),
    prevPaisa: sumLines(prev),
  });
  const putBackPaisa = sumLines(live(putBack));
  const others = [
    segment(
      "stakeholder",
      "Stakeholders took",
      "Money the stakeholders took out of the business",
      live(took).map((e) => lineOf(e, `${e.stakeholderName ?? "Stakeholder"}${e.title ? ` · ${e.title}` : ""}`)),
      live(pTook),
    ),
    segment("refund", "Given back to students", "Advance and extra money paid back to students", refundRows, pRefunds),
    segment(
      "waste",
      "Lost in transfers",
      "bKash / cash-out charges (Waste)",
      live(waste).map((e) => lineOf(e)),
      live(pWaste),
    ),
  ].filter((s) => s.kind === "stakeholder" || s.totalPaisa || s.prevPaisa);

  const expenseTotalPaisa = sumLines(categories.map((c) => ({ amountPaisa: c.totalPaisa })));
  const expensePrevPaisa = sumLines(categories.map((c) => ({ amountPaisa: c.prevPaisa })));
  const otherTotalPaisa = sumLines(others.map((c) => ({ amountPaisa: c.totalPaisa })));
  const otherPrevPaisa = sumLines(others.map((c) => ({ amountPaisa: c.prevPaisa })));
  const today = dhakaDate();
  return {
    period,
    asOf: periodEnd(period) < today ? periodEnd(period) : today,
    categories,
    others,
    expenseTotalPaisa,
    expensePrevPaisa,
    /** Everything that left the business this month. */
    totalPaisa: expenseTotalPaisa + otherTotalPaisa,
    prevTotalPaisa: expensePrevPaisa + otherPrevPaisa,
    stakeholderPutBackPaisa: putBackPaisa,
    count: liveExpenses.length,
    cancelled: expenses.length - liveExpenses.length + took.length - live(took).length,
  };
}
export type ExpenseStatement = Awaited<ReturnType<typeof getExpenseStatement>>;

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
        // Transfers and stakeholder money only move money between cash boxes and people: no account changes.
        notInArray(financeEntries.kind, [...NO_FUND_KINDS]),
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

/**
 * Money stakeholders took out of the cash boxes minus what they put back: before the range and inside it.
 * It left (or reached) a cash box, but none of the three accounts changed: the accounts together = money in
 * hand + Waste + this.
 */
async function stakeholderSums(orgId: string, r: Range) {
  const net = sql`case when ${financeEntries.kind} = 'stakeholder_withdraw' then ${financeEntries.amountPaisa} else -${financeEntries.amountPaisa} end`;
  const [row] = await db()
    .select({
      before: sql`coalesce(sum(${net}) filter (where ${financeEntries.entryDate} < ${r.start}), 0)`.mapWith(num),
      during: sql`coalesce(sum(${net}) filter (where ${financeEntries.entryDate} >= ${r.start}), 0)`.mapWith(num),
    })
    .from(financeEntries)
    .where(
      and(
        eq(financeEntries.orgId, orgId),
        inArray(financeEntries.kind, [...STAKEHOLDER_KINDS]),
        lte(financeEntries.entryDate, r.to),
      ),
    );
  const before = row?.before ?? 0;
  const during = row?.during ?? 0;
  return { openingPaisa: before, duringPaisa: during, closingPaisa: before + during };
}

/**
 * Actual net income of the whole hostel per month ("Actual" income statement, all accounts): students'
 * payments − cancelled payments − refunds − expenses (+ owner money in − owner money out). Transfers, Waste and
 * stakeholder money are not in it. A month with nothing is missing from the map.
 */
export async function actualNetByMonth(orgId: string, upTo: DateString = dhakaDate()): Promise<Map<Period, Paisa>> {
  const ledgerMonth = sql<string>`to_char(${ledgerEntries.entryDate}, 'YYYY-MM')`;
  const entryMonth = sql<string>`to_char(${financeEntries.entryDate}, 'YYYY-MM')`;
  const signed = sql`case when ${financeEntries.kind} = 'owner_deposit' then ${financeEntries.amountPaisa} else -${financeEntries.amountPaisa} end`;
  const [cash, entries] = await Promise.all([
    db()
      .select({ period: ledgerMonth, paisa: sql`coalesce(sum(${moneyIn}), 0)`.mapWith(num) })
      .from(ledgerEntries)
      .where(
        and(
          eq(ledgerEntries.orgId, orgId),
          inArray(ledgerEntries.sourceType, [...CASH_SOURCES]),
          lte(ledgerEntries.entryDate, upTo),
        ),
      )
      .groupBy(ledgerMonth),
    db()
      .select({ period: entryMonth, paisa: sql`coalesce(sum(${signed}), 0)`.mapWith(num) })
      .from(financeEntries)
      .where(
        and(
          eq(financeEntries.orgId, orgId),
          notInArray(financeEntries.kind, [...NO_FUND_KINDS]),
          lte(financeEntries.entryDate, upTo),
        ),
      )
      .groupBy(entryMonth),
  ]);
  const out = new Map<Period, Paisa>();
  for (const r of [...cash, ...entries]) out.set(r.period, (out.get(r.period) ?? 0) + r.paisa);
  return out;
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

  const [cash, sums, month, wallets, meals, studentRows, [tokenCount], moves, waste, held] = await Promise.all([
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
    stakeholderSums(orgId, range),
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
      /** Gone in transfers; the three accounts together = money in hand + this + stakeholders. */
      wastePaisa: waste.closingPaisa,
      /** Taken by stakeholders (minus put back): it left the cash boxes, the three accounts did not change. */
      stakeholdersPaisa: held.closingPaisa,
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
    stakeholders: held,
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

export const CASHBOOK_TYPES = ["payment", "refund", "expense", "owner", "stakeholder", "transfer", "credit"] as const;
export type CashbookType = (typeof CASHBOOK_TYPES)[number];
export type CashbookFilter = { fund?: Fund; wallet?: string; type?: CashbookType };

export type CashbookDetailRow = CashbookRow & {
  type: CashbookType;
  /** Which of the three accounts the money belongs to ("Rent ৳5,000 · Meal ৳3,000" for a split payment). */
  accountText: string | null;
  /** Cash box / bKash / bank, or "Waste". */
  keptIn: string | null;
};

const ledgerType = (sourceType: string): CashbookType =>
  sourceType === "refund" ? "refund" : sourceType === "netting" ? "credit" : "payment";
const entryType = (kind: FinanceEntryKind): CashbookType =>
  kind === "expense"
    ? "expense"
    : kind === "owner_deposit" || kind === "owner_withdraw"
      ? "owner"
      : kind === "stakeholder_deposit" || kind === "stakeholder_withdraw"
        ? "stakeholder"
        : "transfer";

/**
 * The cash book: every transaction of the month, one row each, with a running balance.
 * Filters (all optional): one of the three accounts, one cash box / bKash / bank, one kind of transaction.
 *  - No account filter: the hostel's money as a whole. Student credit moved between two accounts is not shown
 *    (no money moved), transfers and Waste are.
 *  - An account filter: only that account's part of each payment; credit moved in / out shows, transfers and
 *    Waste do not (they belong to no account).
 * The balance is shown when no kind filter is set; it starts from everything before the month with the same
 * filters, so it always matches the Overview and the account cards.
 */
export async function getCashbookDetail(actor: SessionUser, period: Period, filter: CashbookFilter) {
  assertRole(actor, "admin");
  const orgId = actor.orgId;
  const range = monthRange(period);
  const wallet = sql<string | null>`coalesce(${payments.accountId}, ${refunds.accountId})`;
  const ledgerFrom = () =>
    db()
      .select({
        date: ledgerEntries.entryDate,
        sourceType: ledgerEntries.sourceType,
        sourceId: ledgerEntries.sourceId,
        studentId: ledgerEntries.studentId,
        head: ledgerEntries.head,
        walletId: wallet,
        amountPaisa: sql`coalesce(sum(${moneyIn}), 0)`.mapWith(num),
        notes: sql<string | null>`string_agg(distinct ${ledgerEntries.description}, '|')`,
        at: sql<string>`min(${ledgerEntries.createdAt})`,
      })
      .from(ledgerEntries)
      .leftJoin(
        payments,
        and(eq(payments.id, ledgerEntries.sourceId), inArray(ledgerEntries.sourceType, ["payment", "payment_void"])),
      )
      .leftJoin(refunds, and(eq(refunds.id, ledgerEntries.sourceId), eq(ledgerEntries.sourceType, "refund")));

  const [accounts, ledgerBefore, ledgerRows, people, entryBefore, entryRows] = await Promise.all([
    db()
      .select({ id: paymentAccounts.id, name: paymentAccounts.name, method: paymentAccounts.method })
      .from(paymentAccounts)
      .where(eq(paymentAccounts.orgId, orgId))
      .orderBy(asc(paymentAccounts.method), asc(paymentAccounts.name)),
    db()
      .select({
        head: ledgerEntries.head,
        sourceType: ledgerEntries.sourceType,
        walletId: wallet,
        amountPaisa: sql`coalesce(sum(${moneyIn}), 0)`.mapWith(num),
      })
      .from(ledgerEntries)
      .leftJoin(
        payments,
        and(eq(payments.id, ledgerEntries.sourceId), inArray(ledgerEntries.sourceType, ["payment", "payment_void"])),
      )
      .leftJoin(refunds, and(eq(refunds.id, ledgerEntries.sourceId), eq(ledgerEntries.sourceType, "refund")))
      .where(
        and(
          eq(ledgerEntries.orgId, orgId),
          inArray(ledgerEntries.sourceType, [...CASH_SOURCES]),
          sql`${ledgerEntries.entryDate} < ${range.start}`,
        ),
      )
      .groupBy(ledgerEntries.head, ledgerEntries.sourceType, wallet),
    ledgerFrom()
      .where(
        and(
          eq(ledgerEntries.orgId, orgId),
          inArray(ledgerEntries.sourceType, [...CASH_SOURCES]),
          gte(ledgerEntries.entryDate, range.start),
          lte(ledgerEntries.entryDate, range.to),
        ),
      )
      .groupBy(
        ledgerEntries.entryDate,
        ledgerEntries.sourceType,
        ledgerEntries.sourceId,
        ledgerEntries.studentId,
        ledgerEntries.head,
        wallet,
      ),
    db()
      .select({
        studentId: students.id,
        name: students.fullName,
        code: students.studentCode,
      })
      .from(students)
      .where(eq(students.orgId, orgId)),
    db()
      .select({
        kind: financeEntries.kind,
        fund: financeEntries.fund,
        walletId: financeEntries.accountId,
        amountPaisa: sql`coalesce(sum(${financeEntries.amountPaisa}), 0)`.mapWith(num),
      })
      .from(financeEntries)
      .where(and(eq(financeEntries.orgId, orgId), sql`${financeEntries.entryDate} < ${range.start}`))
      .groupBy(financeEntries.kind, financeEntries.fund, financeEntries.accountId),
    db()
      .select({
        id: financeEntries.id,
        date: financeEntries.entryDate,
        kind: financeEntries.kind,
        fund: financeEntries.fund,
        walletId: financeEntries.accountId,
        title: financeEntries.title,
        voucherNo: financeEntries.voucherNo,
        amountPaisa: financeEntries.amountPaisa,
        category: expenseCategories.name,
        stakeholder: stakeholders.name,
        at: financeEntries.createdAt,
      })
      .from(financeEntries)
      .leftJoin(expenseCategories, eq(expenseCategories.id, financeEntries.categoryId))
      .leftJoin(stakeholders, eq(stakeholders.id, financeEntries.stakeholderId))
      .where(
        and(
          eq(financeEntries.orgId, orgId),
          gte(financeEntries.entryDate, range.start),
          lte(financeEntries.entryDate, range.to),
        ),
      ),
  ]);

  const walletName = new Map(accounts.map((a) => [a.id, a.name]));
  const person = new Map(people.map((p) => [p.studentId, p]));
  const receiptOf = new Map<string, string>();
  const paymentIds = [
    ...new Set(
      ledgerRows
        .filter((r) => r.sourceType !== "refund" && r.sourceType !== "netting" && r.sourceId)
        .map((r) => r.sourceId!),
    ),
  ];
  if (paymentIds.length) {
    const rows = await db()
      .select({ id: payments.id, receiptNo: payments.receiptNo })
      .from(payments)
      .where(inArray(payments.id, paymentIds));
    for (const r of rows) receiptOf.set(r.id, r.receiptNo);
  }

  const byAccount = !!filter.fund;
  // Same rules for the rows of the month and for the balance before it.
  const ledgerKept = (r: { head: LedgerHead; sourceType: string; walletId: string | null }) =>
    (r.sourceType !== "netting" || byAccount) &&
    (!filter.fund || fundOfHead(r.head) === filter.fund) &&
    (!filter.wallet || r.walletId === filter.wallet);
  const entryKept = (r: { kind: FinanceEntryKind; fund: Fund | null; walletId: string }) =>
    (!filter.fund || r.fund === filter.fund) && (!filter.wallet || r.walletId === filter.wallet);
  const entrySign = (kind: FinanceEntryKind) => (byAccount ? effect(kind, 1) : walletSign(kind));

  const openingPaisa =
    ledgerBefore
      .filter((r) => ledgerKept({ ...r, head: r.head as LedgerHead }))
      .reduce((s, r) => s + r.amountPaisa, 0) +
    entryBefore.filter(entryKept).reduce((s, r) => s + entrySign(r.kind) * r.amountPaisa, 0);

  // One row per transaction: a payment's parts (rent, meal …) are put together.
  const groups = new Map<string, (typeof ledgerRows)[number][]>();
  for (const r of ledgerRows) {
    if (!ledgerKept({ ...r, head: r.head as LedgerHead }) || r.amountPaisa === 0) continue;
    const key = `${r.sourceType}|${r.sourceId ?? r.studentId}|${r.date}`;
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  const rows: (CashbookDetailRow & { at: string })[] = [];
  for (const [key, parts] of groups) {
    const first = parts[0];
    const amountPaisa = parts.reduce((s, p) => s + p.amountPaisa, 0);
    if (amountPaisa === 0) continue;
    const st = first.sourceType;
    const who = person.get(first.studentId);
    const perFund = new Map<Fund, Paisa>();
    for (const p of parts) {
      const f = fundOfHead(p.head as LedgerHead);
      perFund.set(f, (perFund.get(f) ?? 0) + p.amountPaisa);
    }
    const notes = parts
      .map((p) => p.notes)
      .filter(Boolean)
      .join("|");
    const text =
      st === "netting" && filter.fund
        ? cashText(st, amountPaisa, notes, filter.fund)
        : st === "payment"
          ? "Payment"
          : st === "payment_void"
            ? "Payment cancelled"
            : st === "refund"
              ? "Given back to student"
              : (CASH_TEXT[st] ?? st);
    const receipt = first.sourceId ? receiptOf.get(first.sourceId) : undefined;
    rows.push({
      key: `l-${key}`,
      type: ledgerType(st),
      date: first.date,
      text: who ? `${text} · ${who.name}` : text,
      detail: who ? `ID ${who.code}` : null,
      ref: receipt ?? null,
      href: receipt && first.sourceId ? `/receipts/${first.sourceId}` : null,
      accountText: [...perFund]
        .filter(([, v]) => v !== 0)
        .map(([f, v]) => (perFund.size > 1 ? `${FUND_SHORT[f]} ${formatTaka(Math.abs(v))}` : FUND_LABEL[f]))
        .join(" · "),
      keptIn: first.walletId ? (walletName.get(first.walletId) ?? null) : null,
      amountPaisa,
      at: new Date(parts.map((p) => p.at).sort()[0]).toISOString(),
    });
  }
  for (const r of entryRows) {
    if (!entryKept(r)) continue;
    rows.push({
      key: `e-${r.id}`,
      type: entryType(r.kind),
      date: r.date,
      text: r.title,
      detail: r.kind === "expense" ? r.category : KIND_TITLE[r.kind] === r.title ? null : KIND_TITLE[r.kind],
      ref: r.voucherNo,
      href: null,
      accountText: r.fund ? FUND_LABEL[r.fund] : null,
      keptIn:
        r.kind === "transfer_waste"
          ? `${walletName.get(r.walletId) ?? ""} → Waste`
          : r.kind === "stakeholder_withdraw"
            ? `${walletName.get(r.walletId) ?? ""} → ${r.stakeholder ?? "?"} (Stakeholder)`
            : r.kind === "stakeholder_deposit"
              ? `${r.stakeholder ?? "?"} (Stakeholder) → ${walletName.get(r.walletId) ?? ""}`
              : (walletName.get(r.walletId) ?? null),
      amountPaisa: entrySign(r.kind) * r.amountPaisa,
      at: r.at.toISOString(),
    });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.at.localeCompare(b.at));
  const shown = filter.type ? rows.filter((r) => r.type === filter.type) : rows;
  const closingPaisa = openingPaisa + rows.reduce((s, r) => s + r.amountPaisa, 0);

  return {
    period,
    asOf: range.to,
    filter,
    wallets: accounts,
    /** Shown only without a kind filter (a running balance of some rows would mean nothing). */
    openingPaisa,
    closingPaisa,
    rows: shown,
  };
}
export type CashbookDetail = Awaited<ReturnType<typeof getCashbookDetail>>;

// ---------------------------------------------------------------------------
// Profit & loss and balance sheet
// ---------------------------------------------------------------------------

/** First month the hostel has any seat in the software (meals are counted from there). */
export async function firstPeriod(orgId: string, fallback: Period): Promise<Period> {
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

  const [sums, monthLedger, allLedger, wallets, matrix, mealMonths, waste, held] = await Promise.all([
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
    stakeholderSums(orgId, range),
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
      /** Taken by stakeholders minus put back: it lowers the equity like drawings. */
      stakeholdersPaisa: held.closingPaisa,
      /** Should be 0: anything else means the books do not explain themselves. */
      differencePaisa:
        equityPaisa - (ownerNetPaisa + profitAllPaisa + openingPaisa - waste.closingPaisa - held.closingPaisa),
    },
  };
}
export type Statements = Awaited<ReturnType<typeof getStatements>>;

// ---------------------------------------------------------------------------
// Income statement of each account (page + Excel)
// ---------------------------------------------------------------------------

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
  const [cash, sums, moves, wallets, waste, held] = await Promise.all([
    ledgerCash(orgId, range),
    financeSums(orgId, range),
    ledgerMoves(orgId, range),
    walletBalances(orgId, range),
    wasteSums(orgId, range),
    stakeholderSums(orgId, range),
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
    stakeholders: held,
  };
}
export type CashStatement = Awaited<ReturnType<typeof getCashStatement>>;
