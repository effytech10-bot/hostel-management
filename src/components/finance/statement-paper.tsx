import { LogoMark } from "@/components/brand/logo";
import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";

/**
 * Building blocks of a printed-style accounting statement (income statement, balance sheet):
 * a dark header with the hostel name, title and date, then rows of label | line amount | total.
 * Amounts in Taka with two decimals; a negative amount in brackets.
 */

export const amt = (paisa: number) => {
  const t = formatTaka(Math.abs(paisa), { symbol: false, alwaysDecimals: true });
  return paisa < 0 ? `(${t})` : t;
};

export type StatementRow = { key: string; label: string; note?: string; paisa: number };

const GRID =
  "grid grid-cols-[minmax(0,1fr)_5.6rem_6.2rem] sm:grid-cols-[minmax(0,1fr)_9.5rem_9.5rem] items-baseline gap-x-2 sm:gap-x-3";

export function StatementPaper({
  orgName,
  title,
  when,
  children,
}: {
  orgName: string;
  title: string;
  when: string;
  children: React.ReactNode;
}) {
  return (
    <article className="bg-surface shadow-lift mx-auto w-full max-w-[860px] overflow-hidden rounded-[14px] border-[3px] border-[#2c3e50]">
      <header className="hero relative overflow-hidden px-5 py-6 text-center text-white sm:py-7">
        <span
          aria-hidden
          className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full bg-[radial-gradient(circle,rgba(236,29,35,0.22),transparent_65%)]"
        />
        <p className="text-[19px] font-extrabold tracking-[0.03em] uppercase sm:text-[24px]">{orgName}</p>
        <p className="mt-1 text-[16px] font-bold sm:text-[19px]">{title}</p>
        <p className="mt-0.5 text-[14px] font-semibold sm:text-[16px]">{when}</p>
        <p className="mt-1 text-[12.5px] text-white/85 italic">(Amounts in Taka)</p>
        <span
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-[#ec1d23] via-[#b08d57] to-[#ec1d23]"
        />
        <LogoMark className="absolute top-1/2 left-5 hidden size-12 -translate-y-1/2 sm:inline-flex" />
      </header>
      <div className="px-3 pt-1 pb-7 sm:px-8">{children}</div>
    </article>
  );
}

/** INCOME, EXPENSES, ASSETS … */
export function Section({ children }: { children: React.ReactNode }) {
  return <div className="text-ink pt-6 pb-1 text-[15px] font-extrabold tracking-[0.04em] uppercase">{children}</div>;
}

/** Current assets, Liabilities, Owner's equity … */
export function SubSection({ children }: { children: React.ReactNode }) {
  return <div className="text-ink pt-2 pb-0.5 pl-3 text-[14px] font-bold sm:pl-5">{children}</div>;
}

/** One line; `last` draws the line under the column before its total. `deep` = inside a sub-section. */
export function Item({ row, last, deep }: { row: StatementRow; last: boolean; deep?: boolean }) {
  return (
    <div className={cn(GRID, "py-[5px]")}>
      <div className={cn("text-ink-2 min-w-0 text-[13px] sm:text-[14px]", deep ? "pl-6 sm:pl-11" : "pl-3 sm:pl-8")}>
        {row.label}
        {row.note && <span className="text-muted-foreground ml-2 hidden text-[11.5px] md:inline">({row.note})</span>}
      </div>
      <div
        className={cn(
          "text-ink text-right text-[13px] tabular-nums sm:text-[14px]",
          last && "border-ink border-b pb-1",
        )}
      >
        {amt(row.paisa)}
      </div>
      <div />
    </div>
  );
}

export function Empty({ text, deep }: { text: string; deep?: boolean }) {
  return (
    <div className={cn(GRID, "py-[5px]")}>
      <div className={cn("text-muted-foreground text-[13px] italic", deep ? "pl-6 sm:pl-11" : "pl-3 sm:pl-8")}>
        {text}
      </div>
      <div className="border-ink text-muted-foreground border-b pb-1 text-right text-[14px] tabular-nums">{amt(0)}</div>
      <div />
    </div>
  );
}

/** A total in the right column. `sub` = a lighter subtotal inside a section. */
export function Total({
  label,
  paisa,
  line,
  sub,
}: {
  label: string;
  paisa: number;
  line?: "single" | "double";
  sub?: boolean;
}) {
  return (
    <div className={cn(GRID, "py-[6px]")}>
      <div
        className={cn(
          "text-ink font-bold",
          sub ? "pl-3 text-[13px] sm:pl-5 sm:text-[14px]" : "text-[13.5px] sm:text-[14.5px]",
        )}
      >
        {label}
      </div>
      <div />
      <div
        className={cn(
          "text-ink text-right text-[13.5px] font-bold tabular-nums sm:text-[14.5px]",
          line === "single" && "border-ink border-b pb-1",
          line === "double" && "border-ink border-b-[3px] border-double pb-1",
        )}
      >
        {amt(paisa)}
      </div>
    </div>
  );
}

/** Lines of a block, or a dash line when there are none. */
export function Lines({ rows, empty, deep }: { rows: StatementRow[]; empty: string; deep?: boolean }) {
  if (rows.length === 0) return <Empty text={empty} deep={deep} />;
  return (
    <>
      {rows.map((r, i) => (
        <Item key={r.key} row={r} last={i === rows.length - 1} deep={deep} />
      ))}
    </>
  );
}
