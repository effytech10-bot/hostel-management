"use client";

import { Check, ChevronDown, X } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** The matching part of an option in bold. */
function Highlight({ text, query }: { text: string; query: string }) {
  const q = norm(query);
  const i = q ? text.toLowerCase().indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <b className="text-ink font-bold">{text.slice(i, i + q.length)}</b>
      {text.slice(i + q.length)}
    </>
  );
}

/**
 * A dropdown you can also type in: typing narrows the list (names that start with the text first), arrow keys
 * move, Enter picks, Esc closes. Only a value from the list can be picked; the chosen value is sent in a hidden
 * input called `name`. Empty = `emptyLabel` (e.g. "All schools").
 */
export function Combobox({
  id,
  name,
  options,
  value: controlled,
  defaultValue,
  onChange,
  emptyLabel,
  disabled,
  invalid,
  size = "md",
  className,
}: {
  id?: string;
  name: string;
  options: readonly string[];
  value?: string;
  defaultValue?: string;
  onChange?: (value: string) => void;
  /** Shown when nothing is chosen, and offered at the top of the list to clear the choice. */
  emptyLabel: string;
  disabled?: boolean;
  invalid?: boolean;
  /** "sm" = 36px high, like the filter bars. */
  size?: "sm" | "md";
  className?: string;
}) {
  const [own, setOwn] = React.useState(defaultValue ?? "");
  const value = controlled ?? own;
  const [query, setQuery] = React.useState<string | null>(null);
  const [open, setOpen] = React.useState(false);
  const [active, setActive] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  const autoId = React.useId();
  const listId = `${id ?? autoId}-list`;

  const q = norm(query ?? "");
  const matches = React.useMemo(() => {
    if (!q) return [...options];
    const starts = options.filter((o) => norm(o).startsWith(q));
    const contains = options.filter((o) => !norm(o).startsWith(q) && norm(o).includes(q));
    return [...starts, ...contains];
  }, [options, q]);
  // The "All …" choice comes first while not typing.
  const items: { value: string; label: string }[] = [
    ...(q ? [] : [{ value: "", label: emptyLabel }]),
    ...matches.map((o) => ({ value: o, label: o })),
  ];

  function pick(v: string) {
    if (controlled === undefined) setOwn(v);
    onChange?.(v);
    setQuery(null);
    setOpen(false);
  }

  function openList() {
    if (disabled) return;
    setOpen(true);
    const i = items.findIndex((it) => it.value === value);
    setActive(i < 0 ? 0 : i);
  }

  // The list is drawn on top of the page (in <body>), so cards and tables below can never cover it. It follows
  // the box when the page scrolls, and opens upwards when there is no room below.
  const [pos, setPos] = React.useState<React.CSSProperties | null>(null);
  React.useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const r = inputRef.current?.getBoundingClientRect();
      if (!r) return;
      const below = window.innerHeight - r.bottom;
      const up = below < 280 && r.top > below;
      setPos({
        position: "fixed",
        left: r.left,
        width: Math.max(r.width, 200),
        maxHeight: Math.min(256, (up ? r.top : below) - 16),
        ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
      });
    };
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  React.useEffect(() => {
    if (!open) return;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active, open]);

  return (
    <div className={cn("relative min-w-0", className)}>
      <input type="hidden" name={name} value={value} />
      <input
        ref={inputRef}
        id={id}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && items[active] ? `${listId}-${active}` : undefined}
        aria-invalid={invalid ? true : undefined}
        autoComplete="off"
        disabled={disabled}
        // While the box is open it is empty for typing; the current choice shows as the hint.
        value={query ?? value}
        placeholder={open && value ? value : emptyLabel}
        onFocus={() => {
          setQuery("");
          openList();
        }}
        onClick={() => {
          if (!open) {
            setQuery("");
            openList();
          }
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onBlur={() => {
          // Typed text that was not picked from the list is dropped.
          setQuery(null);
          setOpen(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!open) openList();
            else setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            if (open && items[active]) {
              e.preventDefault();
              pick(items[active].value);
            }
          } else if (e.key === "Escape") {
            setQuery(null);
            setOpen(false);
          }
        }}
        className={cn(
          "border-line bg-surface text-ink placeholder:text-ink-2 flex h-10 w-full min-w-0 rounded-[12px] border py-2 pr-14 pl-3.5 text-[14px] shadow-[inset_0_1px_2px_rgba(16,20,24,0.04)] transition-[color,box-shadow,border-color] duration-200 outline-none",
          "hover:border-gold/50 focus-visible:border-gold focus-visible:ring-gold/20 focus-visible:bg-[#fffdf9] focus-visible:ring-4",
          "aria-invalid:border-bad disabled:cursor-not-allowed disabled:opacity-50",
          size === "sm" && "h-9 text-[13.5px]",
        )}
      />
      <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center gap-0.5">
        {value && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Clear (${emptyLabel})`}
            onMouseDown={(e) => {
              e.preventDefault();
              pick("");
              inputRef.current?.focus();
            }}
            className="text-muted hover:text-ink hover:bg-surface-2 pointer-events-auto grid size-6 cursor-pointer place-items-center rounded-full"
          >
            <X className="size-3.5" />
          </button>
        )}
        <ChevronDown className={cn("text-gold-600 size-4 transition-transform", open && "rotate-180")} />
      </span>

      {open &&
        pos &&
        createPortal(
          <ul
            ref={listRef}
            id={listId}
            role="listbox"
            style={pos}
            className="bg-surface border-line animate-pop z-[90] overflow-y-auto overscroll-contain rounded-[14px] border p-1 shadow-[0_18px_40px_-18px_rgba(16,20,24,0.45)]"
          >
            {items.length === 0 ? (
              <li className="text-muted px-3 py-2.5 text-[13px]">No match for “{query}”</li>
            ) : (
              items.map((it, i) => {
                const selected = it.value === value;
                return (
                  <li
                    key={it.value || "__all"}
                    id={`${listId}-${i}`}
                    data-index={i}
                    role="option"
                    aria-selected={selected}
                    // mousedown, not click: picking must happen before the input loses focus.
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(it.value);
                    }}
                    onMouseMove={() => setActive(i)}
                    className={cn(
                      "text-ink-2 flex cursor-pointer items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[13.5px]",
                      i === active && "bg-surface-2 text-ink",
                      !it.value && "text-muted italic",
                    )}
                  >
                    <span className="min-w-0 truncate">
                      {it.value ? <Highlight text={it.label} query={query ?? ""} /> : it.label}
                    </span>
                    {selected && <Check className="text-gold-600 size-4 shrink-0" />}
                  </li>
                );
              })
            )}
            {q && matches.length > 0 && (
              <li aria-hidden className="text-faint px-3 pt-1.5 pb-1 text-[11.5px]">
                {matches.length} of {options.length}
              </li>
            )}
          </ul>,
          document.body,
        )}
    </div>
  );
}
