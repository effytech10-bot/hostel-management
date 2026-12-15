import { ArrowDownCircle, Banknote, CalendarDays, HandCoins, Home, LogIn, LogOut, ReceiptText } from "lucide-react";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { KpiTile } from "@/components/ui/kpi";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPeriod } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import type { SessionUser } from "@/server/auth/session";
import { studentMovementReport, type MovementKind } from "@/server/services/student-movement";

/** "3 Dec" */
const day = (d: string) => `${Number(d.slice(8, 10))} ${formatPeriod(d.slice(0, 7)).slice(0, 3)}`;

function stayed(days: number) {
  if (days < 31) return `${days} day${days === 1 ? "" : "s"}`;
  const m = Math.floor(days / 30.44);
  return `${m} month${m === 1 ? "" : "s"}`;
}

/**
 * "New this month" (students admitted in the month) and "Left this month" (students whose last day is in it).
 * The page gives the month / building filter bar and the CSV button.
 */
export async function MovementReport({
  actor,
  area,
  kind,
  month,
  buildingId,
  filters,
  csv,
}: {
  actor: SessionUser;
  area: string;
  kind: MovementKind;
  month: string;
  buildingId?: string;
  filters: React.ReactNode;
  csv: React.ReactNode;
}) {
  const data = await studentMovementReport(actor, kind, month, buildingId);
  const t = data.totals;
  const tokensPath = `${area}/tokens`;
  const studentsPath = `${area}/students`;
  const joined = kind === "joined";

  return (
    <>
      {filters}

      <div className="mb-6 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiTile
          icon={joined ? LogIn : LogOut}
          label={joined ? "New students" : "Students left"}
          value={String(t.students)}
          note={
            data.byBuilding.length > 0
              ? data.byBuilding.map((b) => `${b.buildingCode}: ${b.students}`).join(" · ")
              : formatPeriod(month)
          }
        />
        {joined ? (
          <>
            <KpiTile icon={Home} label="New monthly rent" value={formatTaka(t.rentPaisa)} note="Rent of their seats" />
            <KpiTile icon={ReceiptText} label="Admission bills" value={formatTaka(t.billedPaisa)} />
            <KpiTile
              icon={Banknote}
              tone={t.billedPaisa - t.paidPaisa > 0 ? "red" : "green"}
              label="Paid on admission bills"
              value={formatTaka(t.paidPaisa)}
              note={
                t.billedPaisa - t.paidPaisa > 0 ? `${formatTaka(t.billedPaisa - t.paidPaisa)} not paid yet` : "All paid"
              }
            />
          </>
        ) : (
          <>
            <KpiTile
              icon={ReceiptText}
              label="Final settlements"
              value={formatTaka(t.settlementGiveBackPaisa)}
              note="To give back on the leave tokens"
            />
            <KpiTile icon={HandCoins} tone="green" label="Given back" value={formatTaka(t.givenBackPaisa)} />
            <KpiTile
              icon={ArrowDownCircle}
              tone={t.stillToGiveBackPaisa > 0 || t.stillToCollectPaisa > 0 ? "red" : "green"}
              label="Still to give back"
              value={formatTaka(t.stillToGiveBackPaisa)}
              note={
                t.stillToCollectPaisa > 0
                  ? `${formatTaka(t.stillToCollectPaisa)} still to collect`
                  : "Nothing to collect"
              }
            />
          </>
        )}
      </div>

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle>
              {joined ? "Admitted" : "Left"} in {formatPeriod(month)}
            </CardTitle>
            <CardDescription>
              {joined
                ? "Students whose admission date is in this month, with their admission bill."
                : "Students whose last day is in this month, with their leave token (final settlement)."}
            </CardDescription>
          </div>
          {data.rows.length > 0 && csv}
        </CardHeader>
        <CardContent>
          {data.rows.length === 0 ? (
            <p className="text-muted flex items-center gap-2 py-4 text-sm">
              <CalendarDays className="size-4" />
              {joined ? "Nobody was admitted" : "Nobody left"} in {formatPeriod(month)}.
            </p>
          ) : joined ? (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Admitted</TableHead>
                  <TableHead>Seat</TableHead>
                  <TableHead>Study</TableHead>
                  <TableHead className="text-right">Admission bill</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead>Now</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((r) => {
                  const left = (r.token?.totalPaisa ?? 0) - (r.token?.paidPaisa ?? 0);
                  return (
                    <TableRow key={r.studentId}>
                      <TableCell>
                        <Link
                          href={`${studentsPath}/${r.studentId}`}
                          className="text-brand font-semibold hover:underline"
                        >
                          {r.fullName}
                        </Link>
                        <div className="text-muted text-xs">
                          ID <span className="font-mono">{r.studentCode}</span> · {r.phone}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{day(r.admissionDate)}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {r.buildingCode} · {r.seatText}
                        <div className="text-muted text-xs tabular-nums">{formatTaka(r.rentPaisa)}/month</div>
                      </TableCell>
                      <TableCell className="max-w-[220px]">
                        <span className="block truncate">{r.institute ?? "—"}</span>
                        {r.hscBatch && <span className="text-muted text-xs">HSC {r.hscBatch}</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.token ? (
                          r.token.code ? (
                            <Link href={`${tokensPath}/${r.token.code}`} className="hover:underline">
                              {formatTaka(r.token.totalPaisa)}
                            </Link>
                          ) : (
                            formatTaka(r.token.totalPaisa)
                          )
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        <span className="font-semibold">{formatTaka(r.token?.paidPaisa ?? 0)}</span>
                        {left > 0 && <div className="text-bad text-xs">{formatTaka(left)} left</div>}
                      </TableCell>
                      <TableCell>
                        <Badge variant={r.status === "active" ? "success" : "secondary"}>
                          {r.status === "active" ? "Active" : `Left ${r.leftDate ? day(r.leftDate) : ""}`}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Last day</TableHead>
                  <TableHead>Stayed</TableHead>
                  <TableHead>Seat</TableHead>
                  <TableHead className="text-right">Final settlement</TableHead>
                  <TableHead className="text-right">Given back</TableHead>
                  <TableHead className="text-right">Still open</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.rows.map((r) => {
                  const total = r.token?.totalPaisa ?? 0;
                  return (
                    <TableRow key={r.studentId}>
                      <TableCell>
                        <Link
                          href={`${studentsPath}/${r.studentId}`}
                          className="text-brand font-semibold hover:underline"
                        >
                          {r.fullName}
                        </Link>
                        <div className="text-muted text-xs">
                          ID <span className="font-mono">{r.studentCode}</span> · {r.phone}
                        </div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">{r.leftDate ? day(r.leftDate) : "—"}</TableCell>
                      <TableCell className="whitespace-nowrap">
                        {r.stayedDays !== null ? stayed(r.stayedDays) : "—"}
                        <div className="text-muted text-xs">since {r.admissionDate}</div>
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        {r.buildingCode} · {r.seatText}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.token ? (
                          <>
                            <span
                              className={
                                total < 0 ? "text-ok font-semibold" : total > 0 ? "text-bad font-semibold" : ""
                              }
                            >
                              {total < 0
                                ? `give back ${formatTaka(-total)}`
                                : total > 0
                                  ? `pays ${formatTaka(total)}`
                                  : "settled"}
                            </span>
                            {r.token.code && (
                              <div>
                                <Link
                                  href={`${tokensPath}/${r.token.code}`}
                                  className="text-muted font-mono text-[11px] hover:underline"
                                >
                                  {r.token.code}
                                </Link>
                              </div>
                            )}
                          </>
                        ) : (
                          <span className="text-muted">no leave token</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.givenBackPaisa > 0 ? formatTaka(r.givenBackPaisa) : <span className="text-muted">—</span>}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {r.balancePaisa < 0 ? (
                          <span className="text-ok font-semibold">give back {formatTaka(-r.balancePaisa)}</span>
                        ) : r.balancePaisa > 0 ? (
                          <span className="text-bad font-semibold">collect {formatTaka(r.balancePaisa)}</span>
                        ) : (
                          <Badge variant="success">All settled</Badge>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {!joined && data.rows.some((r) => r.balancePaisa < 0) && actor.role === "admin" && (
        <p className="text-muted mt-3 text-[12.5px]">
          Money is given back from the student&apos;s page (Manage → Pay money back) or the leave token.
        </p>
      )}
      {!joined && data.rows.some((r) => r.balancePaisa < 0) && actor.role !== "admin" && (
        <p className="text-muted mt-3 text-[12.5px]">The admin gives the money back.</p>
      )}
    </>
  );
}
