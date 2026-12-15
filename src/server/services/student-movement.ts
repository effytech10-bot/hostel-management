import "server-only";
import { and, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { periodEnd, periodStart, type DateString, type Period } from "@/lib/dates";
import type { Paisa } from "@/lib/money";
import { assertRole, type SessionUser } from "@/server/auth/session";
import { db } from "@/server/db/client";
import {
  buildings,
  ledgerEntries,
  payments,
  refunds,
  rooms,
  seatAssignments,
  seats,
  students,
  tokens,
} from "@/server/db/schema";
import { compareRoomNumbers } from "@/server/domain/rooms";
import { AppError } from "@/server/errors";
import { accessibleBuildingIds } from "./buildings";

/**
 * Who came and who went in one month: students admitted in the month (with their admission bill) and students
 * who left in it (with their leave token: the final settlement, what was given back and what is still open).
 * Cashiers see only their buildings: the seat the student took (joined) or left (left).
 */

export type MovementKind = "joined" | "left";

export type MovementRow = {
  studentId: string;
  studentCode: string;
  fullName: string;
  phone: string;
  status: "active" | "left";
  admissionDate: DateString;
  leftDate: DateString | null;
  /** Days from admission to the last day (left only). */
  stayedDays: number | null;
  buildingCode: string;
  seatText: string;
  rentPaisa: Paisa;
  institute: string | null;
  hscBatch: string | null;
  /** The admission token (joined) or the leave token (left). */
  token: { code: string | null; totalPaisa: Paisa; paidPaisa: Paisa } | null;
  /** Money given back to the student (left). */
  givenBackPaisa: Paisa;
  /** The student's whole balance now: + still owes, − the hostel still owes them. */
  balancePaisa: Paisa;
};

export type MovementReport = {
  kind: MovementKind;
  month: Period;
  rows: MovementRow[];
  totals: {
    students: number;
    /** Joined: monthly rent of the new seats. */
    rentPaisa: Paisa;
    /** Joined: admission bills and what is paid on them. */
    billedPaisa: Paisa;
    paidPaisa: Paisa;
    /** Left: final settlements to give back, given back, still to give back, still to collect. */
    settlementGiveBackPaisa: Paisa;
    givenBackPaisa: Paisa;
    stillToGiveBackPaisa: Paisa;
    stillToCollectPaisa: Paisa;
  };
  byBuilding: { buildingCode: string; students: number }[];
};

const dayNumber = (d: string) => Math.floor(Date.parse(`${d}T00:00:00Z`) / 86_400_000);

export async function studentMovementReport(
  actor: SessionUser,
  kind: MovementKind,
  month: Period,
  buildingId?: string,
): Promise<MovementReport> {
  assertRole(actor, "admin", "cashier");
  const allowed = await accessibleBuildingIds(actor);
  if (buildingId && allowed && !allowed.includes(buildingId)) {
    throw new AppError("FORBIDDEN", "This building is not assigned to you.");
  }
  const from = periodStart(month);
  const to = periodEnd(month);
  const dateCol = kind === "joined" ? students.admissionDate : students.leftDate;
  const list = await db()
    .select({
      studentId: students.id,
      studentCode: students.studentCode,
      fullName: students.fullName,
      phone: students.phone,
      status: students.status,
      admissionDate: students.admissionDate,
      leftDate: students.leftDate,
      university: students.university,
      college: students.college,
      school: students.school,
      hscBatch: students.hscBatch,
    })
    .from(students)
    .where(and(eq(students.orgId, actor.orgId), gte(dateCol, from), lte(dateCol, to)));

  const empty: MovementReport = {
    kind,
    month,
    rows: [],
    totals: {
      students: 0,
      rentPaisa: 0,
      billedPaisa: 0,
      paidPaisa: 0,
      settlementGiveBackPaisa: 0,
      givenBackPaisa: 0,
      stillToGiveBackPaisa: 0,
      stillToCollectPaisa: 0,
    },
    byBuilding: [],
  };
  if (list.length === 0) return empty;
  const ids = list.map((s) => s.studentId);

  const [seatRows, tokenRows, balances, refundRows] = await Promise.all([
    db()
      .select({
        studentId: seatAssignments.studentId,
        buildingId: seatAssignments.buildingId,
        buildingCode: buildings.code,
        roomNumber: rooms.number,
        seatLabel: seats.label,
        rentPaisa: seatAssignments.rentPaisa,
        startDate: seatAssignments.startDate,
      })
      .from(seatAssignments)
      .innerJoin(buildings, eq(buildings.id, seatAssignments.buildingId))
      .innerJoin(rooms, eq(rooms.id, seatAssignments.roomId))
      .innerJoin(seats, eq(seats.id, seatAssignments.seatId))
      .where(inArray(seatAssignments.studentId, ids)),
    db()
      .select({
        id: tokens.id,
        studentId: tokens.studentId,
        code: tokens.code,
        totalPaisa: tokens.totalPaisa,
        createdAt: tokens.createdAt,
      })
      .from(tokens)
      .where(and(inArray(tokens.studentId, ids), eq(tokens.kind, kind === "joined" ? "admission" : "leave"))),
    db()
      .select({
        studentId: ledgerEntries.studentId,
        total: sql<string>`coalesce(sum(${ledgerEntries.debitPaisa} - ${ledgerEntries.creditPaisa}), 0)`.mapWith(
          Number,
        ),
      })
      .from(ledgerEntries)
      .where(and(eq(ledgerEntries.orgId, actor.orgId), inArray(ledgerEntries.studentId, ids)))
      .groupBy(ledgerEntries.studentId),
    kind === "left"
      ? db()
          .select({ studentId: refunds.studentId, amountPaisa: refunds.amountPaisa, createdAt: refunds.createdAt })
          .from(refunds)
          .where(inArray(refunds.studentId, ids))
      : Promise.resolve([] as { studentId: string; amountPaisa: number; createdAt: Date }[]),
  ]);

  const paidRows = tokenRows.length
    ? await db()
        .select({
          tokenId: payments.tokenId,
          total: sql<string>`coalesce(sum(${payments.amountPaisa}), 0)`.mapWith(Number),
        })
        .from(payments)
        .where(
          and(
            inArray(
              payments.tokenId,
              tokenRows.map((t) => t.id),
            ),
            isNull(payments.voidedAt),
          ),
        )
        .groupBy(payments.tokenId)
    : [];
  const paidOn = new Map(paidRows.map((r) => [r.tokenId, r.total]));
  const balanceOf = new Map(balances.map((b) => [b.studentId, b.total]));
  const rows: MovementRow[] = [];
  for (const s of list) {
    // The seat they came into (first) or the seat they left (last).
    const own = seatRows
      .filter((r) => r.studentId === s.studentId)
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
    const seat = kind === "joined" ? own[0] : own[own.length - 1];
    if (!seat) continue;
    if (buildingId && seat.buildingId !== buildingId) continue;
    if (allowed && !allowed.includes(seat.buildingId)) continue;
    const token = tokenRows.find((t) => t.studentId === s.studentId) ?? null;
    const givenBack =
      kind === "left"
        ? refundRows
            .filter((r) => r.studentId === s.studentId && (!token || r.createdAt >= token.createdAt))
            .reduce((sum, r) => sum + r.amountPaisa, 0)
        : 0;
    rows.push({
      studentId: s.studentId,
      studentCode: s.studentCode,
      fullName: s.fullName,
      phone: s.phone,
      status: s.status,
      admissionDate: s.admissionDate,
      leftDate: s.leftDate,
      stayedDays: s.leftDate ? dayNumber(s.leftDate) - dayNumber(s.admissionDate) + 1 : null,
      buildingCode: seat.buildingCode,
      seatText: `${seat.roomNumber}-${seat.seatLabel}`,
      rentPaisa: seat.rentPaisa,
      institute: s.university || s.college || s.school,
      hscBatch: s.hscBatch,
      token: token ? { code: token.code, totalPaisa: token.totalPaisa, paidPaisa: paidOn.get(token.id) ?? 0 } : null,
      givenBackPaisa: givenBack,
      balancePaisa: balanceOf.get(s.studentId) ?? 0,
    });
  }
  rows.sort(
    (a, b) =>
      (kind === "joined"
        ? a.admissionDate.localeCompare(b.admissionDate)
        : (a.leftDate ?? "").localeCompare(b.leftDate ?? "")) ||
      compareRoomNumbers(a.buildingCode, b.buildingCode) ||
      a.fullName.localeCompare(b.fullName),
  );

  const totals = { ...empty.totals, students: rows.length };
  const perBuilding = new Map<string, number>();
  for (const r of rows) {
    perBuilding.set(r.buildingCode, (perBuilding.get(r.buildingCode) ?? 0) + 1);
    if (kind === "joined") {
      totals.rentPaisa += r.rentPaisa;
      totals.billedPaisa += r.token?.totalPaisa ?? 0;
      totals.paidPaisa += r.token?.paidPaisa ?? 0;
    } else {
      totals.settlementGiveBackPaisa += Math.max(0, -(r.token?.totalPaisa ?? 0));
      totals.givenBackPaisa += r.givenBackPaisa;
      totals.stillToGiveBackPaisa += Math.max(0, -r.balancePaisa);
      totals.stillToCollectPaisa += Math.max(0, r.balancePaisa);
    }
  }
  return {
    kind,
    month,
    rows,
    totals,
    byBuilding: [...perBuilding]
      .map(([buildingCode, n]) => ({ buildingCode, students: n }))
      .sort((a, b) => compareRoomNumbers(a.buildingCode, b.buildingCode)),
  };
}
