"use client";

import { useState } from "react";
import { Combobox } from "@/components/ui/combobox";
import { BD_DISTRICTS } from "@/lib/bd-districts";
import { upazilasOf } from "@/lib/bd-upazilas";
import { cn } from "@/lib/utils";

const LABEL = "text-ink-2 text-[12.5px] leading-tight font-semibold select-none";

/**
 * Home district (all 64) and, after it, the upazilas of that district. Both can be typed in to find a name
 * quickly. Used in the admission / edit forms ("form") and in the student list filters ("filter"). Renders two
 * blocks, so it fits in a grid.
 */
export function DistrictUpazilaPicker({
  district: initialDistrict,
  upazila: initialUpazila,
  variant = "form",
  errors,
  className,
  labelClassName,
  size,
}: {
  district?: string | null;
  upazila?: string | null;
  variant?: "form" | "filter";
  errors?: Record<string, string[] | undefined>;
  /** Classes for each of the two blocks (label + box). */
  className?: string;
  labelClassName?: string;
  size?: "sm" | "md";
}) {
  const [district, setDistrict] = useState(initialDistrict ?? "");
  const [upazila, setUpazila] = useState(initialUpazila ?? "");
  const list = upazilasOf(district);
  // A saved value that is not in the list (older data) stays selectable.
  const options = upazila && !list.includes(upazila) ? [upazila, ...list] : list;
  const filter = variant === "filter";
  const id = filter ? "f" : "p";
  const districtError = errors?.homeDistrict?.[0];
  const upazilaError = errors?.upazila?.[0];

  return (
    <>
      <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
        <label htmlFor={`${id}-homeDistrict`} className={cn(LABEL, labelClassName)}>
          Home district
        </label>
        <Combobox
          id={`${id}-homeDistrict`}
          name="homeDistrict"
          options={BD_DISTRICTS}
          value={district}
          onChange={(v) => {
            if (v !== district) setUpazila("");
            setDistrict(v);
          }}
          emptyLabel={filter ? "All districts" : "— Choose district —"}
          invalid={!!districtError}
          size={size}
        />
        {districtError && <p className="text-bad text-xs">{districtError}</p>}
      </div>
      <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
        <label htmlFor={`${id}-upazila`} className={cn(LABEL, labelClassName)}>
          Upazila
        </label>
        <Combobox
          id={`${id}-upazila`}
          name="upazila"
          options={options}
          value={upazila}
          onChange={setUpazila}
          disabled={!district}
          emptyLabel={!district ? "Choose a district first" : filter ? "All upazilas" : "— Choose upazila —"}
          invalid={!!upazilaError}
          size={size}
        />
        {upazilaError && <p className="text-bad text-xs">{upazilaError}</p>}
      </div>
    </>
  );
}
