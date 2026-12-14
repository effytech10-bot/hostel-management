import { z } from "zod";
import { normalizeDistrict } from "@/lib/bd-districts";
import { normalizeUpazila } from "@/lib/bd-upazilas";
import { normalizeFacebookUrl, normalizeWhatsapp } from "@/lib/social";
import { dateField, optionalPhone, optionalText, requiredPhone, requiredTaka } from "./fields";

/** One of the 64 districts, or empty. */
const optionalDistrict = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    const d = normalizeDistrict(v);
    if (!d) {
      ctx.addIssue({ code: "custom", message: "Choose a district from the list" });
      return z.NEVER;
    }
    return d;
  });

const optionalFacebook = z
  .string()
  .optional()
  .transform((v, ctx) => {
    const url = normalizeFacebookUrl(v);
    if (url === "invalid") {
      ctx.addIssue({ code: "custom", message: "Paste the Facebook profile link (facebook.com/…)" });
      return z.NEVER;
    }
    return url;
  });

const optionalWhatsapp = z
  .string()
  .optional()
  .transform((v, ctx) => {
    const n = normalizeWhatsapp(v);
    if (n === "invalid") {
      ctx.addIssue({ code: "custom", message: "Enter a mobile number (01XXXXXXXXX, or +country code)" });
      return z.NEVER;
    }
    return n;
  });

const profileFields = {
  fullName: z.string().trim().min(2, "Enter the student's name").max(100),
  fatherName: optionalText(100),
  phone: requiredPhone(),
  guardianPhone: optionalPhone(),
  permanentAddress: optionalText(300),
  school: optionalText(150),
  college: optionalText(150),
  classYear: optionalText(40),
  group: optionalText(40),
  roll: optionalText(40),
  university: optionalText(150),
  hscBatch: optionalText(40),
  homeDistrict: optionalDistrict,
  upazila: optionalText(80),
  facebookUrl: optionalFacebook,
  whatsapp: optionalWhatsapp,
  batchName: optionalText(40),
  notes: optionalText(500),
};

const optionalPassword = z
  .string()
  .trim()
  .optional()
  .transform((v, ctx) => {
    if (!v) return null;
    if (v.length < 6) {
      ctx.addIssue({
        code: "custom",
        message: "Password must be at least 6 characters (or leave empty to generate one)",
      });
      return z.NEVER;
    }
    return v;
  });

/** The upazila must be one of the chosen district's upazilas (stored with its official spelling). */
function homeUpazila<T extends { homeDistrict: string | null; upazila: string | null }>(v: T, ctx: z.RefinementCtx) {
  if (!v.upazila) return v;
  if (!v.homeDistrict) {
    ctx.addIssue({ code: "custom", path: ["upazila"], message: "Choose the home district first" });
    return z.NEVER;
  }
  const upazila = normalizeUpazila(v.homeDistrict, v.upazila);
  if (!upazila) {
    ctx.addIssue({ code: "custom", path: ["upazila"], message: `Choose an upazila of ${v.homeDistrict}` });
    return z.NEVER;
  }
  return { ...v, upazila };
}

export const admissionSchema = z
  .object({
    ...profileFields,
    seatId: z.uuid({ message: "Choose a seat" }),
    rent: requiredTaka("monthly rent"),
    admissionDate: dateField(),
  })
  .transform(homeUpazila);
export type AdmissionInput = z.infer<typeof admissionSchema>;

export const updateProfileSchema = z.object({ studentId: z.uuid(), ...profileFields }).transform(homeUpazila);
export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;

export const transferSchema = z.object({
  studentId: z.uuid(),
  seatId: z.uuid({ message: "Choose a seat" }),
  rent: requiredTaka("monthly rent"),
  date: dateField(),
});
export type TransferInput = z.infer<typeof transferSchema>;

export const studentPasswordSchema = z.object({ studentId: z.uuid(), password: optionalPassword });
export type StudentPasswordInput = z.infer<typeof studentPasswordSchema>;
