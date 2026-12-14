import { Field } from "@/components/forms/field";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { BD_DISTRICTS } from "@/lib/bd-districts";

export type ProfileDefaults = {
  fullName?: string;
  fatherName?: string | null;
  phone?: string;
  guardianPhone?: string | null;
  whatsapp?: string | null;
  facebookUrl?: string | null;
  homeDistrict?: string | null;
  upazila?: string | null;
  permanentAddress?: string | null;
  school?: string | null;
  college?: string | null;
  university?: string | null;
  hscBatch?: string | null;
  classYear?: string | null;
  group?: string | null;
  roll?: string | null;
  batchName?: string | null;
  notes?: string | null;
};

/** Values already used by other students, offered as suggestions while typing. */
export type ProfileSuggestions = Partial<
  Record<"school" | "college" | "university" | "hscBatch" | "upazila", string[]>
>;

function Options({ id, values }: { id: string; values?: string[] }) {
  if (!values?.length) return null;
  return (
    <datalist id={id}>
      {values.map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );
}

/** The personal + education fields shared by the admission and edit forms. */
export function ProfileFields({
  d = {},
  errors,
  batches,
  suggestions = {},
}: {
  d?: ProfileDefaults;
  errors?: Record<string, string[] | undefined>;
  batches: string[];
  suggestions?: ProfileSuggestions;
}) {
  const districtError = errors?.homeDistrict?.[0];
  return (
    <>
      <fieldset className="grid gap-4 sm:grid-cols-2">
        <legend className="mb-3 text-sm font-semibold">Personal</legend>
        <Field name="fullName" label="Student name *" defaultValue={d.fullName} required errors={errors} />
        <Field name="fatherName" label="Father / guardian name" defaultValue={d.fatherName ?? ""} errors={errors} />
        <Field
          name="phone"
          label="Student phone * (used to log in)"
          type="tel"
          inputMode="tel"
          placeholder="01XXXXXXXXX"
          defaultValue={d.phone}
          required
          errors={errors}
        />
        <Field
          name="guardianPhone"
          label="Guardian phone"
          type="tel"
          inputMode="tel"
          placeholder="01XXXXXXXXX"
          defaultValue={d.guardianPhone ?? ""}
          errors={errors}
        />
        <Field
          name="whatsapp"
          label="WhatsApp number"
          type="tel"
          inputMode="tel"
          placeholder="01XXXXXXXXX"
          defaultValue={d.whatsapp ?? ""}
          errors={errors}
        />
        <Field
          name="facebookUrl"
          label="Facebook link"
          inputMode="url"
          placeholder="facebook.com/…"
          defaultValue={d.facebookUrl ?? ""}
          errors={errors}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="homeDistrict">Home district</Label>
          <Select
            id="homeDistrict"
            name="homeDistrict"
            defaultValue={d.homeDistrict ?? ""}
            aria-invalid={districtError ? true : undefined}
          >
            <option value="">— Choose —</option>
            {BD_DISTRICTS.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </Select>
          {districtError && <p className="text-bad text-xs">{districtError}</p>}
        </div>
        <Field name="upazila" label="Upazila" list="upazila-options" defaultValue={d.upazila ?? ""} errors={errors} />
        <Options id="upazila-options" values={suggestions.upazila} />
        <Field
          name="permanentAddress"
          label="Permanent address"
          defaultValue={d.permanentAddress ?? ""}
          errors={errors}
          wrapperClassName="sm:col-span-2"
        />
      </fieldset>

      <fieldset className="grid gap-4 sm:grid-cols-3">
        <legend className="mb-3 text-sm font-semibold">Education</legend>
        <Field name="school" label="School" list="school-options" defaultValue={d.school ?? ""} errors={errors} />
        <Field name="college" label="College" list="college-options" defaultValue={d.college ?? ""} errors={errors} />
        <Field
          name="university"
          label="University"
          list="university-options"
          defaultValue={d.university ?? ""}
          errors={errors}
        />
        <Field
          name="hscBatch"
          label="HSC batch"
          placeholder="2027"
          list="hsc-options"
          defaultValue={d.hscBatch ?? ""}
          hint="The HSC exam year"
          errors={errors}
        />
        <Field name="classYear" label="Class / year" defaultValue={d.classYear ?? ""} errors={errors} />
        <Field name="group" label="Group" placeholder="Science" defaultValue={d.group ?? ""} errors={errors} />
        <Field name="roll" label="Roll" defaultValue={d.roll ?? ""} errors={errors} />
        <Field
          name="batchName"
          label="Batch"
          placeholder="2026"
          list="batch-options"
          defaultValue={d.batchName ?? ""}
          hint="Pick one or type a new batch"
          errors={errors}
        />
        <datalist id="batch-options">
          {batches.map((b) => (
            <option key={b} value={b} />
          ))}
        </datalist>
        <Options id="school-options" values={suggestions.school} />
        <Options id="college-options" values={suggestions.college} />
        <Options id="university-options" values={suggestions.university} />
        <Options id="hsc-options" values={suggestions.hscBatch} />
      </fieldset>

      <Field name="notes" label="Notes" defaultValue={d.notes ?? ""} errors={errors} />
    </>
  );
}
