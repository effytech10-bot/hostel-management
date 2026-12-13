import { AlertCircle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function FormMessage({ error, message, className }: { error?: string; message?: string; className?: string }) {
  if (!error && !message) return null;
  const Icon = error ? AlertCircle : CheckCircle2;
  return (
    <p
      role={error ? "alert" : "status"}
      className={cn(
        "animate-pop flex items-start gap-2 rounded-[12px] border px-3 py-2.5 text-[13px] leading-normal",
        error ? "border-bad-line bg-bad-bg text-bad" : "border-ok-line bg-ok-bg text-ok",
        className,
      )}
    >
      <Icon aria-hidden className="mt-[2px] size-4 shrink-0" />
      <span>{error ?? message}</span>
    </p>
  );
}

export function FieldError({ errors }: { errors?: string[] }) {
  if (!errors?.length) return null;
  return <p className="text-bad animate-fade mt-1 text-[11.5px] font-medium">{errors[0]}</p>;
}
