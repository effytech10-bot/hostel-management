import { Download, HandCoins, Receipt, TrendingDown, Wallet } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { KpiTile } from "@/components/ui/kpi";
import { PrintButton } from "@/components/ui/print-button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { addMonths, currentPeriod, formatDate, formatPeriod, isValidPeriod, periodEnd, type Period } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/server/auth/session";
import { getExpenseStatement, type StatementSegment } from "@/server/services/finance";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const anchor = (name: string) => `seg-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

/** Change against last month: "▲ ৳2,000" (more went out) or "▼ ৳500" (less). */
function Change({ now, before }: { now: number; before: number }) {
  if (!before && !now) return <span className="text-muted-foreground">—</span>;
  const d = now - before;
  if (d === 0) return <span className="text-muted-foreground">same</span>;
  return (
    <span className={cn("font-semibold whitespace-nowrap", d > 0 ? "text-bad" : "text-ok")}>
      {d > 0 ? "▲" : "▼"} {formatTaka(Math.abs(d))}
    </span>
  );
}

function SummaryRow({ s, total }: { s: StatementSegment; total: number }) {
  const share = total ? s.totalPaisa / total : 0;
  return (
    <TableRow className={cn(!s.count && "text-muted-foreground")}>
      <TableCell className={cn("whitespace-normal", s.kind !== "expense" && "pl-6")}>
        {s.count ? (
          <a href={`#${anchor(s.name)}`} className="text-ink font-semibold hover:underline">
            {s.name}
          </a>
        ) : (
          <span>{s.name}</span>
        )}
      </TableCell>
      <TableCell className="text-right tabular-nums">{s.count || "—"}</TableCell>
      <TableCell className="text-right font-semibold tabular-nums">
        {s.totalPaisa ? formatTaka(s.totalPaisa) : "—"}
      </TableCell>
      <TableCell className="hidden md:table-cell">
        {s.totalPaisa > 0 && (
          <span className="flex items-center gap-2">
            <span className="bg-surface-3 h-2 flex-1 overflow-hidden rounded-full">
              <span
                className={cn("block h-full rounded-full", s.kind === "expense" ? "bg-gold" : "bg-night")}
                style={{ width: `${Math.max(2, share * 100)}%` }}
              />
            </span>
            <span className="text-muted-foreground w-11 text-right text-[12px] tabular-nums">
              {Math.round(share * 100)}%
            </span>
          </span>
        )}
      </TableCell>
      <TableCell className="text-right tabular-nums">{s.prevPaisa ? formatTaka(s.prevPaisa) : "—"}</TableCell>
      <TableCell className="text-right text-[12.5px]">
        <Change now={s.totalPaisa} before={s.prevPaisa} />
      </TableCell>
    </TableRow>
  );
}

function SegmentCard({ s, lastMonth, extra }: { s: StatementSegment; lastMonth: string; extra?: string }) {
  return (
    <Card id={anchor(s.name)} className="scroll-mt-24 break-inside-avoid">
      <CardHeader>
        <div className="min-w-0">
          <CardTitle className="flex flex-wrap items-center gap-2">
            {s.name}
            {s.kind !== "expense" && <Badge variant="secondary">Not an expense</Badge>}
          </CardTitle>
          <CardDescription>
            {s.count} line{s.count === 1 ? "" : "s"}
            {s.hint ? ` · ${s.hint}` : ""}
          </CardDescription>
        </div>
        <div className="text-right">
          <p className="text-ink text-[20px] leading-tight font-extrabold tabular-nums">{formatTaka(s.totalPaisa)}</p>
          <p className="text-[12px]">
            <Change now={s.totalPaisa} before={s.prevPaisa} />
            <span className="text-muted-foreground"> vs {lastMonth}</span>
          </p>
        </div>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>{s.kind === "stakeholder" ? "Who" : "What"}</TableHead>
              <TableHead>Paid from</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody pageSize={0}>
            {s.entries.map((e) => (
              <TableRow key={e.id}>
                <TableCell className="whitespace-nowrap tabular-nums">
                  {formatDate(e.date)}
                  <span className="text-muted-foreground block font-mono text-[11px]">{e.voucherNo}</span>
                </TableCell>
                <TableCell className="whitespace-normal">
                  <span className="text-ink font-medium">{e.title}</span>
                  {(e.buildingCode || e.note || e.byName) && (
                    <span className="text-muted-foreground block text-xs">
                      {[e.buildingCode && `Building ${e.buildingCode}`, e.note, e.byName && `by ${e.byName}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-[12.5px] whitespace-nowrap">{e.paidFrom}</TableCell>
                <TableCell className="text-right font-semibold tabular-nums">{formatTaka(e.amountPaisa)}</TableCell>
              </TableRow>
            ))}
            <TableRow pin="bottom" className="bg-surface-2 font-bold">
              <TableCell colSpan={3}>Total · {s.name}</TableCell>
              <TableCell className="text-right tabular-nums">{formatTaka(s.totalPaisa)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
        {extra && <p className="text-muted-foreground mt-2 text-[12px]">{extra}</p>}
      </CardContent>
    </Card>
  );
}

/**
 * Expenses → Expense statement: every taka that left the business in one month, segment by segment, like the
 * hostel's cost sheets: each expense category (money given back to students is in Others Expense), then the
 * stakeholders' money.
 */
export async function ExpenseStatementPage({
  actor,
  searchParams,
}: {
  actor: SessionUser;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const monthParam = one(searchParams.month);
  const period: Period =
    monthParam && isValidPeriod(monthParam) && monthParam <= currentPeriod() ? monthParam : currentPeriod();
  const st = await getExpenseStatement(actor, period);
  const month = formatPeriod(period);
  const lastMonth = formatPeriod(addMonths(period, -1));
  const usedCategories = st.categories.filter((c) => c.count > 0);
  const unused = st.categories.filter((c) => c.count === 0);
  const usedOthers = st.others.filter((c) => c.count > 0);
  const stakeholders = st.others.find((o) => o.kind === "stakeholder");
  const biggest = [...usedCategories].sort((a, b) => b.totalPaisa - a.totalPaisa)[0];
  const self = (p: Period) => `/admin/expenses/statement?month=${p}`;
  const upTo = st.asOf < periodEnd(period) ? ` (up to ${formatDate(st.asOf)})` : "";
  const putBack = st.stakeholderPutBackPaisa
    ? `They also put back ${formatTaka(st.stakeholderPutBackPaisa)} this month (Stakeholders page).`
    : undefined;

  return (
    <>
      <p className="mb-2 text-sm print:hidden">
        <Link href={`/admin/expenses?month=${period}`} className="text-muted-foreground hover:text-ink hover:underline">
          ← Expenses & transfers
        </Link>
      </p>
      <PageHeader
        title={`Expense statement · ${month}`}
        description={`Every taka that went out of the business${upTo}, segment by segment.`}
      >
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <Button asChild variant="outline" size="sm">
            <Link href={self(addMonths(period, -1))}>← {lastMonth}</Link>
          </Button>
          <form method="get" className="flex items-center gap-2">
            <Input
              type="month"
              name="month"
              defaultValue={period}
              max={currentPeriod()}
              aria-label="Month"
              className="h-9 w-auto text-[13.5px]"
            />
            <Button type="submit" variant="outline" size="sm" className="h-9">
              Open
            </Button>
          </form>
          {period < currentPeriod() && (
            <Button asChild variant="outline" size="sm">
              <Link href={self(addMonths(period, 1))}>{formatPeriod(addMonths(period, 1))} →</Link>
            </Button>
          )}
          <PrintButton />
          <Button asChild size="sm" className="gap-1.5">
            <a href={`/api/finance/expense-statement?month=${period}`}>
              <Download className="size-4" />
              Excel
            </a>
          </Button>
        </div>
      </PageHeader>

      <div className="stagger mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiTile
          icon={Wallet}
          label={`Money out in ${month}`}
          value={formatTaka(st.totalPaisa)}
          note={st.prevTotalPaisa ? `${lastMonth}: ${formatTaka(st.prevTotalPaisa)}` : `Nothing in ${lastMonth}`}
          tone="red"
        />
        <KpiTile
          icon={TrendingDown}
          label="Expenses"
          value={formatTaka(st.expenseTotalPaisa)}
          note={`${st.count} lines in ${usedCategories.length} categories`}
        />
        <KpiTile
          icon={HandCoins}
          label="Stakeholders took"
          value={formatTaka(stakeholders?.totalPaisa ?? 0)}
          note={
            st.stakeholderPutBackPaisa
              ? `Put back ${formatTaka(st.stakeholderPutBackPaisa)}`
              : "Taken out of the business"
          }
          href="/admin/stakeholders"
        />
        <KpiTile
          icon={Receipt}
          label="Biggest category"
          value={biggest ? formatTaka(biggest.totalPaisa) : "—"}
          note={
            biggest
              ? `${biggest.name}${st.givenBackPaisa && biggest.name === "Others Expense" ? " (with money given back)" : ""}`
              : "Nothing spent yet"
          }
        />
      </div>

      <Card className="mb-5">
        <CardHeader>
          <div>
            <CardTitle>Summary · {month}</CardTitle>
            <CardDescription>
              Each segment&apos;s total and its share of all the money that went out. Click one to jump to its lines.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Segment</TableHead>
                <TableHead className="text-right">Lines</TableHead>
                <TableHead className="text-right">{month}</TableHead>
                <TableHead className="hidden w-[26%] md:table-cell">Share</TableHead>
                <TableHead className="text-right">{lastMonth}</TableHead>
                <TableHead className="text-right">Change</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody pageSize={0}>
              {st.categories.map((c) => (
                <SummaryRow key={c.name} s={c} total={st.totalPaisa} />
              ))}
              <TableRow className="bg-surface-2/70 font-bold">
                <TableCell>Total expenses</TableCell>
                <TableCell className="text-right tabular-nums">{st.count}</TableCell>
                <TableCell className="text-right tabular-nums">{formatTaka(st.expenseTotalPaisa)}</TableCell>
                <TableCell className="hidden md:table-cell" />
                <TableCell className="text-right tabular-nums">{formatTaka(st.expensePrevPaisa)}</TableCell>
                <TableCell className="text-right text-[12.5px]">
                  <Change now={st.expenseTotalPaisa} before={st.expensePrevPaisa} />
                </TableCell>
              </TableRow>
              {st.others.map((o) => (
                <SummaryRow key={o.name} s={o} total={st.totalPaisa} />
              ))}
              <TableRow pin="bottom" className="bg-surface-2 border-ink/30 border-t-2 font-extrabold">
                <TableCell>Total money out</TableCell>
                <TableCell />
                <TableCell className="text-right tabular-nums">{formatTaka(st.totalPaisa)}</TableCell>
                <TableCell className="hidden md:table-cell" />
                <TableCell className="text-right tabular-nums">{formatTaka(st.prevTotalPaisa)}</TableCell>
                <TableCell className="text-right text-[12.5px]">
                  <Change now={st.totalPaisa} before={st.prevTotalPaisa} />
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {usedCategories.length + usedOthers.length === 0 ? (
        <Card>
          <CardContent>
            <p className="text-muted-foreground p-6 text-center text-sm">No money went out in {month}.</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-2">
          {usedCategories.map((c) => (
            <SegmentCard key={c.name} s={c} lastMonth={lastMonth} />
          ))}
          {usedOthers.map((o) => (
            <SegmentCard
              key={o.name}
              s={o}
              lastMonth={lastMonth}
              extra={o.kind === "stakeholder" ? putBack : undefined}
            />
          ))}
        </div>
      )}

      {unused.length > 0 && (
        <p className="text-muted-foreground mt-5 text-[12.5px]">
          Nothing spent in {month} on:{" "}
          {unused.map((c, i) => (
            <span key={c.name}>
              {i > 0 && ", "}
              <Badge variant="outline">{c.name}</Badge>
            </span>
          ))}
        </p>
      )}
      <p className="text-muted-foreground mt-3 text-[12px]">
        Money moved between cash, bKash and bank is not here: it stays in the business. Cancelled entries are not
        counted. What the stakeholders took is not an expense (it does not lower the profit), but it is money out.
      </p>
    </>
  );
}
