import { describe, expect, it } from "vitest";
import { BD_DISTRICTS, normalizeDistrict } from "./bd-districts";
import { BD_UPAZILAS, normalizeUpazila, upazilasOf } from "./bd-upazilas";
import { normalizeFacebookUrl, normalizeWhatsapp, whatsappLink } from "./social";

describe("student contact details", () => {
  it("has all 64 districts, once each", () => {
    expect(BD_DISTRICTS).toHaveLength(64);
    expect(new Set(BD_DISTRICTS).size).toBe(64);
  });

  it("districts: current names, old spellings, unknown", () => {
    expect(normalizeDistrict(" cumilla ")).toBe("Cumilla");
    expect(normalizeDistrict("Comilla")).toBe("Cumilla");
    expect(normalizeDistrict("Chittagong")).toBe("Chattogram");
    expect(normalizeDistrict("coxs bazar")).toBe("Cox's Bazar");
    expect(normalizeDistrict("Chapai Nawabganj")).toBe("Chapai Nawabganj");
    expect(normalizeDistrict("Atlantis")).toBeNull();
    expect(normalizeDistrict("")).toBeNull();
  });

  it("every district has its upazilas; names are matched to the district", () => {
    for (const d of BD_DISTRICTS) expect(BD_UPAZILAS[d].length).toBeGreaterThanOrEqual(3);
    expect(Object.values(BD_UPAZILAS).reduce((n, l) => n + l.length, 0)).toBe(499);
    expect(upazilasOf("Cumilla")).toContain("Debidwar");
    expect(upazilasOf(null)).toEqual([]);
    expect(normalizeUpazila("Bhola", "char fasson")).toBe("Charfasson");
    expect(normalizeUpazila("Sylhet", "sylhet")).toBe("Sylhet Sadar");
    expect(normalizeUpazila("Dhaka", "Dhaka City")).toBe("Dhaka City");
    expect(normalizeUpazila("Feni", "Debidwar")).toBeNull();
  });

  it("facebook links", () => {
    expect(normalizeFacebookUrl("facebook.com/abir.hasan")).toBe("https://facebook.com/abir.hasan");
    expect(normalizeFacebookUrl("https://www.facebook.com/abir.hasan/")).toBe("https://facebook.com/abir.hasan");
    expect(normalizeFacebookUrl("https://m.facebook.com/profile.php?id=1000123")).toBe(
      "https://facebook.com/profile.php?id=1000123",
    );
    expect(normalizeFacebookUrl("abir.hasan")).toBe("https://facebook.com/abir.hasan");
    expect(normalizeFacebookUrl("  ")).toBeNull();
    expect(normalizeFacebookUrl("https://example.com/x")).toBe("invalid");
  });

  it("whatsapp numbers and links", () => {
    expect(normalizeWhatsapp("01711-223344")).toBe("01711223344");
    expect(normalizeWhatsapp("+44 7700 900123")).toBe("+447700900123");
    expect(normalizeWhatsapp("12")).toBe("invalid");
    expect(normalizeWhatsapp("")).toBeNull();
    expect(whatsappLink("01711223344")).toBe("https://wa.me/8801711223344");
    expect(whatsappLink("+447700900123")).toBe("https://wa.me/447700900123");
  });
});
