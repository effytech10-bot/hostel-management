import "server-only";
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { addMonths, currentPeriod, dhakaDate, formatPeriod, periodEnd, type Period } from "@/lib/dates";
import type { Paisa } from "@/lib/money";
import type { StakeholderEntryInput, StakeholdersInput } from "@/lib/validation/stakeholders";
import { writeAudit } from "@/server/audit";
import { assertRole, type SessionUser } from "@/server/auth/session";
import { nextCounter } from "@/server/counters";
import { db } from "@/server/db/client";
import { financeEntries, memberships, paymentAccounts, stakeholders, STAKEHOLDER_KINDS } from "@/server/db/schema";
import {
  completeShares,
  formatPercent,
  parsePercent,
  splitByShares,
  stakeholderStatement,
  type StakeholderMoveKind,
} from "@/server/domain/stakeholders";
import { AppError } from "@/server/errors";
import { actualNetByMonth, entryDateError, firstPeriod, type SavedEntry } from "./finance";

/**
 * Stakeholders: who shares the hostel's money and by how much, their share of each month's actual net income,
 * and the money they took out or put back (finance_entries of kind stakeholder_*, fund NULL). Admin only.
 */

export async function listStakeholders(actor: SessionUser) {
  assertRole(actor, "admin");
  return db()
    .select({ id: stakeholders.id, name: stakeholders.name, shareBp: stakeholders.shareBp })
    .from(stakeholders)
    .where(eq(stakeholders.orgId, actor.orgId))
    .orderBy(asc(stakeholders.sortOrder), asc(stakeholders.createdAt));
}
export type StakeholderRow = Awaited<ReturnType<typeof listStakeholders>>[number];

/** Save the whole list: names and shares in order; the last share is 100% minus the others. */
export async function saveStakeholders(actor: SessionUser, input: StakeholdersInput): Promise<void> {
  assertRole(actor, "admin");
  const rows = input.rows.map((r) => ({ ...r, name: r.name.replace(/\s+/g, " ").trim() }));
  const seen = new Set<string>();
  for (const r of rows) {
    const k = r.name.toLowerCase();
    if (seen.has(k)) throw new AppError("VALIDATION", `"${r.name}" is in the list twice.`);
    seen.add(k);
  }
  const typed = rows.slice(0, -1).map((r) => {
    const bp = parsePercent(r.percent);
    if (bp === null) throw new AppError("VALIDATION", `Write ${r.name}'s share as a percentage, e.g. 33.34.`);
    return bp;
  });
  let shares: number[];
  try {
    shares = rows.length ? completeShares(typed) : [];
  } catch (e) {
    throw new AppError("VALIDATION", (e as Error).message);
  }

  await db().transaction(async (tx) => {
    const existing = await tx
      .select()
      .from(stakeholders)
      .where(eq(stakeholders.orgId, actor.orgId))
      .orderBy(asc(stakeholders.sortOrder), asc(stakeholders.createdAt))
      .for("update");
    const byId = new Map(existing.map((s) => [s.id, s]));
    for (const r of rows)
      if (r.id && !byId.has(r.id)) throw new AppError("NOT_FOUND", "A stakeholder in the list no longer exists.");

    const keep = new Set(rows.map((r) => r.id).filter(Boolean));
    const removed = existing.filter((s) => !keep.has(s.id));
    if (removed.length) {
      const used = await tx
        .select({ id: financeEntries.stakeholderId })
        .from(financeEntries)
        .where(
          and(
            eq(financeEntries.orgId, actor.orgId),
            inArray(
              financeEntries.stakeholderId,
              removed.map((s) => s.id),
            ),
          ),
        )
        .limit(1);
      if (used.length) {
        const who = removed.find((s) => s.id === used[0].id)?.name ?? "A stakeholder";
        throw new AppError("CONFLICT", `${who} has money entries, so they cannot be removed. Set their share to 0%.`);
      }
      await tx.delete(stakeholders).where(
        inArray(
          stakeholders.id,
          removed.map((s) => s.id),
        ),
      );
    }

    // Names first get a temporary value, so two stakeholders can swap names in one save.
    for (const r of rows)
      if (r.id)
        await tx
          .update(stakeholders)
          .set({ name: `~${r.id}` })
          .where(eq(stakeholders.id, r.id));
    for (const [i, r] of rows.entries()) {
      if (r.id)
        await tx
          .update(stakeholders)
          .set({ name: r.name, shareBp: shares[i], sortOrder: i })
          .where(eq(stakeholders.id, r.id));
      else await tx.insert(stakeholders).values({ orgId: actor.orgId, name: r.name, shareBp: shares[i], sortOrder: i });
    }

    await writeAudit(tx, {
      orgId: actor.orgId,
      actorMembershipId: actor.membershipId,
      action: "stakeholder.save",
      entityType: "organization",
      entityId: actor.orgId,
      before: { stakeholders: existing.map((s) => ({ name: s.name, share: formatPercent(s.shareBp) })) },
      after: { stakeholders: rows.map((r, i) => ({ name: r.name, share: formatPercent(shares[i]) })) },
    });
  });
}

const MOVE_TITLE: Record<StakeholderMoveKind, (name: string) => string> = {
  stakeholder_withdraw: (n) => `${n} took money`,
  stakeholder_deposit: (n) => `${n} put money in`,
};

/** A stakeholder took money out of a cash box / bKash / bank, or put money in. No account changes. */
export async function createStakeholderEntry(actor: SessionUser, input: StakeholderEntryInput): Promise<SavedEntry> {
  assertRole(actor, "admin");
  const dateError = entryDateError(input.entryDate);
  if (dateError) throw new AppError("VALIDATION", dateError);

  const [existing] = await db()
    .select({ id: financeEntries.id, voucherNo: financeEntries.voucherNo })
    .from(financeEntries)
    .where(and(eq(financeEntries.orgId, actor.orgId), eq(financeEntries.requestId, input.requestId)))
    .limit(1);
  if (existing) return { ...existing, duplicate: true };

  return db().transaction(async (tx) => {
    const [person] = await tx
      .select()
      .from(stakeholders)
      .where(and(eq(stakeholders.id, input.stakeholderId), eq(stakeholders.orgId, actor.orgId)))
      .limit(1);
    if (!person) throw new AppError("VALIDATION", "Choose a stakeholder.");
    const [account] = await tx
      .select()
      .from(paymentAccounts)
      .where(and(eq(paymentAccounts.id, input.accountId), eq(paymentAccounts.orgId, actor.orgId)))
      .limit(1);
    if (!account || !account.isActive)
      throw new AppError("VALIDATION", "Choose an active cash / bKash / bank account.");

    const voucherNo = `V-${String(await nextCounter(tx, actor.orgId, "voucher", 1)).padStart(6, "0")}`;
    const title = MOVE_TITLE[input.kind](person.name);
    const [row] = await tx
      .insert(financeEntries)
      .values({
        orgId: actor.orgId,
        kind: input.kind,
        fund: null,
        accountId: account.id,
        stakeholderId: person.id,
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
        stakeholder: person.name,
        amountPaisa: input.amount,
        account: account.name,
        entryDate: input.entryDate,
        note: input.note,
      },
    });
    return { id: row.id, voucherNo, duplicate: false };
  });
}

/**
 * Everything the Stakeholders page shows: each month's actual net income and everyone's share of it, the money
 * each stakeholder took or put back (with dates), and what is left for each.
 */
export async function getStakeholderReport(actor: SessionUser) {
  assertRole(actor, "admin");
  const orgId = actor.orgId;
  const today = dhakaDate();
  const now = currentPeriod();
  const [list, net, first, entries] = await Promise.all([
    listStakeholders(actor),
    actualNetByMonth(orgId, today),
    firstPeriod(orgId, now),
    db()
      .select({
        id: financeEntries.id,
        kind: financeEntries.kind,
        stakeholderId: financeEntries.stakeholderId,
        voucherNo: financeEntries.voucherNo,
        title: financeEntries.title,
        amountPaisa: financeEntries.amountPaisa,
        entryDate: financeEntries.entryDate,
        note: financeEntries.note,
        voidedAt: financeEntries.voidedAt,
        voidReason: financeEntries.voidReason,
        reversesId: financeEntries.reversesId,
        accountName: paymentAccounts.name,
        accountMethod: paymentAccounts.method,
        byName: memberships.fullName,
        createdAt: financeEntries.createdAt,
      })
      .from(financeEntries)
      .innerJoin(paymentAccounts, eq(paymentAccounts.id, financeEntries.accountId))
      .leftJoin(memberships, eq(memberships.id, financeEntries.createdBy))
      .where(and(eq(financeEntries.orgId, orgId), inArray(financeEntries.kind, [...STAKEHOLDER_KINDS])))
      .orderBy(desc(financeEntries.entryDate), desc(financeEntries.createdAt)),
  ]);

  const start = [...net.keys(), first].sort()[0] ?? now;
  const periods: Period[] = [];
  for (let p = start; p <= now; p = addMonths(p, 1)) periods.push(p);
  const sharesBp = list.map((s) => s.shareBp);
  const months = periods.map((p) => {
    const netPaisa = net.get(p) ?? 0;
    return { period: p, netPaisa, running: p === now, shares: splitByShares(netPaisa, sharesBp) };
  });

  // A cancelled entry and its opposite row cancel out: neither is counted or listed in a statement.
  const live = entries.filter((e) => !e.voidedAt && !e.reversesId);
  const people = list.map((s, i) => {
    const mine = live.filter((e) => e.stakeholderId === s.id);
    const sum = (kind: StakeholderMoveKind) =>
      mine.filter((e) => e.kind === kind).reduce((t, e) => t + e.amountPaisa, 0);
    const earnedPaisa = months.reduce((t, m) => t + (m.shares[i] ?? 0), 0);
    const runningPaisa = months.find((m) => m.running)?.shares[i] ?? 0;
    const takenPaisa = sum("stakeholder_withdraw");
    const putInPaisa = sum("stakeholder_deposit");
    const lastTaken = mine.find((e) => e.kind === "stakeholder_withdraw") ?? null;
    return {
      ...s,
      index: i,
      earnedPaisa,
      runningPaisa,
      takenPaisa,
      putInPaisa,
      leftPaisa: earnedPaisa - takenPaisa + putInPaisa,
      lastTaken: lastTaken ? { date: lastTaken.entryDate, amountPaisa: lastTaken.amountPaisa } : null,
      takenCount: mine.filter((e) => e.kind === "stakeholder_withdraw").length,
      statement: stakeholderStatement(
        months.map((m) => ({
          period: m.period,
          date: m.running ? today : periodEnd(m.period),
          label: `Share of ${formatPeriod(m.period)} net income${m.running ? " (so far)" : ""}`,
          amountPaisa: m.shares[i] ?? 0,
          running: m.running,
        })),
        mine.map((e) => ({
          id: e.id,
          date: e.entryDate,
          kind: e.kind as StakeholderMoveKind,
          amountPaisa: e.amountPaisa,
          text: e.kind === "stakeholder_withdraw" ? `Took from ${e.accountName}` : `Put into ${e.accountName}`,
          ref: e.voucherNo,
        })),
      ),
    };
  });

  const total = (pick: (p: (typeof people)[number]) => Paisa) => people.reduce((t, p) => t + pick(p), 0);
  return {
    asOf: today,
    firstPeriod: start,
    months,
    stakeholders: people,
    /** Every entry, newest first, cancelled ones included (shown struck through); opposite rows are left out. */
    entries: entries
      .filter((e) => !e.reversesId)
      .map((e) => ({ ...e, stakeholder: list.find((s) => s.id === e.stakeholderId)?.name ?? "?" })),
    totals: {
      netPaisa: months.reduce((t, m) => t + m.netPaisa, 0),
      earnedPaisa: total((p) => p.earnedPaisa),
      takenPaisa: total((p) => p.takenPaisa),
      putInPaisa: total((p) => p.putInPaisa),
      leftPaisa: total((p) => p.leftPaisa),
      sharesBp: sharesBp.reduce((t, v) => t + v, 0),
    },
  };
}
export type StakeholderReport = Awaited<ReturnType<typeof getStakeholderReport>>;

/** Shares of one month's (or since the start's) actual net, for the income statement. Null without stakeholders. */
export async function stakeholderSharesFor(actor: SessionUser, period: Period, scope: "month" | "all") {
  const r = await getStakeholderReport(actor);
  if (r.stakeholders.length === 0) return null;
  const months = r.months.filter((m) => (scope === "month" ? m.period === period : m.period <= period));
  return r.stakeholders.map((s) => ({
    id: s.id,
    name: s.name,
    shareBp: s.shareBp,
    paisa: months.reduce((t, m) => t + (m.shares[s.index] ?? 0), 0),
  }));
}
