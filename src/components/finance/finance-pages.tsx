import { FileSpreadsheet, Scale, TrendingDown, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/layout/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { KpiTile } from "@/components/ui/kpi";
import { Note } from "@/components/ui/note";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { TabsNav } from "@/components/ui/tabs-nav";
import { addMonths, currentPeriod, formatDate, formatPeriod, isValidPeriod, type Period } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";
import { METHOD_LABEL } from "@/lib/validation/payments";
import type { SessionUser } from "@/server/auth/session";
import { buildAccountFlow, combineAccounts, HOSTEL_ACCOUNT_COLOR, HOSTEL_ACCOUNT_LABEL } from "@/server/domain/finance";
import { formatMealUnits } from "@/server/domain/meals";
import { listBuildings } from "@/server/services/buildings";
import { IncomeStatementView, parseStatementParams, type StatementScope } from "./income-statement-view";
import {
  CASHBOOK_TYPES,
  getCashbookDetail,
  type CashbookFilter,
  type CashbookType,
  getFinanceOverview,
  listExpenseCategories,
  listFinanceEntries,
} from "@/server/services/finance";
import { listPaymentAccounts } from "@/server/services/payments";
import { EntryForm, VoidEntry } from "./entry-form";
import { BalanceSheetView } from "./balance-sheet-view";
import { MoneyFlow } from "./money-flow";

const BASE = "/admin/finance";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABS = [
  { key: "overview", label: "Overview" },
  { key: "cashbook", label: "Cash book" },
  { key: "income", label: "Income statement" },
  { key: "statements", label: "Balance sheet" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const tk = (paisa: number) => formatTaka(paisa);
/** Money with a sign in front, for "in / out" lists. */
const signed = (paisa: number) => (paisa === 0 ? "—" : `${paisa > 0 ? "+" : "−"}${formatTaka(Math.abs(paisa))}`);

function Row({
  label,
  value,
  strong,
  tone,
  hint,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  strong?: boolean;
  tone?: "ok" | "bad";
  hint?: string;
}) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3 py-[5px] text-[13.5px]", strong && "font-bold")}>
      <span className={strong ? "text-ink" : "text-ink-2"}>
        {label}
        {hint && <span className="text-muted-foreground block text-[11.5px] font-normal">{hint}</span>}
      </span>
      <span className={cn("text-ink shrink-0 tabular-nums", tone === "ok" && "text-ok", tone === "bad" && "text-bad")}>
        {value}
      </span>
    </div>
  );
}

const Divider = () => <div className="border-line-2 my-2 border-t" />;
const SubTitle = ({ children }: { children: React.ReactNode }) => (
  <p className="text-muted-foreground mt-1 mb-0.5 text-[11.5px] font-semibold tracking-wide uppercase">{children}</p>
);

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export async function FinancePage({
  actor,
  searchParams,
}: {
  actor: SessionUser;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  // Expenses & owner money moved to its own page in the menu; old links still work.
  if (one(searchParams.tab) === "expenses") {
    const m = one(searchParams.month);
    redirect(`/admin/expenses${m ? `?month=${encodeURIComponent(m)}` : ""}`);
  }
  const tab = (TABS.find((t) => t.key === one(searchParams.tab))?.key ?? "overview") as Tab;

  const monthParam = one(searchParams.month);
  const period =
    monthParam && isValidPeriod(monthParam) && monthParam <= currentPeriod() ? monthParam : currentPeriod();
  // Cash book filters; nothing chosen = everything.
  const cbType = CASHBOOK_TYPES.find((t) => t === one(searchParams.type));
  const statement = parseStatementParams({ scope: one(searchParams.scope) });
  const walletParam = one(searchParams.wallet);
  const wallet = walletParam && UUID_RE.test(walletParam) ? walletParam : undefined;
  const href = (p: {
    tab?: Tab;
    month?: Period;
    wallet?: string;
    type?: CashbookType | "all";
    scope?: StatementScope;
  }) => {
    const t = p.tab ?? tab;
    const q = new URLSearchParams({ tab: t, month: p.month ?? period });
    if (t === "cashbook") {
      const w = p.wallet ?? wallet;
      const ty = p.type ?? cbType;
      if (w && w !== "all") q.set("wallet", w);
      if (ty && ty !== "all") q.set("type", ty);
    }
    if (t === "income") {
      q.set("scope", p.scope ?? statement.scope);
    }
    return `${BASE}?${q}`;
  };

  return (
    <>
      <PageHeader title="Finance" description="One hostel account: what came in, what went out, and the profit.">
        <Button asChild variant="outline" size="sm">
          <Link href={href({ month: addMonths(period, -1) })}>← {formatPeriod(addMonths(period, -1))}</Link>
        </Button>
        <form method="get" className="flex items-center gap-2">
          <input type="hidden" name="tab" value={tab} />
          {tab === "cashbook" && (
            <>
              {wallet && <input type="hidden" name="wallet" value={wallet} />}
              {cbType && <input type="hidden" name="type" value={cbType} />}
            </>
          )}
          {tab === "income" && (
            <>
              <input type="hidden" name="scope" value={statement.scope} />
            </>
          )}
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
            <Link href={href({ month: addMonths(period, 1) })}>{formatPeriod(addMonths(period, 1))} →</Link>
          </Button>
        )}
      </PageHeader>

      <TabsNav
        className="mb-5"
        items={TABS.map((t) => ({ key: t.key, label: t.label, href: href({ tab: t.key }), active: t.key === tab }))}
      />

      {tab === "overview" && <Overview actor={actor} period={period} href={href} />}
      {tab === "cashbook" && <Cashbook actor={actor} period={period} filter={{ wallet, type: cbType }} href={href} />}
      {tab === "income" && <IncomeStatementView actor={actor} period={period} scope={statement.scope} href={href} />}
      {tab === "statements" && <BalanceSheetView actor={actor} period={period} />}
    </>
  );
}

// ---------------------------------------------------------------------------
// Overview
// ---------------------------------------------------------------------------

async function Overview({
  actor,
  period,
  href,
}: {
  actor: SessionUser;
  period: Period;
  href: (p: { tab?: Tab; wallet?: string }) => string;
}) {
  const d = await getFinanceOverview(actor, period);
  const month = formatPeriod(period);
  const when = d.isCurrent ? "now" : `at the end of ${month}`;
  const outside = d.totals.wastePaisa + d.totals.stakeholdersPaisa;
  const match = d.totals.inHandPaisa + outside === d.totals.accountsPaisa;
  const extras = [d.totals.wastePaisa ? "Waste" : null, d.totals.stakeholdersPaisa ? "money with stakeholders" : null]
    .filter(Boolean)
    .join(" + ");
  // The three accounts only exist inside a payment; here they are one hostel account.
  const acc = combineAccounts(d.accounts);
  const into = acc.studentInPaisa + acc.ownerInPaisa + Math.max(0, acc.movedPaisa);
  const out = d.totals.expensePaisa + acc.refundedPaisa + acc.ownerOutPaisa + Math.max(0, -acc.movedPaisa);
  const dueNow = d.accounts.reduce((s, a) => s + a.dueNowPaisa, 0);
  const creditNow = d.accounts.reduce((s, a) => s + a.creditNowPaisa, 0);
  const notReceived = d.rent.expectedPaisa + d.rent.changedPaisa - d.rent.receivedPaisa;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiTile
          icon={TrendingUp}
          label={`Earned in ${month}`}
          value={tk(d.totals.incomePaisa)}
          note="Rent + meals eaten + service charge"
        />
        <KpiTile
          icon={TrendingDown}
          label={`Spent in ${month}`}
          value={tk(d.totals.expensePaisa)}
          note="All expenses"
        />
        <KpiTile
          icon={Scale}
          label={d.totals.profitPaisa >= 0 ? "Profit" : "Loss"}
          value={tk(Math.abs(d.totals.profitPaisa))}
          tone={d.totals.profitPaisa >= 0 ? "green" : "red"}
          note="Earned − spent"
        />
        <KpiTile
          icon={Wallet}
          label={`Money in hand ${when}`}
          value={tk(d.totals.inHandPaisa)}
          note="Cash + bKash / Nagad + bank"
        />
      </div>

      {d.meal.ratesMissing && (
        <Note variant="warn">Meal rates for {month} are not set in Settings, so the meal income shows as ৳0.</Note>
      )}

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Where the money came from and where it went · {month}</CardTitle>
            <CardDescription>
              Left: the balance at the start and the money that came in. Right: the money that went out and the balance{" "}
              {when}. Thicker = more money; point at a band to see the amount.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-1">
          <p className="text-muted-foreground text-[12.5px] tabular-nums">
            Start <b className="text-ink font-semibold">{tk(acc.openingPaisa)}</b> + in{" "}
            <b className="text-ink font-semibold">{tk(into)}</b> − out{" "}
            <b className="text-ink font-semibold">{tk(out)}</b> = {when}{" "}
            <b className="text-ink font-semibold">{tk(acc.closingPaisa)}</b>
          </p>
          <MoneyFlow
            flow={buildAccountFlow(acc, {
              endLabel: d.isCurrent ? "Balance now" : "Balance at the end",
              label: HOSTEL_ACCOUNT_LABEL,
              maxCategories: 7,
            })}
            legend={false}
            note={false}
            minHeight={220}
            color={HOSTEL_ACCOUNT_COLOR}
            label="Money flow of the hostel account"
          />
        </CardContent>
      </Card>

      <div className="grid gap-5 xl:grid-cols-3">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>{HOSTEL_ACCOUNT_LABEL}</CardTitle>
              <CardDescription>Balance {when}</CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href={href({ tab: "cashbook" })}>Cash book</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <p className={cn("text-[27px] leading-tight font-bold tabular-nums", acc.closingPaisa < 0 && "text-bad")}>
              {tk(acc.closingPaisa)}
            </p>
            <SubTitle>Money in and out this month</SubTitle>
            <Row label="At the start of the month" value={tk(acc.openingPaisa)} />
            <Row label="Students paid" value={signed(acc.studentInPaisa)} />
            {acc.refundedPaisa !== 0 && <Row label="Given back to students" value={signed(-acc.refundedPaisa)} />}
            {acc.ownerInPaisa !== 0 && <Row label="Owner put in" value={signed(acc.ownerInPaisa)} />}
            <Row label="Expenses" value={signed(-d.totals.expensePaisa)} />
            {acc.ownerOutPaisa !== 0 && <Row label="Owner took out" value={signed(-acc.ownerOutPaisa)} />}
            {acc.movedPaisa !== 0 && <Row label="Not matched" value={signed(acc.movedPaisa)} tone="bad" />}
            <Divider />
            <Row label={`Balance ${when}`} value={tk(acc.closingPaisa)} strong />

            <SubTitle>Profit this month</SubTitle>
            <Row
              label="Earned"
              hint="rent + meals eaten × rate + service (advance is not income)"
              value={tk(d.totals.incomePaisa)}
            />
            <Row label="Spent" value={tk(d.totals.expensePaisa)} />
            <Divider />
            <Row
              label={d.totals.profitPaisa >= 0 ? "Profit" : "Loss"}
              value={tk(Math.abs(d.totals.profitPaisa))}
              tone={d.totals.profitPaisa >= 0 ? "ok" : "bad"}
              strong
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Students&apos; bills · {month}</CardTitle>
              <CardDescription>What the tokens asked for and what came in.</CardDescription>
            </div>
          </CardHeader>
          <CardContent>
            <SubTitle>Rent</SubTitle>
            <Row label={`Expected (${d.rent.tokens} tokens)`} value={tk(d.rent.expectedPaisa)} />
            {d.rent.changedPaisa !== 0 && <Row label="Changed (left / adjusted)" value={signed(d.rent.changedPaisa)} />}
            <Row label="Received" value={tk(d.rent.receivedPaisa)} />
            <Row label="Not received yet" value={tk(notReceived)} tone={notReceived > 0 ? "bad" : undefined} />

            <SubTitle>Meals</SubTitle>
            <Row
              label={`Expected: ${d.meal.expected.meals} meals`}
              hint={`${d.meal.students} students, if nobody turns a meal off`}
              value={tk(d.meal.expected.costPaisa)}
            />
            <Row
              label={`Eaten${d.isCurrent ? " so far" : ""}: ${d.meal.eaten.meals} meals`}
              hint={`= ${formatMealUnits(d.meal.eaten.halfUnits)} full meals (breakfast is half)`}
              value={tk(d.meal.eaten.costPaisa)}
            />
            <Row label="Paid by students for this month" value={tk(d.meal.receivedPaisa)} />

            <SubTitle>Service charge</SubTitle>
            <Row label="Charged" value={tk(d.service.chargedPaisa)} />
            <Row label="Received" value={tk(d.service.receivedPaisa)} />

            <SubTitle>Students, right now</SubTitle>
            <Row label="Still to pay" value={tk(dueNow)} tone={dueNow > 0 ? "bad" : undefined} />
            {creditNow !== 0 && <Row label="Paid ahead / to give back" value={tk(creditNow)} />}
            <Row
              label="Advance held"
              hint="students' money, given back when they leave"
              value={tk(d.rent.advanceHeldPaisa)}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Spent on · {month}</CardTitle>
              <CardDescription>Expenses by category.</CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href={`/admin/expenses?month=${period}`}>Expenses</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {acc.expenses.length === 0 ? (
              <p className="text-muted-foreground text-[13px]">No expenses this month.</p>
            ) : (
              <>
                {acc.expenses.map((e) => (
                  <Row key={e.name} label={e.name} value={tk(e.amountPaisa)} />
                ))}
                <Divider />
                <Row label="Total" value={tk(d.totals.expensePaisa)} strong />
              </>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div>
            <CardTitle>Where the money is kept</CardTitle>
            <CardDescription>
              The same money as the hostel account, counted by cash box, mobile banking and bank. Click one to see its
              cash book (transfers included).
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Kept in</TableHead>
                <TableHead className="text-right">Start of month</TableHead>
                <TableHead className="text-right">Came in</TableHead>
                <TableHead className="text-right">Went out</TableHead>
                <TableHead className="text-right">Balance {when}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {d.wallets.map((w) => (
                <TableRow key={w.id}>
                  <TableCell>
                    <Link
                      href={href({ tab: "cashbook", wallet: w.id })}
                      className="text-brand font-medium hover:underline"
                    >
                      {w.name}
                    </Link>
                    <span className="text-muted-foreground ml-1.5 text-xs">{METHOD_LABEL[w.method]}</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{tk(w.openingPaisa)}</TableCell>
                  <TableCell className="text-right tabular-nums">{tk(w.inPaisa)}</TableCell>
                  <TableCell className="text-right tabular-nums">{tk(w.outPaisa)}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{tk(w.closingPaisa)}</TableCell>
                </TableRow>
              ))}
              {d.waste.closingPaisa !== 0 && (
                <TableRow>
                  <TableCell>
                    <span className="font-medium">Waste</span>
                    <span className="text-muted-foreground ml-1.5 text-xs">lost in transfers</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{tk(d.waste.openingPaisa)}</TableCell>
                  <TableCell className="text-right tabular-nums">{tk(d.waste.duringPaisa)}</TableCell>
                  <TableCell className="text-right tabular-nums">{tk(0)}</TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">{tk(d.waste.closingPaisa)}</TableCell>
                </TableRow>
              )}
              {d.stakeholders.closingPaisa !== 0 && (
                <TableRow>
                  <TableCell>
                    <Link href="/admin/stakeholders" className="text-brand font-medium hover:underline">
                      With stakeholders
                    </Link>
                    <span className="text-muted-foreground ml-1.5 text-xs">taken − put back</span>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{tk(d.stakeholders.openingPaisa)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {tk(Math.max(0, d.stakeholders.duringPaisa))}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {tk(Math.max(0, -d.stakeholders.duringPaisa))}
                  </TableCell>
                  <TableCell className="text-right font-semibold tabular-nums">
                    {tk(d.stakeholders.closingPaisa)}
                  </TableCell>
                </TableRow>
              )}
              <TableRow pin="bottom" className="bg-surface-2 font-bold">
                <TableCell>Total</TableCell>
                <TableCell className="text-right tabular-nums">
                  {tk(
                    d.wallets.reduce((s, w) => s + w.openingPaisa, 0) +
                      d.waste.openingPaisa +
                      d.stakeholders.openingPaisa,
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {tk(
                    d.wallets.reduce((s, w) => s + w.inPaisa, 0) +
                      d.waste.duringPaisa +
                      Math.max(0, d.stakeholders.duringPaisa),
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {tk(d.wallets.reduce((s, w) => s + w.outPaisa, 0) + Math.max(0, -d.stakeholders.duringPaisa))}
                </TableCell>
                <TableCell className="text-right tabular-nums">{tk(d.totals.inHandPaisa + outside)}</TableCell>
              </TableRow>
            </TableBody>
          </Table>
          <Note variant={match ? "ok" : "bad"} className="mt-3">
            {match
              ? `✓ The hostel account (${tk(d.totals.accountsPaisa)}) is equal to the money kept in cash, bKash and bank${extras ? ` plus ${extras}` : ""}.`
              : `The hostel account is ${tk(d.totals.accountsPaisa)} but cash + bKash + bank${extras ? ` + ${extras}` : ""} is ${tk(d.totals.inHandPaisa + outside)}. Tell the developer.`}
          </Note>
        </CardContent>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Expenses & owner money
// ---------------------------------------------------------------------------

const KIND_BADGE = {
  expense: { label: "Expense", variant: "secondary" },
  owner_withdraw: { label: "Owner took", variant: "warn" },
  owner_deposit: { label: "Owner put in", variant: "info" },
  transfer_out: { label: "Transfer", variant: "info" },
  transfer_in: { label: "Transfer", variant: "info" },
  transfer_waste: { label: "Waste", variant: "warn" },
  stakeholder_withdraw: { label: "Stakeholder took", variant: "gold" },
  stakeholder_deposit: { label: "Stakeholder put in", variant: "info" },
} as const;

/** Expenses & owner money: its own page in the menu (admin). */
export async function ExpensesPage({
  actor,
  searchParams,
}: {
  actor: SessionUser;
  searchParams: Record<string, string | string[] | undefined>;
}) {
  const monthParam = one(searchParams.month);
  const period =
    monthParam && isValidPeriod(monthParam) && monthParam <= currentPeriod() ? monthParam : currentPeriod();
  const href = (p: Period) => `/admin/expenses?month=${p}`;
  return (
    <>
      <PageHeader
        title="Expenses & transfers"
        description="Type every expense and every transfer between cash, bKash and bank."
      >
        <Button asChild size="sm" className="gap-1.5">
          <Link href={`/admin/expenses/statement?month=${period}`}>
            <FileSpreadsheet className="size-4" />
            Expense statement
          </Link>
        </Button>
        <Button asChild variant="outline" size="sm">
          <Link href={href(addMonths(period, -1))}>← {formatPeriod(addMonths(period, -1))}</Link>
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
            <Link href={href(addMonths(period, 1))}>{formatPeriod(addMonths(period, 1))} →</Link>
          </Button>
        )}
      </PageHeader>
      <Expenses actor={actor} period={period} />
    </>
  );
}

async function Expenses({ actor, period }: { actor: SessionUser; period: Period }) {
  const [entries, categories, accounts, buildings] = await Promise.all([
    listFinanceEntries(actor, { period }),
    listExpenseCategories(actor),
    listPaymentAccounts(actor),
    listBuildings(actor),
  ]);
  const live = entries.filter((e) => !e.voidedAt);
  const spent = live.filter((e) => e.kind === "expense").reduce((s, e) => s + e.amountPaisa, 0);
  // A transfer shows as one row (its "out" side), with where it arrived.
  const arrivedIn = new Map(
    entries.filter((e) => e.kind === "transfer_in" && e.transferId).map((e) => [e.transferId!, e.accountName]),
  );
  const outVoucher = new Map(
    entries.filter((e) => e.kind === "transfer_out" && e.transferId).map((e) => [e.transferId!, e.voucherNo]),
  );
  const shown = entries.filter((e) => e.kind !== "transfer_in");
  const transfers = live.filter((e) => e.kind === "transfer_out").length;

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
      <Card className="h-fit">
        <CardHeader>
          <div>
            <CardTitle>New entry</CardTitle>
            <CardDescription>Every expense is paid from the hostel account.</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {accounts.length === 0 ? (
            <p className="text-sm">Add a payment account first (Settings → Where money is received).</p>
          ) : (
            <EntryForm
              categories={categories}
              accounts={accounts.map((a) => ({ id: a.id, name: a.name, method: a.method }))}
              buildings={buildings.filter((b) => b.isActive).map((b) => ({ id: b.id, code: b.code }))}
            />
          )}
        </CardContent>
      </Card>

      <Card className="min-w-0">
        <CardHeader>
          <div>
            <CardTitle>Entries of {formatPeriod(period)}</CardTitle>
            <CardDescription>
              {live.filter((e) => e.kind !== "transfer_in").length} entries · expenses {tk(spent)}
              {transfers > 0 ? ` · ${transfers} transfer${transfers > 1 ? "s" : ""}` : ""}. A wrong entry is cancelled,
              never deleted.
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {shown.length === 0 ? (
            <p className="text-muted-foreground py-4 text-sm">Nothing typed for this month yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>What</TableHead>
                  <TableHead>Paid from</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead />
                </TableRow>
              </TableHeader>
              <TableBody>
                {shown.map((e) => (
                  <TableRow key={e.id} className={e.voidedAt ? "opacity-60" : undefined}>
                    <TableCell className="tabular-nums">
                      {formatDate(e.entryDate)}
                      <span className="text-muted-foreground block font-mono text-xs">{e.voucherNo}</span>
                    </TableCell>
                    <TableCell className="max-w-64 whitespace-normal">
                      <span className="font-medium">{e.title}</span>{" "}
                      {e.voidedAt ? (
                        <Badge variant="destructive">Cancelled</Badge>
                      ) : (
                        e.kind !== "expense" && (
                          <Badge variant={KIND_BADGE[e.kind].variant}>{KIND_BADGE[e.kind].label}</Badge>
                        )
                      )}
                      <span className="text-muted-foreground block text-xs">
                        {[
                          e.category,
                          e.kind === "transfer_waste" &&
                            e.transferId &&
                            `did not arrive in transfer ${outVoucher.get(e.transferId) ?? ""}`,
                          e.buildingCode && `Building ${e.buildingCode}`,
                          e.note,
                          e.byName && `by ${e.byName}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                        {e.voidedAt && ` · cancelled: ${e.voidReason}`}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {e.kind === "transfer_out" ? (
                        <>
                          {e.accountName} → {arrivedIn.get(e.transferId ?? "") ?? "?"}
                        </>
                      ) : e.kind === "stakeholder_withdraw" ? (
                        <>
                          {e.accountName} → {e.stakeholderName}
                        </>
                      ) : e.kind === "stakeholder_deposit" ? (
                        <>
                          {e.stakeholderName} → {e.accountName}
                        </>
                      ) : (
                        e.accountName
                      )}
                    </TableCell>
                    <TableCell
                      className={cn("text-right font-semibold tabular-nums", e.voidedAt && "font-normal line-through")}
                    >
                      {tk(e.amountPaisa)}
                    </TableCell>
                    <TableCell className="text-right">
                      {!e.voidedAt &&
                        (e.kind === "transfer_waste" ? (
                          <span className="text-muted-foreground text-[11.5px]">cancel with the transfer</span>
                        ) : (
                          <VoidEntry entryId={e.id} transfer={e.kind === "transfer_out"} />
                        ))}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Cash book
// ---------------------------------------------------------------------------

const TYPE_LABEL: Record<CashbookType, string> = {
  payment: "Payments",
  refund: "Refunds",
  expense: "Expenses",
  owner: "Owner money",
  stakeholder: "Stakeholders",
  transfer: "Transfers",
  credit: "Credit moved",
};

/** Every transaction of the month in one list; filters are optional. */
async function Cashbook({
  actor,
  period,
  filter,
  href,
}: {
  actor: SessionUser;
  period: Period;
  filter: CashbookFilter;
  href: (p: { wallet?: string; type?: CashbookType | "all" }) => string;
}) {
  const book = await getCashbookDetail(actor, period, filter);
  const showBalance = !filter.type;
  const balances: number[] = [];
  book.rows.reduce((bal, r) => {
    balances.push(bal + r.amountPaisa);
    return bal + r.amountPaisa;
  }, book.openingPaisa);
  const moneyIn = book.rows.filter((r) => r.amountPaisa > 0).reduce((s, r) => s + r.amountPaisa, 0);
  const moneyOut = -book.rows.filter((r) => r.amountPaisa < 0).reduce((s, r) => s + r.amountPaisa, 0);
  const walletName = book.wallets.find((w) => w.id === filter.wallet)?.name;
  const what = [
    HOSTEL_ACCOUNT_LABEL,
    walletName ? `kept in ${walletName}` : null,
    filter.type ? TYPE_LABEL[filter.type].toLowerCase() : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const pill = (active: boolean) =>
    cn(
      "rounded-[8px] px-2.5 py-1 text-[12.5px] font-semibold transition-colors",
      active ? "bg-brand text-white" : "text-ink-2 hover:bg-surface-2",
    );
  const group = (label: string, items: { key: string; label: string; href: string; active: boolean }[]) => (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-muted-foreground w-20 text-[11.5px] font-semibold uppercase">{label}</span>
      <div className="border-line bg-surface flex flex-wrap gap-1 rounded-[10px] border p-1">
        {items.map((i) => (
          <Link key={i.key} href={i.href} className={pill(i.active)} aria-current={i.active ? "page" : undefined}>
            {i.label}
          </Link>
        ))}
      </div>
    </div>
  );

  return (
    <Card>
      <CardHeader className="flex-col items-stretch gap-3">
        <div>
          <CardTitle>Cash book · {formatPeriod(period)}</CardTitle>
          <CardDescription>
            Every transaction, one line each: payments, refunds, expenses, stakeholder money and transfers. Showing:{" "}
            {what}.
          </CardDescription>
        </div>
        <div className="flex flex-col gap-2">
          {book.wallets.length > 0 &&
            group("Kept in", [
              { key: "all", label: "All", href: href({ wallet: "all" }), active: !filter.wallet },
              ...book.wallets.map((w) => ({
                key: w.id,
                label: w.name,
                href: href({ wallet: w.id }),
                active: filter.wallet === w.id,
              })),
            ])}
          {group("Type", [
            { key: "all", label: "All", href: href({ type: "all" }), active: !filter.type },
            // Student credit moved between Rent / Meal / Service is not money in or out of the hostel account.
            ...CASHBOOK_TYPES.filter((t) => t !== "credit").map((t) => ({
              key: t,
              label: TYPE_LABEL[t],
              href: href({ type: t }),
              active: filter.type === t,
            })),
          ])}
        </div>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>What</TableHead>
              <TableHead>No.</TableHead>
              <TableHead>Kept in</TableHead>
              <TableHead className="text-right">In</TableHead>
              <TableHead className="text-right">Out</TableHead>
              {showBalance && <TableHead className="text-right">Balance</TableHead>}
            </TableRow>
          </TableHeader>
          <TableBody>
            {showBalance && (
              <TableRow pin="top" className="bg-surface-2 font-semibold">
                <TableCell colSpan={6}>Balance at the start of the month</TableCell>
                <TableCell className="text-right tabular-nums">{tk(book.openingPaisa)}</TableCell>
              </TableRow>
            )}
            {book.rows.map((r, i) => (
              <TableRow key={r.key}>
                <TableCell className="whitespace-nowrap tabular-nums">{formatDate(r.date)}</TableCell>
                <TableCell className="max-w-72 whitespace-normal">
                  {r.text}
                  {r.detail && <span className="text-muted-foreground ml-1.5 text-xs">{r.detail}</span>}
                </TableCell>
                <TableCell className="font-mono text-xs">
                  {r.href ? (
                    <Link href={r.href} target="_blank" className="text-brand hover:underline">
                      {r.ref}
                    </Link>
                  ) : (
                    r.ref
                  )}
                </TableCell>
                <TableCell className="text-[12.5px] whitespace-nowrap">
                  {r.keptIn ?? <span className="text-muted-foreground">—</span>}
                </TableCell>
                <TableCell className="text-right tabular-nums">{r.amountPaisa > 0 ? tk(r.amountPaisa) : ""}</TableCell>
                <TableCell className="text-right tabular-nums">{r.amountPaisa < 0 ? tk(-r.amountPaisa) : ""}</TableCell>
                {showBalance && (
                  <TableCell className={cn("text-right tabular-nums", balances[i] < 0 && "text-bad")}>
                    {tk(balances[i])}
                  </TableCell>
                )}
              </TableRow>
            ))}
            {book.rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={showBalance ? 7 : 6} className="text-muted-foreground py-5 text-center">
                  Nothing this month.
                </TableCell>
              </TableRow>
            )}
            <TableRow pin="bottom" className="bg-surface-2 font-bold">
              <TableCell colSpan={4}>
                {showBalance ? `Total · balance on ${formatDate(book.asOf)}` : `Total · ${book.rows.length} lines`}
              </TableCell>
              <TableCell className="text-right tabular-nums">{tk(moneyIn)}</TableCell>
              <TableCell className="text-right tabular-nums">{tk(moneyOut)}</TableCell>
              {showBalance && <TableCell className="text-right tabular-nums">{tk(book.closingPaisa)}</TableCell>}
            </TableRow>
          </TableBody>
        </Table>
        <p className="text-muted-foreground mt-3 text-[12px]">
          Transfers between cash, bKash and bank show on both sides; what did not arrive goes to Waste. Money a
          stakeholder takes or puts back changes the cash, not the hostel account.
        </p>
      </CardContent>
    </Card>
  );
}
