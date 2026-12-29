export type Locale = "bn" | "en";

export type FlowMode = "FAST" | "STAGING";

export type SkipReinsertPolicy = "IMMEDIATE" | "AFTER_N" | "END_OF_QUEUE";

export type TvNameMasking = "SERIAL_ONLY" | "MASKED" | "FIRST_NAME" | "FULL";

export type SessionStatus = "SCHEDULED" | "OPEN" | "PAUSED" | "CLOSED";

export type VisitType = "NEW" | "FOLLOW_UP" | "REPORT";

/** 0 = Normal, 1 = Silent Priority (Reference / Elderly), 2 = Emergency */
export type Priority = 0 | 1 | 2;

export type QueueStatus =
  | "BOOKED"
  | "ARRIVED"
  | "CALLED"
  | "IN_ROOM"
  | "SKIPPED"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW";

export type PaymentStatus = "UNPAID" | "PAID" | "WAIVED" | "REFUNDED";

export type PaymentMethod = "CASH" | "MFS" | "CARD" | "OTHER";

export type Gender = "MALE" | "FEMALE" | "OTHER";

export type QueueEventType =
  | "ENQUEUED"
  | "ARRIVED"
  | "CALLED"
  | "RECALLED"
  | "IN_ROOM"
  | "SKIPPED"
  | "REINSERTED"
  | "COMPLETED"
  | "CANCELLED"
  | "NO_SHOW"
  | "UNDONE"
  | "PRIORITY_CHANGED"
  | "PAYMENT_UPDATED";

export interface ClinicSettings {
  id: string;
  name: string;
  nameBn: string;
  address: string;
  addressBn: string;
  timezone: string;
  defaultLocale: Locale;
  skipReinsertPolicy: SkipReinsertPolicy;
  skipReinsertOffset: number;
  tvNameMasking: TvNameMasking;
  proxyDoctorControlsEnabled: boolean;
}

export interface Chamber {
  id: string;
  clinicId: string;
  name: string;
  nameBn: string;
  doctorName: string;
  doctorNameBn: string;
  doctorSpecialty: string;
  doctorSpecialtyBn: string;
  flowMode: FlowMode;
  defaultFeeNew: number;
  defaultFeeFollowUp: number;
  defaultFeeReport: number;
}

export interface DisplayConfig {
  id: string;
  chamberId: string;
  label: string;
  displayToken: string;
  locale: Locale;
}

export interface Patient {
  id: string;
  clinicId: string;
  phoneNormalized: string; // +8801XXXXXXXXX (NOT unique — supports shared family phones)
  fullName: string;
  fullNameBn?: string | null;
  birthYear: number | null;
  gender: Gender | null;
  notes: string | null;
  notesBn?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChamberSession {
  id: string;
  clinicId: string;
  chamberId: string;
  sessionDate: string; // YYYY-MM-DD in clinic timezone
  shiftName: string;
  shiftNameBn: string;
  scheduledStartAt: string | null;
  status: SessionStatus;
  pauseReason: string | null;
  pauseReasonBn: string | null;
  pauseResumeAt: string | null;
  lastSerialNumber: number;
  stateVersion: number;
  announcementSeq: number;
  openedAt: string | null;
  closedAt: string | null;
  createdAt: string;
}

export interface QueueEntry {
  id: string;
  clinicId: string;
  sessionId: string;
  patientId: string;
  serialNumber: number;
  queueRank: number;
  visitType: VisitType;
  priority: Priority;
  status: QueueStatus;
  paymentStatus: PaymentStatus;
  paymentMethod: PaymentMethod | null;
  feeAmount: number;
  paidAt: string | null;
  idempotencyKey: string | null;
  version: number;
  recallCount: number;
  arrivedAt: string | null;
  calledAt: string | null;
  inRoomAt: string | null;
  skippedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface QueueEvent {
  id: string;
  sessionId: string;
  entryId: string;
  actor: string;
  eventType: QueueEventType;
  fromStatus: QueueStatus | null;
  toStatus: QueueStatus | null;
  metadata?: Record<string, unknown>;
  createdAt: string;
}

export interface ClinicState {
  clinic: ClinicSettings;
  chamber: Chamber;
  display: DisplayConfig;
  patients: Patient[];
  sessions: ChamberSession[];
  activeSessionId: string;
  entries: QueueEntry[];
  events: QueueEvent[];
}

/**
 * Strictly sanitized TV Kiosk DTO.
 * Never includes phone numbers, fees, payment status, or clinical notes.
 */
export interface DisplayQueueItemDTO {
  entryId: string;
  serialNumber: number;
  displayName: string | null;
  displayNameBn: string | null;
  visitType: VisitType;
  isEmergency: boolean;
  status: "ARRIVED" | "CALLED" | "IN_ROOM";
  calledAt: string | null;
  recallCount: number;
}

export interface DisplaySnapshotDTO {
  stateVersion: number;
  announcementSeq: number;
  serverTime: string;
  clinic: {
    name: string;
    nameBn: string;
    tvNameMasking: TvNameMasking;
  };
  chamber: {
    name: string;
    nameBn: string;
    doctorName: string;
    doctorNameBn: string;
    doctorSpecialty: string;
    doctorSpecialtyBn: string;
    flowMode: FlowMode;
    locale: Locale;
  };
  session: {
    id: string;
    status: SessionStatus;
    sessionDate: string;
    shiftName: string;
    shiftNameBn: string;
    scheduledStartAt: string | null;
    pauseReason: string | null;
    pauseReasonBn: string | null;
    pauseResumeAt: string | null;
    estimatedMinutesPerPatient: number;
  } | null;
  nowServing: DisplayQueueItemDTO | null;
  inRoom: DisplayQueueItemDTO | null;
  upNext: DisplayQueueItemDTO[];
  waiting: DisplayQueueItemDTO[];
  waitingCount: number;
  completedCount: number;
}

export interface ShiftSummary {
  sessionId: string;
  totalEntries: number;
  countsByStatus: Record<QueueStatus, number>;
  countsByVisitType: Record<VisitType, number>;
  revenue: {
    totalCollected: number;
    cash: number;
    mfs: number;
    card: number;
    other: number;
    unpaidAmount: number;
    waivedCount: number;
    refundedAmount: number;
  };
  avgConsultMinutes: number;
}

export interface PrayerBreakPreset {
  id: string;
  labelEn: string;
  labelBn: string;
  durationMinutes: number;
}

export const BD_BREAK_PRESETS: PrayerBreakPreset[] = [
  {
    id: "maghrib",
    labelEn: "Maghrib Prayer Break",
    labelBn: "মাগরিবের নামাজের বিরতি",
    durationMinutes: 10,
  },
  {
    id: "isha",
    labelEn: "Isha Prayer Break",
    labelBn: "এশার নামাজের বিরতি",
    durationMinutes: 15,
  },
  {
    id: "asr",
    labelEn: "Asr Prayer Break",
    labelBn: "আসরের নামাজের বিরতি",
    durationMinutes: 10,
  },
  {
    id: "short",
    labelEn: "Short Break / Doctor Busy",
    labelBn: "সংক্ষিপ্ত বিরতি",
    durationMinutes: 10,
  },
];
