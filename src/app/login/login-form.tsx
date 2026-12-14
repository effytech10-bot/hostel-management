"use client";

import { useActionState } from "react";
import { KeyRound, LogIn, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FieldError, FormMessage } from "@/components/ui/form-message";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ActionState } from "@/server/errors";
import { loginAction } from "./actions";

export function LoginForm({ next }: { next?: string }) {
  const [state, formAction, pending] = useActionState<ActionState, FormData>(loginAction, {});

  return (
    <form action={formAction} className="flex flex-col gap-4">
      {next && <input type="hidden" name="next" value={next} />}

      <div className="flex flex-col gap-2">
        <Label htmlFor="identifier">Phone number or Student ID</Label>
        <div className="relative">
          <Smartphone
            aria-hidden
            className="text-faint pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <Input
            className="h-11 pl-9"
            id="identifier"
            name="identifier"
            type="text"
            inputMode="numeric"
            autoComplete="username"
            placeholder="01XXXXXXXXX or 10001"
            required
            aria-invalid={!!state.fieldErrors?.identifier}
          />
        </div>
        <FieldError errors={state.fieldErrors?.identifier} />
      </div>

      <div className="flex flex-col gap-2">
        <Label htmlFor="password">Password</Label>
        <div className="relative">
          <KeyRound
            aria-hidden
            className="text-faint pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2"
          />
          <Input
            className="h-11 pl-9"
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            aria-invalid={!!state.fieldErrors?.password}
          />
        </div>
        <FieldError errors={state.fieldErrors?.password} />
      </div>

      <FormMessage error={state.error} />

      <Button type="submit" size="lg" disabled={pending}>
        {pending ? (
          "Logging in…"
        ) : (
          <>
            <LogIn className="size-4" /> Log in
          </>
        )}
      </Button>
      <p className="text-muted-foreground text-center text-xs">
        Forgot your password? Ask the hostel office to reset it.
      </p>
    </form>
  );
}
