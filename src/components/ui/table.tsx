"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import * as React from "react";
import { cn } from "@/lib/utils";

/** Rows per page a viewer can pick; the first is the default. */
export const PAGE_SIZES = [10, 20, 50, 100] as const;

function Table({ className, ...props }: React.ComponentProps<"table">) {
  return (
    <div data-slot="table-container" className="relative w-full scroll-mt-24 overflow-x-auto">
      <table
        data-slot="table"
        className={cn("w-full caption-bottom border-separate border-spacing-0 text-[13.5px]", className)}
        {...props}
      />
    </div>
  );
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:bg-surface-3 [&_tr:hover]:bg-surface-3 [&_tr]:border-0", className)}
      {...props}
    />
  );
}

type RowProps = React.ComponentProps<"tr"> & {
  /** Keep this row on every page (e.g. "Balance at the start" on top, "Total" at the bottom). */
  pin?: "top" | "bottom";
};

const pinOf = (node: React.ReactNode) =>
  React.isValidElement(node) ? (node.props as { pin?: RowProps["pin"] }).pin : undefined;

/** Hide a row that is not on the current page. It stays in the page, so form fields in it still count. */
function hide(node: React.ReactNode): React.ReactNode {
  if (!React.isValidElement(node)) return node;
  if (node.type === React.Fragment) {
    const kids = (node.props as { children?: React.ReactNode }).children;
    return React.cloneElement(node, undefined, React.Children.map(kids, hide));
  }
  return React.cloneElement(node as React.ReactElement<{ hidden?: boolean }>, { hidden: true });
}

/**
 * Table body with pagination: 10 rows per page by default (20, 50 or 100 can be picked). Rows with `pin` show
 * on every page. Tables with 10 rows or fewer show no page controls. `pageSize={0}` turns pagination off.
 */
function TableBody({
  className,
  children,
  pageSize = PAGE_SIZES[0],
  focusIndex = 0,
  ...props
}: React.ComponentProps<"tbody"> & {
  pageSize?: number;
  /** Open on the page that holds this row (counting rows that are not pinned), e.g. today in a calendar. */
  focusIndex?: number;
}) {
  const [size, setSize] = React.useState<number>(pageSize || PAGE_SIZES[0]);
  const [page, setPage] = React.useState(() => Math.floor(Math.max(0, focusIndex) / (pageSize || PAGE_SIZES[0])));
  const ref = React.useRef<HTMLTableSectionElement>(null);

  const items = React.Children.toArray(children);
  const count = items.filter((n) => !pinOf(n)).length;
  const paged = pageSize > 0 && count > PAGE_SIZES[0];
  const pages = paged ? Math.max(1, Math.ceil(count / size)) : 1;
  const current = Math.min(page, pages - 1);
  const from = current * size;
  const to = Math.min(count, from + size);

  let i = -1;
  const rows = paged
    ? items.map((n) => {
        if (pinOf(n)) return n;
        i++;
        return i >= from && i < to ? n : hide(n);
      })
    : items;

  const go = (p: number) => {
    setPage(p);
    // Bring the top of the table back into view when the page gets shorter.
    ref.current?.closest("[data-slot=table-container]")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  };

  return (
    <tbody
      ref={ref}
      data-slot="table-body"
      className={cn(
        "[&_tr:nth-child(even)]:bg-surface-2/60 [&_tr:last-child]:border-0 [&_tr:last-child_td]:border-b-0",
        className,
      )}
      {...props}
    >
      {rows}
      {paged && (
        <tr data-slot="table-pager" className="!bg-transparent">
          <td colSpan={1000} className="px-1 pt-3 pb-1">
            <Pager
              page={current}
              pages={pages}
              from={from + 1}
              to={to}
              count={count}
              size={size}
              onPage={go}
              onSize={(s) => {
                setSize(s);
                go(0);
              }}
            />
          </td>
        </tr>
      )}
    </tbody>
  );
}

/** Page numbers to show: always the first and last, the current one and its neighbours, "…" between gaps. */
function pageList(page: number, pages: number): (number | "gap")[] {
  const want = new Set([0, pages - 1, page - 1, page, page + 1].filter((p) => p >= 0 && p < pages));
  const sorted = [...want].sort((a, b) => a - b);
  const out: (number | "gap")[] = [];
  for (const [k, p] of sorted.entries()) {
    if (k > 0 && p - sorted[k - 1] > 1) out.push("gap");
    out.push(p);
  }
  return out;
}

function Pager({
  page,
  pages,
  from,
  to,
  count,
  size,
  onPage,
  onSize,
}: {
  page: number;
  pages: number;
  from: number;
  to: number;
  count: number;
  size: number;
  onPage: (p: number) => void;
  onSize: (s: number) => void;
}) {
  const btn =
    "grid h-8 min-w-8 cursor-pointer place-items-center rounded-[9px] border px-2 text-[12.5px] font-semibold tabular-nums transition-all disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <p className="text-muted-foreground text-[12.5px] tabular-nums">
        Showing <b className="text-ink font-semibold">{from}</b>–<b className="text-ink font-semibold">{to}</b> of{" "}
        <b className="text-ink font-semibold">{count}</b>
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-muted-foreground flex items-center gap-2 text-[12.5px]">
          Rows per page
          <select
            value={size}
            onChange={(e) => onSize(Number(e.target.value))}
            className="border-line bg-surface text-ink focus-visible:border-gold focus-visible:ring-gold/20 h-8 cursor-pointer rounded-[9px] border px-2 text-[12.5px] font-semibold outline-none focus-visible:ring-4"
          >
            {PAGE_SIZES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <nav aria-label="Pages" className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onPage(page - 1)}
            disabled={page === 0}
            aria-label="Previous page"
            className={cn(btn, "border-line bg-surface text-ink-2 hover:border-gold/50 hover:bg-gold-50")}
          >
            <ChevronLeft className="size-4" />
          </button>
          {pageList(page, pages).map((p, k) =>
            p === "gap" ? (
              <span key={`gap-${k}`} className="text-faint px-1 text-[12.5px]">
                …
              </span>
            ) : (
              <button
                key={p}
                type="button"
                onClick={() => onPage(p)}
                aria-current={p === page ? "page" : undefined}
                className={cn(
                  btn,
                  p === page
                    ? "border-night from-brand to-night bg-gradient-to-b text-[#fbf6ee] shadow-[0_6px_14px_-8px_rgba(16,20,24,0.9)]"
                    : "border-line bg-surface text-ink-2 hover:border-gold/50 hover:bg-gold-50",
                )}
              >
                {p + 1}
              </button>
            ),
          )}
          <button
            type="button"
            onClick={() => onPage(page + 1)}
            disabled={page >= pages - 1}
            aria-label="Next page"
            className={cn(btn, "border-line bg-surface text-ink-2 hover:border-gold/50 hover:bg-gold-50")}
          >
            <ChevronRight className="size-4" />
          </button>
        </nav>
      </div>
    </div>
  );
}

function TableRow({ className, pin, ...props }: RowProps) {
  return (
    <tr
      data-slot="table-row"
      data-pin={pin}
      className={cn("border-line-2 hover:!bg-gold-50 border-b transition-colors duration-150", className)}
      {...props}
    />
  );
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "text-gold-600 h-11 px-3 py-2 text-left align-middle text-[11px] font-bold tracking-[0.08em] whitespace-nowrap uppercase first:rounded-l-[12px] last:rounded-r-[12px]",
        className,
      )}
      {...props}
    />
  );
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn("border-line-2 border-b px-3 py-[11px] align-middle whitespace-nowrap", className)}
      {...props}
    />
  );
}

export { Table, TableHeader, TableBody, TableRow, TableHead, TableCell };
