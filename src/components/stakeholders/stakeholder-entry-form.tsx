"use client";

import { ArrowDownToLine, ArrowUpFromLine } from "lucide-react";
import { useActionState, useEffect, useRef, useState } from "react";
import type { EntryState } from "@/app/_actions/finance";
import { createStakeholderEntryAction } from "@/app/_actions/stakeholders";
import { Field } from "@/components/forms/field";
import { Button } from "@/components/ui/button";
import { FieldError, FormMessage } from "@/components/ui/form-message";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { addMonths, currentPeriod, dhakaDate, periodStart } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { METHOD_LABEL } from "@/lib/validation/payments";
import { initials, stakeholderColor } from "./palette";

type Kind = "stakeholder_withdraw" | "stakeholder_deposit";
const KINDS: { key: Kind; label: string; hint: string; icon: typeof ArrowDownToLine }[] = [
  {
    key: "stakeholder_withdraw",
    label: "Took money",
    hint: "Money left a cash box / bKash / bank and went to the stakeholder. Counted against their share.",
    icon: ArrowDownToLine,
  },
  {
    key: "stakeholder_deposit",
    label: "Put money in",
    hint: "The stakeholder gave money back into a cash box / bKash / bank. Adds to what is left for them.",
    icon: ArrowUpFromLine,
  },
];

const labelClass = "text-[12.5px] font-semibold text-ink-2";

export function StakeholderEntryForm({
  stakeholders,
  accounts,
  selected,
}: {
  stakeholders: { id: string; name: string; index: number; leftText: string }[];
  accounts: { id: string; name: string; method: keyof typeof METHOD_LABEL }[];
  selected?: string;
}) {
  const [state, formAction, pending] = useActionState<EntryState, FormData>(createStakeholderEntryAction, {});
  const [firstRequestId] = useState(() => crypto.randomUUID());
  const requestIdRef = useRef<HTMLInputElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const [kind, setKind] = useState<Kind>("stakeholder_withdraw");
  const [who, setWho] = useState(selected ?? stakeholders[0]?.id ?? "");
  const e = state.fieldErrors;

  useEffect(() => {
    if (!state.saved) return;
    formRef.current?.reset();
    if (requestIdRef.current) requestIdRef.current.value = crypto.randomUUID();
  }, [state.saved]);

  const person = stakeholders.find((s) => s.id === who);
  const k = KINDS.find((x) => x.key === kind)!;

  return (
    <form ref={formRef} action={formAction} className="flex flex-col gap-4">
      <input ref={requestIdRef} type="hidden" name="requestId" defaultValue={firstRequestId} />
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="stakeholderId" value={who} />

      <div role="radiogroup" aria-label="Took or put in" className="grid grid-cols-2 gap-2">
        {KINDS.map((x) => {
          const Icon = x.icon;
          const on = x.key === kind;
          return (
            <button
              key={x.key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setKind(x.key)}
              className={cn(
                "flex cursor-pointer items-center justify-center gap-2 rounded-[12px] border px-3 py-2.5 text-[13.5px] font-semibold transition-all",
                on
                  ? "from-brand to-night border-night bg-gradient-to-b text-[#fbf6ee] shadow-[0_8px_18px_-10px_rgba(16,20,24,0.9)]"
                  : "border-line bg-surface text-ink-2 hover:border-gold/50 hover:bg-gold-50",
              )}
            >
              <Icon className={cn("size-4", on ? "text-[#dcc9a6]" : "text-gold-600")} />
              {x.label}
            </button>
          );
        })}
      </div>
      <p className="text-muted-foreground -mt-2 text-[12px]">{k.hint}</p>

      <div className="flex flex-col gap-2">
        <span className={labelClass}>Stakeholder</span>
        <div role="radiogroup" aria-label="Stakeholder" className="flex flex-wrap gap-2">
          {stakeholders.map((s) => {
            const on = s.id === who;
            return (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setWho(s.id)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-full border py-1 pr-3.5 pl-1 text-[13px] font-semibold transition-all",
                  on
                    ? "border-gold bg-gold-50 text-head ring-gold/25 ring-4"
                    : "border-line bg-surface text-ink-2 hover:bg-surface-2",
                )}
              >
                <span
                  className="grid size-7 place-items-center rounded-full text-[11px] font-bold text-white"
                  style={{ background: stakeholderColor(s.index) }}
                >
                  {initials(s.name)}
                </span>
                {s.name}
              </button>
            );
          })}
        </div>
        {person && (
          <p className="text-muted-foreground text-[12px]">
            Left for {person.name} now: {person.leftText}
          </p>
        )}
        <FieldError errors={e?.stakeholderId} />
      </div>

      <div className="grid gap-3.5 sm:grid-cols-2">
        <Field
          name="amount"
          label="Amount (৳)"
          inputMode="decimal"
          placeholder="0"
          className="font-bold tabular-nums"
          required
          errors={e}
        />
        <div className="flex flex-col gap-2">
          <Label htmlFor="s-accountId" className={labelClass}>
            {kind === "stakeholder_withdraw" ? "Taken from" : "Put into"}
          </Label>
          <Select id="s-accountId" name="accountId" defaultValue={accounts.find((a) => a.method === "cash")?.id}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {METHOD_LABEL[a.method]} · {a.name}
              </option>
            ))}
          </Select>
          <FieldError errors={e?.accountId} />
        </div>
        <Field
          name="entryDate"
          label="Date"
          type="date"
          defaultValue={dhakaDate()}
          min={periodStart(addMonths(currentPeriod(), -1))}
          max={dhakaDate()}
          errors={e}
        />
        <Field name="note" label="Note" placeholder="Optional" errors={e} />
      </div>

      <FormMessage error={state.error} message={state.message} />
      <Button type="submit" disabled={pending || !who || accounts.length === 0} className="w-fit">
        {pending ? "Saving…" : kind === "stakeholder_withdraw" ? "Save money taken" : "Save money put in"}
      </Button>
    </form>
  );
}
