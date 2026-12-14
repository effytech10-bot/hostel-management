import { METHOD_LABEL } from "@/lib/validation/payments";
import type { CashStatement } from "@/server/services/finance";
import { FUND_LABEL } from "./finance";
import { formatPercent } from "./stakeholders";

export type ActualRow = { key: string; label: string; note?: string; paisa: number };
export type StakeholderShare = { id: string; name: string; shareBp: number; paisa: number };

const sum = (rows: ActualRow[]) => rows.reduce((t, r) => t + r.paisa, 0);

/**
 * The actual (cash) income statement of all accounts together: money in, money out, net income, how the
 * stakeholders share it, and where the money is now. Credit moved between two accounts is not money in or
 * out of the hostel, so it is left out.
 */
export function actualStatement(cash: CashStatement, shares: StakeholderShare[] | null) {
  const inside = (l: { key: string }) => l.key.startsWith("from-") || l.key.startsWith("to-");
  const merge = (lists: ActualRow[][]) => {
    const out: ActualRow[] = [];
    for (const l of lists.flat()) {
      if (inside(l)) continue;
      const same = out.find((x) => x.label === l.label);
      if (same) same.paisa += l.paisa;
      else out.push({ ...l, key: `${l.key}-${out.length}` });
    }
    return out.filter((l) => l.paisa !== 0);
  };
  const moneyIn = merge(cash.accounts.map((a) => a.moneyIn));
  const moneyOut = merge(cash.accounts.map((a) => a.moneyOut));
  const totalIn = sum(moneyIn);
  const totalOut = sum(moneyOut);

  const byAccount: ActualRow[] = cash.accounts.map((a) => ({
    key: `acc-${a.fund}`,
    label: FUND_LABEL[a.fund],
    paisa: a.closingPaisa,
  }));
  const keptIn: ActualRow[] = [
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
  const shareRows: ActualRow[] = (shares ?? []).map((s) => ({
    key: `sh-${s.id}`,
    label: s.name,
    note: formatPercent(s.shareBp),
    paisa: s.paisa,
  }));

  return {
    moneyIn,
    moneyOut,
    totalIn,
    totalOut,
    net: totalIn - totalOut,
    shareRows,
    totalShared: sum(shareRows),
    byAccount,
    totalByAccount: sum(byAccount),
    keptIn,
    totalKeptIn: sum(keptIn),
  };
}
export type ActualStatement = ReturnType<typeof actualStatement>;
