import { describe, expect, it } from "vitest";
import { parseTaka as tk } from "@/lib/money";
import { isStakeholderKind, isTransferKind, splitTransfer, walletSign } from "./transfer";

describe("transfer between cash box / bKash / bank", () => {
  it("everything arrived: no charge", () => {
    expect(splitTransfer(tk("10000"), tk("10000"))).toEqual({ movedPaisa: tk("10000"), chargePaisa: 0 });
  });

  it("less arrived: the difference goes to Waste, and the first cash box loses exactly what was sent", () => {
    const s = splitTransfer(tk("10000"), tk("9815"));
    expect(s).toEqual({ movedPaisa: tk("9815"), chargePaisa: tk("185") });
    const fromChange = walletSign("transfer_out") * s.movedPaisa + walletSign("transfer_waste") * s.chargePaisa;
    const toChange = walletSign("transfer_in") * s.movedPaisa;
    expect(fromChange).toBe(-tk("10000"));
    expect(toChange).toBe(tk("9815"));
  });

  it("refuses more arriving than was sent, and zero", () => {
    expect(() => splitTransfer(tk("100"), tk("101"))).toThrow();
    expect(() => splitTransfer(0, 0)).toThrow();
  });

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
