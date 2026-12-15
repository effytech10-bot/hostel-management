import { describe, expect, it } from "vitest";
import { isStakeholderKind, isTransferKind, walletSign } from "./transfer";

describe("transfer between cash box / bKash / bank", () => {
  it("knows which entries add to a cash box and which are transfers", () => {
    expect(walletSign("owner_deposit")).toBe(1);
    expect(walletSign("owner_withdraw")).toBe(-1);
    expect(isTransferKind("transfer_in")).toBe(true);
    expect(isTransferKind("transfer_waste")).toBe(true);
    expect(isTransferKind("expense")).toBe(false);
    expect(walletSign("stakeholder_withdraw")).toBe(-1);
    expect(walletSign("stakeholder_deposit")).toBe(1);
    expect(isStakeholderKind("stakeholder_deposit")).toBe(true);
    expect(isTransferKind("stakeholder_withdraw")).toBe(false);
  });
});
