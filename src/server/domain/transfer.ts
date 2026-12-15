/**
 * Money moved from one cash box / bKash / bank to another. Pure functions.
 *
 * The whole amount always arrives (owner, 15 Dec 2026: "there is no waste"): − on the first cash box, + on the
 * second. Old "transfer_waste" rows were turned into full transfers; the kind stays only in the database enum.
 */
import type { FinanceEntryKind } from "@/server/db/schema";

/** + when the entry puts money into the cash box / bKash / bank it names, − when it takes money out. */
export function walletSign(kind: FinanceEntryKind): 1 | -1 {
  return kind === "owner_deposit" || kind === "transfer_in" || kind === "stakeholder_deposit" ? 1 : -1;
}

export const isTransferKind = (kind: FinanceEntryKind) =>
  kind === "transfer_out" || kind === "transfer_in" || kind === "transfer_waste";

export const isStakeholderKind = (kind: FinanceEntryKind) =>
  kind === "stakeholder_withdraw" || kind === "stakeholder_deposit";
