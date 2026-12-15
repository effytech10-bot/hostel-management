"use client";

import { Eye, EyeOff, Plus } from "lucide-react";
import { useActionState, useEffect, useRef } from "react";
import { addExpenseCategoryAction, setExpenseCategoryActiveAction } from "@/app/_actions/finance";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/dates";
import { formatTaka } from "@/lib/money";
import { cn } from "@/lib/utils";
import type { ActionState } from "@/server/errors";
import type { ExpenseCategoryInfo } from "@/server/services/finance";

/** Settings → Expense categories: every category, how much it was used, add a new one, hide / show. */
export function ExpenseCategoriesForm({ categories }: { categories: ExpenseCategoryInfo[] }) {
  const [notify, toasts] = useToast();
  const formRef = useRef<HTMLFormElement>(null);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await addExpenseCategoryAction(prev, fd);
    if (r.ok) notify({ title: "Category added", message: r.message });
    return r;
  }, {});
  useEffect(() => {
    if (state.ok) formRef.current?.reset();
  }, [state]);
  const active = categories.filter((c) => c.active).length;

  return (
    <div className="flex flex-col gap-4">
      {toasts}
      <form ref={formRef} action={formAction} className="flex flex-wrap items-start gap-2">
        <div className="flex min-w-60 flex-1 flex-col gap-1">
          <Input
            name="name"
            placeholder="New category, e.g. Zakat"
            aria-label="New category"
            maxLength={60}
            aria-invalid={state.fieldErrors?.name ? true : undefined}
          />
          {state.fieldErrors?.name && <p className="text-bad text-xs">{state.fieldErrors.name[0]}</p>}
        </div>
        <Button type="submit" disabled={pending} className="gap-1.5">
          <Plus className="size-4" />
          {pending ? "Adding…" : "Add category"}
        </Button>
        <FormMessage error={state.error} className="w-full py-0.5" />
      </form>

      <p className="text-muted-foreground text-[12.5px]">
        {active} categories are offered in the expense form. Hidden ones are not offered, but their old expenses stay as
        they are.
      </p>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Category</TableHead>
            <TableHead className="text-right">Expenses</TableHead>
            <TableHead className="text-right">Spent so far</TableHead>
            <TableHead>Last used</TableHead>
            <TableHead className="text-right" />
          </TableRow>
        </TableHeader>
        <TableBody pageSize={0}>
          {categories.map((c) => (
            <TableRow key={c.name} className={cn(!c.active && "opacity-60")}>
              <TableCell className="whitespace-normal">
                <span className="text-ink font-semibold">{c.name}</span>{" "}
                {c.sheet && <Badge variant="gold">Cost sheet {c.sheet}</Badge>}{" "}
                {!c.active && <Badge variant="secondary">Hidden</Badge>}
                {c.hint && <span className="text-muted-foreground block text-xs">{c.hint}</span>}
              </TableCell>
              <TableCell className="text-right tabular-nums">{c.count || "—"}</TableCell>
              <TableCell className="text-right font-semibold tabular-nums">
                {c.totalPaisa ? formatTaka(c.totalPaisa) : "—"}
              </TableCell>
              <TableCell className="text-muted-foreground text-[12.5px] whitespace-nowrap">
                {c.lastDate ? formatDate(c.lastDate) : "Not used yet"}
              </TableCell>
              <TableCell className="text-right">
                <ToggleCategory name={c.name} active={c.active} onDone={notify} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ToggleCategory({
  name,
  active,
  onDone,
}: {
  name: string;
  active: boolean;
  onDone: (t: { title: string; message?: string; tone?: "ok" | "bad" }) => void;
}) {
  const [, action, pending] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await setExpenseCategoryActiveAction(prev, fd);
    onDone(
      r.ok
        ? { title: active ? "Category hidden" : "Category shown", message: r.message }
        : { tone: "bad", title: "Not saved", message: r.error ?? "Please try again." },
    );
    return r;
  }, {});
  return (
    <form action={action}>
      <input type="hidden" name="name" value={name} />
      <input type="hidden" name="active" value={active ? "false" : "true"} />
      <Button type="submit" variant="outline" size="sm" disabled={pending} className="gap-1.5">
        {active ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
        {pending ? "…" : active ? "Hide" : "Show"}
      </Button>
    </form>
  );
}
