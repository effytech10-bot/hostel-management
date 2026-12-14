import { Download } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Note } from "@/components/ui/note";
import { formatDate, formatPeriod, periodEnd, type Period } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/server/auth/session";
import { FUND_COLOR, FUND_LABEL, FUNDS, type Fund } from "@/server/domain/finance";
import { formatPercent } from "@/server/domain/stakeholders";
import { stakeholderSharesFor } from "@/server/services/stakeholders";
import type { StatementLine } from "@/server/domain/income-statement";
import { METHOD_LABEL } from "@/lib/validation/payments";
import {
  getCashStatement,
  getIncomeStatement,
  type CashStatement,
  type IncomeStatement,
} from "@/server/services/finance";
import { amt, Lines, Section, StatementPaper, SubSection, Total, type StatementRow } from "./statement-paper";

/**
 * Income statement in the usual accounting layout (like a printed / Excel statement), two ways:
 *  - Actual (default): the money that really came in and went out (cash).
 *  - Theoretical: what each account earned (charged, meals eaten) and spent.
 * One account at a time (Rent & advance, Meal, Service) or all accounts together.
 */

export type StatementAccount = Fund | "all";
export type StatementScope = "month" | "all";
export type StatementBasis = "actual" | "theoretical";

export const STATEMENT_ACCOUNTS: { key: StatementAccount; label: string }[] = [
  ...FUNDS.map((f) => ({ key: f as StatementAccount, label: FUND_LABEL[f] })),
  { key: "all", label: "All accounts" },
];

export function parseStatementParams(p: { acct?: string; scope?: string; basis?: string }) {
  const account = (STATEMENT_ACCOUNTS.find((a) => a.key === p.acct)?.key ?? "rent") as StatementAccount;
  const scope: StatementScope = p.scope === "all" ? "all" : "month";
  const basis: StatementBasis = p.basis === "theoretical" ? "theoretical" : "actual";
  return { account, scope, basis };
}

const BASES: { key: StatementBasis; label: string; hint: string }[] = [
  { key: "actual", label: "Actual", hint: "Money that really came in and went out" },
  { key: "theoretical", label: "Theoretical", hint: "What was earned (charged, meals eaten) and spent" },
];

type Row = StatementRow;

function pick(lines: StatementLine[], scope: StatementScope): Row[] {
  return lines
    .map((l) => ({
      key: l.key,
      label: l.label,
      // The meals note counts this month's meals only.
      note: scope === "all" && l.key.startsWith("meals") ? undefined : l.note,
      paisa: scope === "month" ? l.monthPaisa : l.allPaisa,
    }))
    .filter((r) => r.paisa !== 0);
}

/** All accounts together: lines with the same name are added up. */
function merge(lists: StatementLine[][]): StatementLine[] {
  const out: StatementLine[] = [];
  for (const l of lists.flat()) {
    const same = out.find((x) => x.label === l.label);
    if (same) {
      same.monthPaisa += l.monthPaisa;
      same.allPaisa += l.allPaisa;
    } else out.push({ ...l, key: `${l.key}-${out.length}` });
  }
  return out;
}

export function statementOf(s: Pick<IncomeStatement, "accounts">, account: StatementAccount, scope: StatementScope) {
  const accounts = account === "all" ? s.accounts : s.accounts.filter((a) => a.fund === account);
  const income = pick(merge(accounts.map((a) => a.income)), scope);
  const expenses = pick(merge(accounts.map((a) => a.expenses)), scope);
  const totalIncome = income.reduce((t, r) => t + r.paisa, 0);
  const totalExpenses = expenses.reduce((t, r) => t + r.paisa, 0);
  return { income, expenses, totalIncome, totalExpenses, net: totalIncome - totalExpenses };
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

export async function IncomeStatementView({
  actor,
  period,
  account,
  scope,
  basis,
  href,
}: {
  actor: SessionUser;
  period: Period;
  account: StatementAccount;
  scope: StatementScope;
  basis: StatementBasis;
  href: (p: { acct?: StatementAccount; scope?: StatementScope; basis?: StatementBasis }) => string;
}) {
  const [s, cash, shares] = await Promise.all([
    basis === "theoretical" ? getIncomeStatement(actor, period) : null,
    basis === "actual" ? getCashStatement(actor, period, scope) : null,
    basis === "actual" && account === "all" ? stakeholderSharesFor(actor, period, scope) : null,
  ]);
  const asOf = (s?.asOf ?? cash?.asOf)!;
  const accountName = STATEMENT_ACCOUNTS.find((a) => a.key === account)!.label;
  const upTo = asOf < periodEnd(period) ? ` (up to ${formatDate(asOf)})` : "";
  const when =
    scope === "month" ? `For the month of ${formatPeriod(period)}${upTo}` : `From the start up to ${formatDate(asOf)}`;

  return (
    <div className="flex flex-col gap-4">
      {/* Actual (cash) or Theoretical (earned) */}
      <div className="grid gap-2 sm:grid-cols-2">
        {BASES.map((b) => {
          const active = b.key === basis;
          return (
            <Link
              key={b.key}
              href={href({ basis: b.key })}
              aria-current={active ? "page" : undefined}
              className={cn(
                "rounded-[12px] border-2 px-4 py-3 transition-colors",
                active
                  ? "border-brand bg-brand text-white shadow-sm"
                  : "border-line bg-surface text-ink hover:border-brand/50 hover:bg-surface-2",
              )}
            >
              <span className="block text-[16px] font-extrabold">{b.label}</span>
              <span className={cn("block text-[12.5px]", active ? "text-white/85" : "text-muted-foreground")}>
                {b.hint}
              </span>
            </Link>
          );
        })}
      </div>

      {/* Choose the account and the time span */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <nav aria-label="Account" className="border-line bg-surface flex flex-wrap gap-1 rounded-[11px] border p-1">
            {STATEMENT_ACCOUNTS.map((a) => {
              const active = a.key === account;
              return (
                <Link
                  key={a.key}
                  href={href({ acct: a.key })}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "inline-flex items-center gap-2 rounded-[8px] px-3 py-1.5 text-[13px] font-semibold transition-colors",
                    active ? "bg-brand text-white shadow-sm" : "text-ink-2 hover:bg-surface-2",
                  )}
                >
                  {a.key !== "all" && (
                    <span
                      aria-hidden
                      className={cn("size-2 rounded-full", active && "ring-2 ring-white/70")}
                      style={{ background: FUND_COLOR[a.key] }}
                    />
                  )}
                  {a.label}
                </Link>
              );
            })}
          </nav>
          <nav aria-label="Time span" className="border-line bg-surface flex gap-1 rounded-[11px] border p-1">
            {(
              [
                ["month", formatPeriod(period)],
                ["all", "Since the start"],
              ] as const
            ).map(([k, label]) => (
              <Link
                key={k}
                href={href({ scope: k })}
                aria-current={k === scope ? "page" : undefined}
                className={cn(
                  "rounded-[8px] px-3 py-1.5 text-[13px] font-semibold transition-colors",
                  k === scope ? "bg-surface-3 text-ink" : "text-muted-foreground hover:bg-surface-2",
                )}
              >
                {label}
              </Link>
            ))}
          </nav>
        </div>
        <Button asChild variant="outline" className="ml-auto gap-1.5">
          <a href={`/api/finance/income-statement?month=${period}`}>
            <Download className="size-4" />
            Download Excel
          </a>
        </Button>
      </div>

      {cash ? (
        <ActualStatement
          cash={cash}
          account={account}
          orgName={actor.orgName}
          accountName={accountName}
          when={when}
          shares={shares}
        />
      ) : (
        <TheoreticalStatement
          s={s!}
          account={account}
          scope={scope}
          orgName={actor.orgName}
          accountName={accountName}
          when={when}
        />
      )}
    </div>
  );
}

function TheoreticalStatement({
  s,
  account,
  scope,
  orgName,
  accountName,
  when,
}: {
  s: IncomeStatement;
  account: StatementAccount;
  scope: StatementScope;
  orgName: string;
  accountName: string;
  when: string;
}) {
  const st = statementOf(s, account, scope);
  return (
    <>
      {s.ratesMissing && (
        <Note variant="warn">Some months have meals but no meal rates in Settings; their meal income counts as 0.</Note>
      )}
      <StatementPaper orgName={orgName} title={`Income Statement (Theoretical) · ${accountName}`} when={when}>
        <Section>Income</Section>
        <Lines rows={st.income} empty="No income" />
        <Total label="Total income" paisa={st.totalIncome} />

        <Section>Expenses</Section>
        <Lines rows={st.expenses} empty="No expenses" />
        <Total label="Total expenses" paisa={st.totalExpenses} line="single" />

        <div className="h-2" />
        <Total label={st.net >= 0 ? "Net profit" : "Net loss"} paisa={st.net} line="double" />
      </StatementPaper>
      <p className="text-muted-foreground mx-auto w-full max-w-[860px] text-[12px] leading-relaxed">
        Theoretical: income is what the account charged; meal income is the meals actually eaten × the meal rates,
        whether paid or not. Advance, meal deposits and the owner&apos;s own money are not income. Expenses are the ones
        typed in Finance for the account. Amounts in brackets are negative.
      </p>
    </>
  );
}

function ActualStatement({
  cash,
  account,
  orgName,
  accountName,
  when,
  shares,
}: {
  cash: CashStatement;
  account: StatementAccount;
  orgName: string;
  accountName: string;
  when: string;
  shares: Awaited<ReturnType<typeof stakeholderSharesFor>>;
}) {
  const all = account === "all";
  const accounts = all ? cash.accounts : cash.accounts.filter((a) => a.fund === account);
  // All accounts together: credit moved between two of them is not money in or out of the hostel.
  const inside = (l: { key: string }) => all && (l.key.startsWith("from-") || l.key.startsWith("to-"));
  const merge = (lists: StatementRow[][]) => {
    const out: StatementRow[] = [];
    for (const l of lists.flat()) {
      if (inside(l)) continue;
      const same = out.find((x) => x.label === l.label);
      if (same) same.paisa += l.paisa;
      else out.push({ ...l, key: `${l.key}-${out.length}` });
    }
    return out.filter((l) => l.paisa !== 0);
  };
  const moneyIn = merge(accounts.map((a) => a.moneyIn));
  const moneyOut = merge(accounts.map((a) => a.moneyOut));
  const totalIn = moneyIn.reduce((t, l) => t + l.paisa, 0);
  const totalOut = moneyOut.reduce((t, l) => t + l.paisa, 0);
  const net = totalIn - totalOut;

  const byAccount: StatementRow[] = cash.accounts.map((a) => ({
    key: `acc-${a.fund}`,
    label: FUND_LABEL[a.fund],
    paisa: a.closingPaisa,
  }));
  const keptIn: StatementRow[] = [
    ...cash.wallets
      .filter((w) => w.closingPaisa !== 0)
      .map((w) => ({ key: `w-${w.id}`, label: w.name, note: METHOD_LABEL[w.method], paisa: w.closingPaisa })),
    ...(cash.waste.closingPaisa !== 0
      ? [
          {
            key: "waste",
            label: "Waste",
            note: "lost in transfers, e.g. bKash charges",
            paisa: cash.waste.closingPaisa,
          },
        ]
      : []),
    ...(cash.stakeholders.closingPaisa !== 0
      ? [
          {
            key: "stakeholders",
            label: "With stakeholders",
            note: "taken out minus put back",
            paisa: cash.stakeholders.closingPaisa,
          },
        ]
      : []),
  ];
  const sum = (rows: StatementRow[]) => rows.reduce((t, r) => t + r.paisa, 0);
  const shareRows: StatementRow[] = (shares ?? []).map((s) => ({
    key: `sh-${s.id}`,
    label: s.name,
    note: formatPercent(s.shareBp),
    paisa: s.paisa,
  }));

  return (
    <>
      <StatementPaper orgName={orgName} title={`Income Statement (Actual) · ${accountName}`} when={when}>
        <Section>Money in</Section>
        <Lines rows={moneyIn} empty="No money came in" />
        <Total label="Total money in" paisa={totalIn} />

        <Section>Money out</Section>
        <Lines rows={moneyOut} empty="No money went out" />
        <Total label="Total money out" paisa={totalOut} line="single" />

        <div className="h-2" />
        <Total label={net >= 0 ? "Net income" : "Net loss"} paisa={net} line="double" />

        {all && shareRows.length > 0 && (
          <>
            <Section>{net >= 0 ? "Net income shared by stakeholders" : "Net loss shared by stakeholders"}</Section>
            <Lines rows={shareRows} empty="No stakeholders" deep />
            <Total label="Total shared" paisa={sum(shareRows)} sub line="double" />
          </>
        )}

        {all && (
          <>
            <Section>Where the money is now</Section>
            <SubSection>By account</SubSection>
            <Lines rows={byAccount} empty="Nothing" deep />
            <Total label="Total" paisa={sum(byAccount)} sub line="single" />
            <SubSection>Kept in</SubSection>
            <Lines rows={keptIn} empty="Nothing" deep />
            <Total label="Total" paisa={sum(keptIn)} sub line="double" />
          </>
        )}
      </StatementPaper>
      {all && shareRows.length > 0 && sum(shareRows) !== net && (
        <Note variant="bad" className="mx-auto w-full max-w-[860px]">
          The stakeholders&apos; shares and the net income differ by {amt(Math.abs(sum(shareRows) - net))}. Tell the
          developer.
        </Note>
      )}
      {all && sum(byAccount) !== sum(keptIn) && (
        <Note variant="bad" className="mx-auto w-full max-w-[860px]">
          The accounts and the places money is kept differ by {amt(Math.abs(sum(byAccount) - sum(keptIn)))}. Tell the
          developer.
        </Note>
      )}
      <p className="text-muted-foreground mx-auto w-full max-w-[860px] text-[12px] leading-relaxed">
        Actual: only money that really moved. Students&apos; payments count when they are paid, whatever bill they were
        for; advance and meal deposits are included because the money came in. Transfers between cash, bKash and bank
        are not money in or out; what did not arrive goes to Waste, which no account pays. The net income of all
        accounts is shared by the stakeholders&apos; percentages (Settings → Stakeholders); money they take out is not
        an expense. Amounts in brackets are negative.
      </p>
    </>
  );
}
