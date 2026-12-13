/**
 * Money moved from one cash box / bKash / bank to another. Pure functions, integer paisa.
 *
 * The admin types what left the first account ("from") and what reached the second ("to"). When less
 * arrived (a bKash cash-out fee), the difference is a charge: a normal expense of one of the three accounts.
 *   from account: − moved − charge  (= − from)
 *   to account:   + moved           (= + to)
 */
import type { Paisa } from "@/lib/money";
import type { FinanceEntryKind } from "@/server/db/schema";

/** The expense category every transfer charge is filed under. */
export const TRANSFER_CHARGE_CATEGORY = "Waste";
export const DEFAULT_CHARGE_TITLE = "Transfer charge";

export function splitTransfer(fromPaisa: Paisa, toPaisa: Paisa): { movedPaisa: Paisa; chargePaisa: Paisa } {
  if (fromPaisa <= 0 || toPaisa <= 0) throw new Error("Both amounts must be more than 0.");
  if (toPaisa > fromPaisa) throw new Error("More cannot arrive than was sent.");
  return { movedPaisa: toPaisa, chargePaisa: fromPaisa - toPaisa };
}

/** + when the entry puts money into the cash box / bKash / bank it names, − when it takes money out. */
export function walletSign(kind: FinanceEntryKind): 1 | -1 {
  return kind === "owner_deposit" || kind === "transfer_in" ? 1 : -1;
}

export const isTransferKind = (kind: FinanceEntryKind) => kind === "transfer_out" || kind === "transfer_in";
