import type { Locale, TvNameMasking } from "./types";

const EN_TO_BN_DIGITS: Record<string, string> = {
  "0": "০",
  "1": "১",
  "2": "২",
  "3": "৩",
  "4": "৪",
  "5": "৫",
  "6": "৬",
  "7": "৭",
  "8": "৮",
  "9": "৯",
};

const BN_TO_EN_DIGITS: Record<string, string> = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

const HONORIFIC_PREFIXES = new Set([
  "md",
  "md.",
  "mohammad",
  "mohammed",
  "muhammad",
  "mst",
  "mst.",
  "mrs",
  "mrs.",
  "mr",
  "mr.",
  "ms",
  "ms.",
  "dr",
  "dr.",
  "prof",
  "prof.",
  "begum",
  "মোঃ",
  "মো.",
  "মোছাঃ",
  "মোছা.",
  "ডাঃ",
  "ডা.",
]);

export function toBanglaDigits(input: string | number): string {
  return String(input).replace(/[0-9]/g, (d) => EN_TO_BN_DIGITS[d] ?? d);
}

export function fromBanglaDigits(input: string): string {
  return input.replace(/[০-৯]/g, (d) => BN_TO_EN_DIGITS[d] ?? d);
}

export function formatNumberLocale(input: string | number, locale: Locale): string {
  return locale === "bn" ? toBanglaDigits(input) : String(input);
}

export function formatSerial(serial: number, locale: Locale, pad = 2): string {
  const padded = String(serial).padStart(pad, "0");
  return locale === "bn" ? toBanglaDigits(padded) : padded;
}

export function formatBdt(amount: number, locale: Locale = "en"): string {
  const formatted = Math.round(amount).toLocaleString("en-IN");
  return locale === "bn" ? `৳${toBanglaDigits(formatted)}` : `৳${formatted}`;
}

/**
 * Normalizes Bangladesh mobile numbers (accepts English or Bangla digits,
 * spaces, dashes, 01..., 8801..., +8801...) into canonical +8801XXXXXXXXX.
 * Returns empty string if input has no digits.
 */
export function normalizeBdPhone(raw: string): string {
  const ascii = fromBanglaDigits(raw).trim();
  const digits = ascii.replace(/\D/g, "");
  if (!digits) return "";

  if (digits.length === 11 && digits.startsWith("01")) {
    return `+88${digits}`;
  }
  if (digits.length === 13 && digits.startsWith("8801")) {
    return `+${digits}`;
  }
  if (digits.length === 10 && /^1[3-9]/.test(digits)) {
    return `+880${digits}`;
  }
  return ascii.startsWith("+") ? `+${digits}` : digits;
}

/** Strict Bangladesh mobile validator (prefixes 013 through 019). */
export function isValidBdPhone(raw: string): boolean {
  const normalized = normalizeBdPhone(raw);
  return /^\+8801[3-9]\d{8}$/.test(normalized);
}

/** Formats +8801712345678 as 01712-345678 for fast desk readability. */
export function formatBdPhoneLocal(normalized: string, locale: Locale = "en"): string {
  const clean = normalizeBdPhone(normalized);
  let display = clean;
  if (/^\+8801[3-9]\d{8}$/.test(clean)) {
    const local = clean.slice(3); // 01712345678
    display = `${local.slice(0, 5)}-${local.slice(5)}`;
  }
  return locale === "bn" ? toBanglaDigits(display) : display;
}

/**
 * Privacy-safe name projection for waiting room TVs.
 * Respects common BD prefixes ("Md. Rahim Uddin" -> "Md. R***", not "M***").
 */
export function maskPatientName(fullName: string, mode: TvNameMasking): string | null {
  const clean = fullName.trim().replace(/\s+/g, " ");
  if (!clean || mode === "SERIAL_ONLY") return null;
  if (mode === "FULL") return clean;

  const parts = clean.split(" ");
  const firstIsHonorific = parts.length > 1 && HONORIFIC_PREFIXES.has(parts[0].toLowerCase());

  if (mode === "FIRST_NAME") {
    return firstIsHonorific ? `${parts[0]} ${parts[1]}` : parts[0];
  }

  // MASKED mode: keep optional honorific + first character of given name + ***
  if (firstIsHonorific) {
    const given = parts[1];
    const initial = Array.from(given)[0] ?? "";
    return `${parts[0]} ${initial}***`;
  }

  const firstChars = Array.from(parts[0]);
  const maskedFirst = `${firstChars[0] ?? ""}***`;
  if (parts.length > 1) {
    const lastInitial = Array.from(parts[parts.length - 1])[0] ?? "";
    return `${maskedFirst} ${lastInitial}.`;
  }
  return maskedFirst;
}

export function computeAge(birthYear: number | null, refYear = new Date().getFullYear()): number | null {
  if (!birthYear) return null;
  const age = refYear - birthYear;
  return age >= 0 && age <= 130 ? age : null;
}

export function birthYearFromAge(age: number | null | undefined, refYear = new Date().getFullYear()): number | null {
  if (age === null || age === undefined || Number.isNaN(age)) return null;
  const clamped = Math.round(age);
  if (clamped < 0 || clamped > 130) return null;
  return refYear - clamped;
}

export function formatTimeClock(iso: string | null, locale: Locale = "en"): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const formatted = date.toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Dhaka",
  });
  if (locale === "bn") {
    return toBanglaDigits(formatted)
      .replace("AM", "সকাল")
      .replace("PM", "বিকাল/রাত");
  }
  return formatted;
}
