"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

/** Opens the browser's print window (print or save as PDF). Hidden on the printout itself. */
export function PrintButton({ label = "Print / PDF" }: { label?: string }) {
  return (
    <Button type="button" onClick={() => window.print()} size="sm" variant="outline" className="gap-1.5 print:hidden">
      <Printer className="size-4" />
      {label}
    </Button>
  );
}
