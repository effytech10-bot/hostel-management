/**
 * Money moved from one cash box / bKash / bank to another. Pure functions, integer paisa.
 *
 * The admin types what left the first cash box ("from") and what reached the second ("to"). When less
 * arrived (a bKash cash-out fee), the difference went to "Waste": it is gone, but the three accounts
 * (Rent, Meal, Service) do not pay it; Waste only answers "where is the money".
 *   from cash box: − moved − waste  (= − from)
 *   to cash box:   + moved          (= + to)
 *   Waste:         + waste
 */
import type { Paisa } from "@/lib/money";
import type { FinanceEntryKind } from "@/server/db/schema";

export const DEFAULT_WASTE_TITLE = "Transfer charge";

export function splitTransfer(fromPaisa: Paisa, toPaisa: Paisa): { movedPaisa: Paisa; chargePaisa: Paisa } {
  if (fromPaisa <= 0 || toPaisa <= 0) throw new Error("Both amounts must be more than 0.");
  if (toPaisa > fromPaisa) throw new Error("More cannot arrive than was sent.");
  return { movedPaisa: toPaisa, chargePaisa: fromPaisa - toPaisa };
}

/** + when the entry puts money into the cash box / bKash / bank it names, − when it takes money out. */
export function walletSign(kind: FinanceEntryKind): 1 | -1 {
  return kind === "owner_deposit" || kind === "transfer_in" || kind === "stakeholder_deposit" ? 1 : -1;
}

export const isTransferKind = (kind: FinanceEntryKind) =>
  kind === "transfer_out" || kind === "transfer_in" || kind === "transfer_waste";

export const isStakeholderKind = (kind: FinanceEntryKind) =>
  kind === "stakeholder_withdraw" || kind === "stakeholder_deposit";
