import type { Gender, Locale, Patient, VisitType } from "@/core/types";

export function getPatientName(patient: Patient | null | undefined, locale: Locale): string {
  if (!patient) return locale === "bn" ? "অজানা রোগী" : "Unknown Patient";
  if (locale === "bn") return patient.fullNameBn || patient.fullName;
  return patient.fullName;
}

export function getPatientNotes(patient: Patient | null | undefined, locale: Locale): string | null {
  if (!patient) return null;
  if (locale === "bn") return patient.notesBn || patient.notes || null;
  return patient.notes || patient.notesBn || null;
}

export function getGenderLabel(gender: Gender | null | undefined, locale: Locale): string {
  if (!gender) return "";
  if (locale === "bn") {
    return gender === "MALE" ? "পুরুষ" : gender === "FEMALE" ? "নারী" : "অন্যান্য";
  }
  return gender === "MALE" ? "Male" : gender === "FEMALE" ? "Female" : "Other";
}

export function getVisitTypeLabel(visitType: VisitType, locale: Locale): string {
  if (locale === "bn") {
    return visitType === "NEW"
      ? "নতুন রোগী"
      : visitType === "FOLLOW_UP"
      ? "ফলো-আপ"
      : "রিপোর্ট দেখানো";
  }
  return visitType === "NEW" ? "New" : visitType === "FOLLOW_UP" ? "Follow-up" : "Report";
}
