import { Download } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Note } from "@/components/ui/note";
import { formatDate, formatPeriod, periodEnd, type Period } from "@/lib/dates";
import { cn } from "@/lib/utils";
import type { SessionUser } from "@/server/auth/session";
import { actualStatement } from "@/server/domain/actual-statement";
import { getCashStatement } from "@/server/services/finance";
import { stakeholderSharesFor } from "@/server/services/stakeholders";
import { amt, Lines, Section, StatementPaper, SubSection, Total } from "./statement-paper";

/**
 * Income statement in the usual accounting layout (like a printed / Excel statement): the money that really
 * came in and went out, all accounts together, for one month or since the start.
 */

export type StatementScope = "month" | "all";

export function parseStatementParams(p: { scope?: string }) {
  const scope: StatementScope = p.scope === "all" ? "all" : "month";
  return { scope };
}

export async function IncomeStatementView({
  actor,
  period,
  scope,
  href,
}: {
  actor: SessionUser;
  period: Period;
  scope: StatementScope;
  href: (p: { scope?: StatementScope }) => string;
}) {
  const [cash, shares] = await Promise.all([
    getCashStatement(actor, period, scope),
    stakeholderSharesFor(actor, period, scope),
  ]);
  const st = actualStatement(cash, shares);
  const upTo = cash.asOf < periodEnd(period) ? ` (up to ${formatDate(cash.asOf)})` : "";
  const when =
    scope === "month"
      ? `For the month of ${formatPeriod(period)}${upTo}`
      : `From the start up to ${formatDate(cash.asOf)}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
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
                k === scope ? "bg-brand text-white shadow-sm" : "text-ink-2 hover:bg-surface-2",
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <Button asChild variant="outline" className="ml-auto gap-1.5">
          <a href={`/api/finance/income-statement?month=${period}`}>
            <Download className="size-4" />
            Download Excel
          </a>
        </Button>
      </div>

      <StatementPaper orgName={actor.orgName} title="Income Statement" when={when}>
        <Section>Money in</Section>
        <Lines rows={st.moneyIn} empty="No money came in" />
        <Total label="Total money in" paisa={st.totalIn} />

        <Section>Money out</Section>
        <Lines rows={st.moneyOut} empty="No money went out" />
        <Total label="Total money out" paisa={st.totalOut} line="single" />

        <div className="h-2" />
        <Total label={st.net >= 0 ? "Net income" : "Net loss"} paisa={st.net} line="double" />

        {st.shareRows.length > 0 && (
          <>
            <Section>{st.net >= 0 ? "Net income shared by stakeholders" : "Net loss shared by stakeholders"}</Section>
            <Lines rows={st.shareRows} empty="No stakeholders" deep />
            <Total label="Total shared" paisa={st.totalShared} sub line="double" />
          </>
        )}

        <Section>Where the money is now</Section>
        <SubSection>By account</SubSection>
        <Lines rows={st.byAccount} empty="Nothing" deep />
        <Total label="Total" paisa={st.totalByAccount} sub line="single" />
        <SubSection>Kept in</SubSection>
        <Lines rows={st.keptIn} empty="Nothing" deep />
        <Total label="Total" paisa={st.totalKeptIn} sub line="double" />
      </StatementPaper>
      {st.shareRows.length > 0 && st.totalShared !== st.net && (
        <Note variant="bad" className="mx-auto w-full max-w-[860px]">
          The stakeholders&apos; shares and the net income differ by {amt(Math.abs(st.totalShared - st.net))}. Tell the
          developer.
        </Note>
      )}
      {st.totalByAccount !== st.totalKeptIn && (
        <Note variant="bad" className="mx-auto w-full max-w-[860px]">
          The accounts and the places money is kept differ by {amt(Math.abs(st.totalByAccount - st.totalKeptIn))}. Tell
          the developer.
        </Note>
      )}
      <p className="text-muted-foreground mx-auto w-full max-w-[860px] text-[12px] leading-relaxed">
        Only money that really moved. Students&apos; payments count when they are paid, whatever bill they were for;
        advance and meal deposits are included because the money came in. Transfers between cash, bKash and bank are not
        money in or out; what did not arrive goes to Waste, which no account pays. The net income is shared by the
        stakeholders&apos; percentages (Settings → Stakeholders); money they take out is not an expense. Amounts in
        brackets are negative.
      </p>
    </div>
  );
}
