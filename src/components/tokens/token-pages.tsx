import { BadgeCheck, ChartPie, FileCheck2, FilePlus2, Hourglass, ReceiptText, Sigma } from "lucide-react";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { KpiTile } from "@/components/ui/kpi";
import { Note } from "@/components/ui/note";
import { Select } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { currentPeriod, dhakaDate, formatPeriod, isValidPeriod } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import type { SessionUser } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { AppError } from "@/server/errors";
import { listBuildings } from "@/server/services/buildings";
import { planTokenRun } from "@/server/services/token-engine";
import {
  findLatestToken,
  getPrintableTokens,
  getTokenView,
  listBillingPeriods,
  listTokens,
} from "@/server/services/tokens";
import { RefundForm } from "@/components/students/leave-forms";
import { TokenCard } from "./token-card";
import { MonthEndButton } from "./month-end-button";
import { TokenPaymentForm } from "./token-payment-form";
import { TokenStateBadge } from "./token-status";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Token ID / Student ID / phone → the student's newest token. */
export function TokenSearch({
  action,
  defaultValue,
  error,
}: {
  action: string;
  defaultValue?: string;
  error?: string;
}) {
  return (
    <form method="get" action={action} className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2 sm:flex-nowrap">
        <Input
          name="find"
          defaultValue={defaultValue}
          placeholder="Token ID, Student ID or phone (e.g. 2610-207601A-001)"
          autoFocus
          className="h-10 text-[13.5px] sm:max-w-md"
        />
        <Button type="submit" className="h-10">
          Open token
        </Button>
      </div>
      {error && <p className="text-bad text-xs font-medium">{error}</p>}
    </form>
  );
}

/** Runs the search from ?find=… and opens the newest token. Returns an error message when nothing matched. */
export async function openTokenFromSearch(actor: SessionUser, basePath: string, find: string | undefined) {
  if (!find?.trim()) return undefined;
  let code: string;
  try {
    code = (await findLatestToken(actor, find)).code;
  } catch (e) {
    if (e instanceof AppError) return e.message;
    throw e;
  }
  redirect(`${basePath}/${encodeURIComponent(code)}`);
}

// ---------------------------------------------------------------------------
// The monthly run (admin)
// ---------------------------------------------------------------------------

async function TokenRunPanel({ actor, basePath }: { actor: SessionUser; basePath: string }) {
  const period = currentPeriod();
  const plan = await planTokenRun(db(), actor.orgId, period, dhakaDate());
  const nothingToDo = plan.tokens.length === 0 && plan.alreadyClosed;
  const thisMonth = plan.tokens.reduce((s, t) => s + t.currentTotalPaisa, 0);
  const total = plan.tokens.reduce((s, t) => s + t.totalPaisa, 0);

  return (
    <Card className="mb-6">
      <CardHeader>
        <div>
          <CardTitle>Tokens for {formatPeriod(period)}</CardTitle>
          <CardDescription>
            Every student gets one token a month. It is made by itself on the 1st at 12:05 AM once the first run has
            been done here. Students whose {formatPeriod(period)} token was already made (at admission or early) are
            skipped.
            {!plan.alreadyClosed && ` ${formatPeriod(plan.closePeriod)} is locked when this runs.`}
          </CardDescription>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {plan.blockers.length > 0 && (
          <Note variant="bad" className="flex-col items-start gap-1">
            <p className="font-semibold">Fix these first:</p>
            <ul className="list-disc pl-5">
              {plan.blockers.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
            <Link href="/admin/settings" className="hover:text-bad mt-1 font-semibold underline">
              Open Settings →
            </Link>
          </Note>
        )}
        <div className="grid grid-cols-1 gap-3.5 min-[1180px]:grid-cols-4 sm:grid-cols-2">
          <KpiTile icon={FilePlus2} label="New tokens" value={plan.tokens.length} />
          <KpiTile icon={FileCheck2} label="Already made" value={plan.tokensAlreadyMade} />
          <KpiTile icon={ReceiptText} label="This month's charges" value={formatTaka(thisMonth)} />
          <KpiTile icon={Sigma} label="Total (with dues)" value={formatTaka(total)} />
        </div>
        {plan.tokens.length > 0 && (
          <details className="border-line-2 bg-surface rounded-lg border p-3">
            <summary className="text-brand cursor-pointer text-[13.5px] font-semibold select-none hover:underline">
              Preview every token ({plan.tokens.length})
            </summary>
            <Table className="mt-3">
              <TableHeader>
                <TableRow>
                  <TableHead>Token ID</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead className="text-right">This month</TableHead>
                  <TableHead className="text-right">Pre meal</TableHead>
                  <TableHead className="text-right">Due</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {plan.tokens.map((t) => (
                  <TableRow key={t.student.studentId}>
                    <TableCell className="font-mono text-xs">{t.code}</TableCell>
                    <TableCell>
                      <span className="font-semibold">{t.student.fullName}</span>{" "}
                      <span className="text-muted-foreground font-mono text-xs">{t.student.studentCode}</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatTaka(t.currentTotalPaisa)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {t.meal ? formatTaka(t.meal.differencePaisa) : "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatTaka(t.dueTotalPaisa)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatTaka(t.totalPaisa)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </details>
        )}
        {plan.blockers.length === 0 && !nothingToDo && (
          <MonthEndButton
            period={period}
            label={`Make ${plan.tokens.length} token(s) for ${formatPeriod(period)}`}
            confirmText={`${plan.alreadyClosed ? "" : `${formatPeriod(plan.closePeriod)} will be locked. `}Make ${plan.tokens.length} token(s) for ${formatPeriod(period)}?`}
          />
        )}
        {nothingToDo && (
          <Note variant="ok">
            Everything is done for {formatPeriod(period)}.{" "}
            <Link href={`${basePath}?month=${period}`} className="font-semibold underline">
              See the tokens →
            </Link>
          </Note>
        )}
      </CardContent>
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Token list
// ---------------------------------------------------------------------------

const FILTERS = ["due", "unpaid", "partial", "paid", "carried"] as const;

export async function TokensPage({
  actor,
  basePath,
  searchParams,
}: {
  actor: SessionUser;
  basePath: string;
  searchParams: SearchParams;
}) {
  const find = one(searchParams.find);
  const findError = await openTokenFromSearch(actor, basePath, find);

  const monthParam = one(searchParams.month);
  const period = monthParam && isValidPeriod(monthParam) ? monthParam : currentPeriod();
  const buildingParam = one(searchParams.building);
  const buildingList = await listBuildings(actor);
  const buildingId = buildingList.some((b) => b.id === buildingParam) ? buildingParam : undefined;
  const statusParam = one(searchParams.status);
  const filter = FILTERS.find((f) => f === statusParam);
  const [rows, periods] = await Promise.all([listTokens(actor, period, buildingId, filter), listBillingPeriods(actor)]);
  const total = rows.reduce((s, r) => s + r.totalPaisa, 0);
  const paid = rows.reduce((s, r) => s + r.paidHerePaisa, 0);
  const remaining = rows.filter((r) => r.state !== "carried").reduce((s, r) => s + r.remainingPaisa, 0);
  const counts = { paid: 0, partial: 0, unpaid: 0, carried: 0, give_back: 0 };
  for (const r of rows) counts[r.state]++;
  const studentsPath = basePath.replace("/tokens", "/students");
  const printHref = `/print/tokens?${new URLSearchParams({ month: period, ...(buildingId ? { building: buildingId } : {}) })}`;

  return (
    <>
      <PageHeader title="Tokens" description="One token per student per month. Payments are taken on the token.">
        {rows.length > 0 && (
          <Button asChild variant="outline">
            <Link href={printHref} target="_blank">
              Print {rows.length} token(s)
            </Link>
          </Button>
        )}
      </PageHeader>

      <Card className="mb-6">
        <CardHeader>
          <div>
            <CardTitle>Find a token</CardTitle>
            <CardDescription>Any of a student&apos;s token IDs opens their newest token.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <TokenSearch action={basePath} defaultValue={find} error={findError} />
        </CardContent>
      </Card>

      {actor.role === "admin" && <TokenRunPanel actor={actor} basePath={basePath} />}

      <form method="get" className="mb-4 flex flex-wrap items-end gap-2.5">
        <div className="flex flex-col gap-1">
          <label className="text-ink-2 text-[12.5px] font-semibold">Month</label>
          <Input type="month" name="month" defaultValue={period} className="h-9 w-auto text-[13.5px]" />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-ink-2 text-[12.5px] font-semibold">Building</label>
          <Select name="building" defaultValue={buildingId ?? ""} className="h-9 w-auto min-w-36 text-[13.5px]">
            <option value="">All buildings</option>
            {buildingList.map((b) => (
              <option key={b.id} value={b.id}>
                {b.code}
              </option>
            ))}
          </Select>
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-ink-2 text-[12.5px] font-semibold">Status</label>
          <Select name="status" defaultValue={filter ?? ""} className="h-9 w-auto min-w-40 text-[13.5px]">
            <option value="">All</option>
            <option value="due">Not fully paid</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partly paid</option>
            <option value="paid">Paid</option>
            <option value="carried">Carried</option>
          </Select>
        </div>
        <Button type="submit" variant="outline" size="sm" className="h-9">
          Show
        </Button>
      </form>

      {rows.length > 0 && (
        <div className="mb-4 grid grid-cols-1 gap-3.5 min-[1180px]:grid-cols-4 sm:grid-cols-2">
          <KpiTile icon={ReceiptText} label={`Tokens (${formatPeriod(period)})`} value={formatTaka(total)} />
          <KpiTile icon={BadgeCheck} label="Paid on these tokens" value={formatTaka(paid)} />
          <KpiTile
            icon={Hourglass}
            label="Still to collect"
            value={formatTaka(remaining)}
            tone={remaining > 0 ? "red" : "default"}
          />
          <KpiTile
            icon={ChartPie}
            label="Paid · Partly · Unpaid · Carried"
            value={`${counts.paid} · ${counts.partial} · ${counts.unpaid} · ${counts.carried}`}
          />
        </div>
      )}

      <Card>
        <CardContent>
          {rows.length === 0 ? (
            <p className="text-muted-foreground p-6 text-sm">No tokens for {formatPeriod(period)}.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Token ID</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead className="text-right">This month</TableHead>
                  <TableHead className="text-right">Due</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Left</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono text-xs whitespace-nowrap">
                      {r.code ? (
                        <Link href={`${basePath}/${r.code}`} className="text-brand font-bold hover:underline">
                          {r.code}
                        </Link>
                      ) : (
                        "—"
                      )}
                      {r.early && (
                        <Badge variant="info" className="ml-1.5">
                          Early
                        </Badge>
                      )}
                      {r.kind === "admission" && (
                        <Badge variant="info" className="ml-1.5">
                          Admission
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <Link href={`${studentsPath}/${r.studentId}`} className="text-ink font-semibold hover:underline">
                        {r.fullName}
                      </Link>{" "}
                      <span className="text-muted-foreground font-mono text-xs">{r.studentCode}</span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatTaka(r.currentTotalPaisa)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTaka(r.previousTotalPaisa)}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{formatTaka(r.totalPaisa)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatTaka(r.paidHerePaisa)}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {r.state === "carried" ? "—" : formatTaka(r.remainingPaisa)}
                    </TableCell>
                    <TableCell>
                      <TokenStateBadge state={r.state} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {periods.length > 0 && (
        <p className="text-muted-foreground mt-4 text-xs font-medium">
          Months:{" "}
          {periods.map((p, i) => (
            <span key={p.id}>
              {i > 0 && " · "}
              <Link href={`${basePath}?month=${p.period}`} className="text-brand hover:underline">
                {formatPeriod(p.period)}
              </Link>
              {p.closedAt ? " (locked)" : ""}
            </span>
          ))}
        </p>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// One token
// ---------------------------------------------------------------------------

export async function TokenDetailPage({
  actor,
  basePath,
  code,
}: {
  actor: SessionUser;
  basePath: string;
  code: string;
}) {
  let view;
  try {
    view = await getTokenView(actor, decodeURIComponent(code));
  } catch (e) {
    if (e instanceof AppError && (e.code === "NOT_FOUND" || e.code === "FORBIDDEN")) notFound();
    throw e;
  }
  const { token, student } = view;
  const printable = await getPrintableTokens(actor, { tokenId: token.id });
  const isStaff = actor.role === "admin" || actor.role === "cashier";
  const studentsPath = basePath.replace("/tokens", "/students");
  const isLeave = token.kind === "leave";
  const extraPaisa = view.isLatest && !isLeave ? Math.max(0, view.paidHerePaisa - token.totalPaisa) : 0;
  const when = isLeave && student.leftDate ? `Left on ${student.leftDate}` : formatPeriod(token.period);

  return (
    <>
      <p className="mb-2 text-sm">
        <Link
          href={isStaff ? basePath : "/student/account"}
          className="text-muted-foreground hover:text-ink hover:underline"
        >
          ← {isStaff ? "Tokens" : "Account"}
        </Link>
      </p>
      <PageHeader
        title={token.code ?? "Token"}
        description={`${when} · ${student.name} · ID ${student.code}${view.buildingCode ? ` · ${view.buildingCode}` : ""}${token.seatText ? ` · ${token.seatText.replace(/^.*? · /, "")}` : ""}`}
      >
        <Button asChild variant="outline">
          <Link href={`/print/tokens?token=${token.id}`} target="_blank">
            Print
          </Link>
        </Button>
        {isStaff && (
          <Button asChild variant="outline">
            <Link href={`${studentsPath}/${student.id}`}>Student</Link>
          </Button>
        )}
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <TokenStateBadge state={view.state} />
        {token.early && <Badge variant="info">Made early</Badge>}
        {token.kind === "admission" && <Badge variant="info">Admission token</Badge>}
        {isLeave && <Badge variant="info">Leave token (final settlement)</Badge>}
      </div>

      {!view.isLatest && view.latestCode && (
        <Note variant="warn" className="mb-4">
          This is an older token. Anything unpaid here was moved to the newest token{" "}
          <Link href={`${basePath}/${view.latestCode}`} className="font-semibold underline">
            {view.latestCode}
          </Link>
          {isStaff ? ". Take payments there." : "."}
        </Note>
      )}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="flex flex-col gap-6 lg:col-span-3">
          <div className="overflow-x-auto">
            <div className="w-full max-w-[560px]">
              <TokenCard token={printable.tokens[0]} orgName={actor.orgName} accounts={printable.accounts} />
            </div>
          </div>
          {extraPaisa > 0 && (
            <Note variant="ok" className="text-sm">
              {formatTaka(extraPaisa)} extra paid. It is kept in the Meal account (as meal deposit) and taken off the
              next token.
            </Note>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Payment details</CardTitle>
            </CardHeader>
            <CardContent>
              {view.payments.length === 0 ? (
                <p className="text-muted-foreground text-sm">No payment yet.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Received in</TableHead>
                      <TableHead>TrxID</TableHead>
                      <TableHead>By</TableHead>
                      <TableHead className="text-right">Amount</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {view.payments.map((p) => (
                      <TableRow key={p.id} className={p.voidedAt ? "opacity-60" : undefined}>
                        <TableCell className="tabular-nums">
                          <Link
                            href={`/receipts/${p.id}`}
                            target="_blank"
                            className="text-brand font-semibold hover:underline"
                          >
                            {p.paidDate}
                          </Link>
                          <span className="text-muted-foreground ml-1 font-mono text-xs">{p.receiptNo}</span>
                          {p.voidedAt && (
                            <Badge variant="destructive" className="ml-2">
                              Void
                            </Badge>
                          )}
                          {p.note && <p className="text-muted-foreground text-xs">{p.note}</p>}
                        </TableCell>
                        <TableCell>{p.accountName}</TableCell>
                        <TableCell className="font-mono text-xs">{p.trxId ?? ""}</TableCell>
                        <TableCell className="text-muted-foreground">{p.receivedByName ?? ""}</TableCell>
                        <TableCell
                          className={
                            p.voidedAt ? "text-right tabular-nums line-through" : "text-right font-medium tabular-nums"
                          }
                        >
                          {formatTaka(p.amountPaisa)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>

        {isStaff && isLeave && view.giveBackPaisa > 0 && (
          <Card className="h-fit lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>Give money back</CardTitle>
                <CardDescription>
                  The hostel still owes {student.name} {formatTaka(view.giveBackPaisa)}. Record it when it is paid.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {actor.role !== "admin" ? (
                <p className="text-sm">Only the admin records money given back.</p>
              ) : view.accounts.length === 0 ? (
                <p className="text-sm">Add a payment account first (Settings → Payment accounts).</p>
              ) : (
                <RefundForm
                  studentId={student.id}
                  maxPaisa={view.giveBackPaisa}
                  accounts={view.accounts.map((a) => ({ id: a.id, name: a.name }))}
                />
              )}
            </CardContent>
          </Card>
        )}

        {isStaff && view.isLatest && (!isLeave || view.remainingPaisa > 0) && (
          <Card className="h-fit lg:col-span-2">
            <CardHeader>
              <div>
                <CardTitle>Take payment</CardTitle>
                <CardDescription>
                  Type the total. It is shared between the three accounts; change a part if needed.
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent>
              {view.accounts.length === 0 ? (
                <p className="text-sm">
                  Add a payment account first{actor.role === "admin" ? " (Settings → Payment accounts)" : ""}.
                </p>
              ) : (
                <TokenPaymentForm
                  studentId={student.id}
                  tokenCode={token.code ?? ""}
                  remainingPaisa={view.remainingPaisa}
                  fundDues={view.fundDues}
                  order={view.paymentOrder}
                  accounts={view.accounts.map((a) => ({ id: a.id, name: a.name, method: a.method }))}
                />
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
