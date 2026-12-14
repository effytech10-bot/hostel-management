import { normalizeBdPhone } from "@/lib/phone";

const FB_URL = /^(?:https?:\/\/)?(?:(?:www|m|web|mbasic)\.)?(?:facebook\.com|fb\.com|fb\.me)\/(\S+)$/i;
const FB_NAME = /^@?([A-Za-z0-9.]{3,80})$/;

/**
 * A Facebook profile link as typed ("facebook.com/abir.hasan", a full link, or just "abir.hasan") →
 * "https://facebook.com/abir.hasan". Empty → null. Anything else → "invalid".
 */
export function normalizeFacebookUrl(text: string | null | undefined): string | null | "invalid" {
  const v = text?.trim();
  if (!v) return null;
  const url = FB_URL.exec(v);
  if (url) return `https://facebook.com/${url[1].replace(/\/+$/, "")}`;
  const name = FB_NAME.exec(v);
  if (name) return `https://facebook.com/${name[1]}`;
  return "invalid";
}

/** A WhatsApp number: a Bangladeshi mobile (kept as 01XXXXXXXXX) or an international number with "+". */
export function normalizeWhatsapp(text: string | null | undefined): string | null | "invalid" {
  const v = text?.trim();
  if (!v) return null;
  const bd = normalizeBdPhone(v);
  if (bd) return bd;
  if (v.startsWith("+")) {
    const digits = v.replace(/\D/g, "");
    if (digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  }
  return "invalid";
}

/** The wa.me chat link for a stored WhatsApp number. */
export function whatsappLink(number: string): string {
  const digits = number.replace(/\D/g, "");
  return `https://wa.me/${number.startsWith("0") ? `88${digits}` : digits}`;
}
