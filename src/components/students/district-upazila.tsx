"use client";

import { useState } from "react";
import { Select } from "@/components/ui/select";
import { BD_DISTRICTS } from "@/lib/bd-districts";
import { upazilasOf } from "@/lib/bd-upazilas";
import { cn } from "@/lib/utils";

const LABEL = "text-ink-2 text-[12.5px] leading-tight font-semibold select-none";

/**
 * Home district (all 64) and, after it, the upazilas of that district. Used in the admission / edit forms
 * ("form") and in the student list filters ("filter"). Renders two blocks, so it fits in a grid.
 */
export function DistrictUpazilaPicker({
  district: initialDistrict,
  upazila: initialUpazila,
  variant = "form",
  errors,
  className,
  labelClassName,
  selectClassName,
}: {
  district?: string | null;
  upazila?: string | null;
  variant?: "form" | "filter";
  errors?: Record<string, string[] | undefined>;
  /** Classes for each of the two blocks (label + select). */
  className?: string;
  labelClassName?: string;
  selectClassName?: string;
}) {
  const [district, setDistrict] = useState(initialDistrict ?? "");
  const [upazila, setUpazila] = useState(initialUpazila ?? "");
  const options = upazilasOf(district);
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
        <Select
          id={`${id}-homeDistrict`}
          name="homeDistrict"
          value={district}
          onChange={(e) => {
            setDistrict(e.target.value);
            setUpazila("");
          }}
          aria-invalid={districtError ? true : undefined}
          className={selectClassName}
        >
          <option value="">{filter ? "All districts" : "— Choose district —"}</option>
          {BD_DISTRICTS.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </Select>
        {districtError && <p className="text-bad text-xs">{districtError}</p>}
      </div>
      <div className={cn("flex min-w-0 flex-col gap-1.5", className)}>
        <label htmlFor={`${id}-upazila`} className={cn(LABEL, labelClassName)}>
          Upazila
        </label>
        <Select
          id={`${id}-upazila`}
          name="upazila"
          value={upazila}
          onChange={(e) => setUpazila(e.target.value)}
          disabled={!district}
          aria-invalid={upazilaError ? true : undefined}
          className={cn("disabled:cursor-not-allowed disabled:opacity-60", selectClassName)}
        >
          <option value="">
            {!district ? "Choose a district first" : filter ? `All upazilas of ${district}` : "— Choose upazila —"}
          </option>
          {/* A saved value that is not in the list (older data) stays selectable. */}
          {upazila && !options.includes(upazila) && <option value={upazila}>{upazila}</option>}
          {options.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </Select>
        {upazilaError && <p className="text-bad text-xs">{upazilaError}</p>}
      </div>
    </>
  );
}
