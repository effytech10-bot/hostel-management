import { Note } from "@/components/ui/note";
import { formatDate, type Period } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { METHOD_LABEL } from "@/lib/validation/payments";
import type { SessionUser } from "@/server/auth/session";
import { db } from "@/server/db/client";
import { getStatements } from "@/server/services/finance";
import { getPaymentOrder } from "@/server/services/org-settings";
import { fundOrderLabel } from "@/server/domain/finance";
import { Lines, Section, StatementPaper, SubSection, Total, type StatementRow } from "./statement-paper";

/**
 * Balance sheet in the usual accounting layout:
 * ASSETS (cash and bank, receivables) = LIABILITIES (students' money) + OWNER'S EQUITY.
 * The whole hostel at the end of the chosen month (or today for the running month).
 */
export async function BalanceSheetView({ actor, period }: { actor: SessionUser; period: Period }) {
  const [s, order] = await Promise.all([getStatements(actor, period), getPaymentOrder(db(), actor.orgId)]);
  const bs = s.balanceSheet;
  const nonZero = (rows: StatementRow[]) => rows.filter((r) => r.paisa !== 0);

  const cash: StatementRow[] = nonZero(
    bs.wallets.map((w) => ({
      key: `w-${w.id}`,
      label: w.name,
      note: METHOD_LABEL[w.method],
      paisa: w.closingPaisa,
    })),
  );
  const receivables: StatementRow[] = nonZero([
    {
      key: "dues",
      label: "Students' dues (accounts receivable)",
      note: "bills up to this month, not paid yet",
      paisa: bs.receivablePaisa,
    },
    {
      key: "meal-not-billed",
      label: "Meals eaten, not billed yet",
      note: "goes on the next token as Pre meal",
      paisa: bs.mealNotBilledPaisa,
    },
  ]);
  const liabilities: StatementRow[] = [
    { key: "advance", label: "Students' advance", note: "given back when they leave", paisa: bs.advancePaisa },
    {
      key: "credit",
      label: "Students' money paid ahead",
      note: "extra paid, or money to give back",
      paisa: bs.studentCreditPaisa,
    },
    ...nonZero([
      {
        key: "meal-ahead",
        label: "Meal money for days not eaten yet",
        note: "received in advance",
        paisa: bs.mealAheadPaisa,
      },
    ]),
  ];
  const equity: StatementRow[] = [
    ...nonZero([
      {
        key: "opening",
        label: "Opening balance",
        note: "dues and money typed at import, before the software",
        paisa: bs.openingPaisa,
      },
      { key: "owner-in", label: "Owner's capital put in", paisa: bs.ownerInPaisa },
      { key: "owner-out", label: "Less: owner's drawings (took out)", paisa: -bs.ownerOutPaisa },
      {
        key: "waste",
        label: "Less: money lost in transfers (Waste)",
        note: "e.g. bKash cash-out charges",
        paisa: -bs.wastePaisa,
      },
      {
        key: "stakeholders",
        label: "Less: stakeholders' drawings",
        note: "taken out minus put back",
        paisa: -bs.stakeholdersPaisa,
      },
    ]),
    { key: "retained", label: "Retained earnings", note: "profit from the start", paisa: bs.profitAllPaisa },
  ];
  const sum = (rows: StatementRow[]) => rows.reduce((t, r) => t + r.paisa, 0);
  const totalEquity = sum(equity);
  const totalLiabilitiesAndEquity = bs.liabilitiesPaisa + totalEquity;
  const balanced = bs.assetsPaisa === totalLiabilitiesAndEquity;

  return (
    <div className="flex flex-col gap-4">
      <StatementPaper orgName={actor.orgName} title="Balance Sheet" when={`As at ${formatDate(s.asOf)}`}>
        <Section>Assets</Section>
        <SubSection>Cash and bank</SubSection>
        <Lines rows={cash} empty="No money kept yet" deep />
        <Total label="Total cash and bank" paisa={bs.cashPaisa} sub />
        <SubSection>Receivables</SubSection>
        <Lines rows={receivables} empty="Nothing to receive" deep />
        <Total label="Total receivables" paisa={sum(receivables)} sub line="single" />
        <div className="h-1" />
        <Total label="TOTAL ASSETS" paisa={bs.assetsPaisa} line="double" />

        <Section>Liabilities and owner&apos;s equity</Section>
        <SubSection>Liabilities (students&apos; money)</SubSection>
        <Lines rows={liabilities} empty="No liabilities" deep />
        <Total label="Total liabilities" paisa={bs.liabilitiesPaisa} sub />
        <SubSection>Owner&apos;s equity</SubSection>
        <Lines rows={equity} empty="Nothing yet" deep />
        <Total label="Total owner's equity" paisa={totalEquity} sub line="single" />
        <div className="h-1" />
        <Total label="TOTAL LIABILITIES AND OWNER'S EQUITY" paisa={totalLiabilitiesAndEquity} line="double" />
      </StatementPaper>

      <div className="mx-auto flex w-full max-w-[860px] flex-col gap-3">
        <Note variant={balanced ? "ok" : "bad"}>
          {balanced
            ? `✓ Balanced: total assets (${formatTaka(bs.assetsPaisa)}) = total liabilities and owner's equity.`
            : `Not balanced: the two totals differ by ${formatTaka(Math.abs(bs.assetsPaisa - totalLiabilitiesAndEquity))}. Tell the developer.`}
        </Note>
        <p className="text-muted-foreground text-[12px] leading-relaxed">
          The advance, money paid ahead and meal money for days not eaten yet belong to the students, so they are
          liabilities, not income. Retained earnings is the profit of the three accounts from the start (Income
          statement → All accounts → Since the start). Amounts in brackets are negative. A payment fills the accounts in
          this order: {fundOrderLabel(order)} (Settings).
        </p>
      </div>
    </div>
  );
}
