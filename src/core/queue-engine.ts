import { birthYearFromAge, isValidBdPhone, normalizeBdPhone } from "./bd-utils";
import type {
  ChamberSession,
  ClinicSettings,
  ClinicState,
  FlowMode,
  Gender,
  PaymentMethod,
  PaymentStatus,
  Patient,
  Priority,
  QueueEntry,
  QueueEvent,
  QueueEventType,
  QueueStatus,
  SessionStatus,
  ShiftSummary,
  VisitType,
} from "./types";

export class QueueDomainError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "QueueDomainError";
    this.code = code;
  }
}

const RANK_STEP = 1000;
const UNDO_WINDOW_MS = 5 * 60 * 1000; // 5 minutes for accidental completion undo

const ACTIVE_PATIENT_STATUSES = new Set<QueueStatus>([
  "BOOKED",
  "ARRIVED",
  "CALLED",
  "IN_ROOM",
  "SKIPPED",
]);

function makeId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 12)
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `${prefix}_${rand}`;
}

export function sortActiveQueue(entries: QueueEntry[]): QueueEntry[] {
  return [...entries].sort((a, b) => {
    if (b.priority !== a.priority) return b.priority - a.priority;
    if (a.queueRank !== b.queueRank) return a.queueRank - b.queueRank;
    return a.serialNumber - b.serialNumber;
  });
}

export function getActiveSession(state: ClinicState): ChamberSession | null {
  return state.sessions.find((s) => s.id === state.activeSessionId) ?? null;
}

export function getSessionEntries(state: ClinicState, sessionId = state.activeSessionId): QueueEntry[] {
  return state.entries.filter((e) => e.sessionId === sessionId);
}

export function getWaitingEntries(state: ClinicState, sessionId = state.activeSessionId): QueueEntry[] {
  return sortActiveQueue(
    state.entries.filter((e) => e.sessionId === sessionId && e.status === "ARRIVED")
  );
}

export function getCalledEntry(state: ClinicState, sessionId = state.activeSessionId): QueueEntry | null {
  return state.entries.find((e) => e.sessionId === sessionId && e.status === "CALLED") ?? null;
}

export function getInRoomEntry(state: ClinicState, sessionId = state.activeSessionId): QueueEntry | null {
  return state.entries.find((e) => e.sessionId === sessionId && e.status === "IN_ROOM") ?? null;
}

function appendEvent(
  events: QueueEvent[],
  params: {
    sessionId: string;
    entryId: string;
    actor: string;
    eventType: QueueEventType;
    fromStatus: QueueStatus | null;
    toStatus: QueueStatus | null;
    metadata?: Record<string, unknown>;
    now: string;
  }
): QueueEvent[] {
  const event: QueueEvent = {
    id: makeId("evt"),
    sessionId: params.sessionId,
    entryId: params.entryId,
    actor: params.actor,
    eventType: params.eventType,
    fromStatus: params.fromStatus,
    toStatus: params.toStatus,
    metadata: params.metadata,
    createdAt: params.now,
  };
  return [event, ...events].slice(0, 500);
}

function bumpSession(
  sessions: ChamberSession[],
  sessionId: string,
  updater: (session: ChamberSession) => ChamberSession
): ChamberSession[] {
  return sessions.map((s) => (s.id === sessionId ? updater(s) : s));
}

function updateEntryInList(
  entries: QueueEntry[],
  entryId: string,
  updater: (entry: QueueEntry) => QueueEntry
): QueueEntry[] {
  return entries.map((e) => (e.id === entryId ? updater(e) : e));
}

function defaultFeeForVisitType(state: ClinicState, visitType: VisitType): number {
  switch (visitType) {
    case "NEW":
      return state.chamber.defaultFeeNew;
    case "FOLLOW_UP":
      return state.chamber.defaultFeeFollowUp;
    case "REPORT":
      return state.chamber.defaultFeeReport;
  }
}

export interface PatientLookupMatch {
  patient: Patient;
  totalVisits: number;
  lastVisitDate: string | null;
  lastVisitType: VisitType | null;
}

export function findPatientsByPhone(state: ClinicState, rawQuery: string): PatientLookupMatch[] {
  const digits = normalizeBdPhone(rawQuery).replace(/\D/g, "");
  const queryTrimmed = rawQuery.trim().toLowerCase();
  if (!digits && !queryTrimmed) return [];

  const matches = state.patients.filter((p) => {
    const phoneDigits = p.phoneNormalized.replace(/\D/g, "");
    const localDigits = phoneDigits.startsWith("880") ? phoneDigits.slice(2) : phoneDigits;
    const phoneMatch =
      digits.length >= 3 &&
      (phoneDigits.includes(digits) || localDigits.includes(digits));
    const nameMatch =
      queryTrimmed.length >= 2 &&
      (p.fullName.toLowerCase().includes(queryTrimmed) ||
        (p.fullNameBn?.toLowerCase().includes(queryTrimmed) ?? false));
    return phoneMatch || nameMatch;
  });

  return matches.map((patient) => {
    const patientEntries = state.entries
      .filter((e) => e.patientId === patient.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const latest = patientEntries[0] ?? null;
    return {
      patient,
      totalVisits: patientEntries.length,
      lastVisitDate: latest ? latest.createdAt : null,
      lastVisitType: latest ? latest.visitType : null,
    };
  });
}

export interface CreatePatientInput {
  phone: string;
  fullName: string;
  age?: number | null;
  birthYear?: number | null;
  gender?: Gender | null;
  notes?: string | null;
}

export function createPatient(
  state: ClinicState,
  input: CreatePatientInput,
  now = new Date().toISOString()
): { state: ClinicState; patient: Patient } {
  const fullName = input.fullName.trim();
  if (!fullName) {
    throw new QueueDomainError("INVALID_NAME", "Patient full name is required.");
  }
  const phoneNormalized = normalizeBdPhone(input.phone);
  if (!isValidBdPhone(phoneNormalized)) {
    throw new QueueDomainError(
      "INVALID_PHONE",
      "Enter a valid Bangladesh mobile number (e.g., 01712-345678)."
    );
  }

  const refYear = new Date(now).getFullYear();
  const birthYear =
    input.birthYear !== undefined
      ? input.birthYear
      : birthYearFromAge(input.age, refYear);

  const patient: Patient = {
    id: makeId("pat"),
    clinicId: state.clinic.id,
    phoneNormalized,
    fullName,
    birthYear,
    gender: input.gender ?? null,
    notes: input.notes?.trim() || null,
    createdAt: now,
    updatedAt: now,
  };

  return {
    state: {
      ...state,
      patients: [patient, ...state.patients],
    },
    patient,
  };
}

export interface CreateSessionInput {
  sessionDate: string;
  shiftName: string;
  shiftNameBn?: string;
  initialStatus?: Extract<SessionStatus, "SCHEDULED" | "OPEN">;
  scheduledStartAt?: string | null;
}

export function createSession(
  state: ClinicState,
  input: CreateSessionInput,
  now = new Date().toISOString()
): { state: ClinicState; session: ChamberSession } {
  const initialStatus = input.initialStatus ?? "OPEN";

  // Invariant: at most one OPEN or PAUSED session per chamber.
  // Automatically close any existing live session only if explicitly requested;
  // otherwise reject so active shift data isn't accidentally lost.
  const existingLive = state.sessions.find(
    (s) => s.chamberId === state.chamber.id && (s.status === "OPEN" || s.status === "PAUSED")
  );
  if (initialStatus === "OPEN" && existingLive) {
    throw new QueueDomainError(
      "ACTIVE_SESSION_EXISTS",
      `Close the current "${existingLive.shiftName}" shift before opening a new one.`
    );
  }

  const session: ChamberSession = {
    id: makeId("ses"),
    clinicId: state.clinic.id,
    chamberId: state.chamber.id,
    sessionDate: input.sessionDate,
    shiftName: input.shiftName.trim() || "Evening Shift",
    shiftNameBn: input.shiftNameBn?.trim() || input.shiftName.trim() || "সন্ধ্যার শিফট",
    scheduledStartAt: input.scheduledStartAt ?? null,
    status: initialStatus,
    pauseReason: null,
    pauseReasonBn: null,
    pauseResumeAt: null,
    lastSerialNumber: 0,
    stateVersion: 1,
    announcementSeq: 0,
    openedAt: initialStatus === "OPEN" ? now : null,
    closedAt: null,
    createdAt: now,
  };

  return {
    state: {
      ...state,
      sessions: [session, ...state.sessions],
      activeSessionId: session.id,
    },
    session,
  };
}

export type SessionLifecycleAction =
  | { type: "OPEN" }
  | { type: "PAUSE"; reasonEn: string; reasonBn?: string; durationMinutes?: number }
  | { type: "RESUME" }
  | { type: "CLOSE" };

export function transitionSession(
  state: ClinicState,
  sessionId: string,
  action: SessionLifecycleAction,
  actor = "STAFF",
  now = new Date().toISOString()
): ClinicState {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) {
    throw new QueueDomainError("SESSION_NOT_FOUND", "Chamber session not found.");
  }

  let nextEntries = state.entries;
  let nextEvents = state.events;

  const nextSessions = bumpSession(state.sessions, sessionId, (s) => {
    switch (action.type) {
      case "OPEN": {
        if (s.status === "CLOSED") {
          throw new QueueDomainError("SESSION_CLOSED", "Cannot reopen a closed shift.");
        }
        const otherLive = state.sessions.find(
          (o) =>
            o.id !== s.id &&
            o.chamberId === s.chamberId &&
            (o.status === "OPEN" || o.status === "PAUSED")
        );
        if (otherLive) {
          throw new QueueDomainError(
            "ACTIVE_SESSION_EXISTS",
            `Close "${otherLive.shiftName}" before opening this shift.`
          );
        }
        return {
          ...s,
          status: "OPEN",
          pauseReason: null,
          pauseReasonBn: null,
          pauseResumeAt: null,
          openedAt: s.openedAt ?? now,
          stateVersion: s.stateVersion + 1,
        };
      }
      case "PAUSE": {
        if (s.status !== "OPEN") {
          throw new QueueDomainError("INVALID_SESSION_STATE", "Only an OPEN shift can be paused.");
        }
        const resumeAt = action.durationMinutes
          ? new Date(new Date(now).getTime() + action.durationMinutes * 60_000).toISOString()
          : null;
        return {
          ...s,
          status: "PAUSED",
          pauseReason: action.reasonEn.trim() || "Short Break",
          pauseReasonBn: action.reasonBn?.trim() || action.reasonEn.trim() || "সংক্ষিপ্ত বিরতি",
          pauseResumeAt: resumeAt,
          stateVersion: s.stateVersion + 1,
        };
      }
      case "RESUME": {
        if (s.status !== "PAUSED") {
          throw new QueueDomainError("INVALID_SESSION_STATE", "Shift is not currently paused.");
        }
        return {
          ...s,
          status: "OPEN",
          pauseReason: null,
          pauseReasonBn: null,
          pauseResumeAt: null,
          stateVersion: s.stateVersion + 1,
        };
      }
      case "CLOSE": {
        if (s.status === "CLOSED") return s;
        // Auto-mark unarrived BOOKED entries as NO_SHOW on session close
        nextEntries = state.entries.map((entry) => {
          if (entry.sessionId === s.id && entry.status === "BOOKED") {
            nextEvents = appendEvent(nextEvents, {
              sessionId: s.id,
              entryId: entry.id,
              actor,
              eventType: "NO_SHOW",
              fromStatus: "BOOKED",
              toStatus: "NO_SHOW",
              now,
            });
            return {
              ...entry,
              status: "NO_SHOW",
              version: entry.version + 1,
              updatedAt: now,
            };
          }
          return entry;
        });
        return {
          ...s,
          status: "CLOSED",
          pauseReason: null,
          pauseReasonBn: null,
          pauseResumeAt: null,
          closedAt: now,
          stateVersion: s.stateVersion + 1,
        };
      }
    }
  });

  return {
    ...state,
    sessions: nextSessions,
    entries: nextEntries,
    events: nextEvents,
  };
}

export interface EnqueuePatientInput {
  sessionId?: string;
  patientId: string;
  visitType: VisitType;
  priority?: Priority;
  initialStatus?: "BOOKED" | "ARRIVED";
  feeAmount?: number;
  paymentStatus?: PaymentStatus;
  paymentMethod?: PaymentMethod | null;
  idempotencyKey?: string | null;
  allowDuplicateInSession?: boolean;
  actor?: string;
}

export function enqueuePatient(
  state: ClinicState,
  input: EnqueuePatientInput,
  now = new Date().toISOString()
): { state: ClinicState; entry: QueueEntry; deduplicated: boolean } {
  const sessionId = input.sessionId ?? state.activeSessionId;
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) {
    throw new QueueDomainError("SESSION_NOT_FOUND", "Active chamber session not found.");
  }
  if (session.status === "CLOSED") {
    throw new QueueDomainError("SESSION_CLOSED", "Cannot add patients to a closed shift.");
  }

  const patient = state.patients.find((p) => p.id === input.patientId);
  if (!patient) {
    throw new QueueDomainError("PATIENT_NOT_FOUND", "Patient record not found.");
  }

  // Idempotency guard (protects against shaky Wi-Fi retries / double submits)
  if (input.idempotencyKey) {
    const existingByKey = state.entries.find(
      (e) => e.sessionId === sessionId && e.idempotencyKey === input.idempotencyKey
    );
    if (existingByKey) {
      return { state, entry: existingByKey, deduplicated: true };
    }
  }

  // Duplicate active patient guard in the same shift
  if (!input.allowDuplicateInSession) {
    const duplicate = state.entries.find(
      (e) =>
        e.sessionId === sessionId &&
        e.patientId === input.patientId &&
        ACTIVE_PATIENT_STATUSES.has(e.status)
    );
    if (duplicate) {
      throw new QueueDomainError(
        "DUPLICATE_ACTIVE_PATIENT",
        `${patient.fullName} is already active in this shift (Serial #${duplicate.serialNumber}).`
      );
    }
  }

  const nextSerial = session.lastSerialNumber + 1;
  const initialStatus = input.initialStatus ?? "ARRIVED";
  const defaultFee = defaultFeeForVisitType(state, input.visitType);
  const feeAmount = input.feeAmount !== undefined ? Math.max(0, input.feeAmount) : defaultFee;

  let paymentStatus: PaymentStatus = input.paymentStatus ?? (feeAmount === 0 ? "WAIVED" : "UNPAID");
  if (feeAmount === 0 && paymentStatus === "PAID") {
    paymentStatus = "WAIVED";
  }

  const entry: QueueEntry = {
    id: makeId("qe"),
    clinicId: state.clinic.id,
    sessionId,
    patientId: patient.id,
    serialNumber: nextSerial,
    queueRank: nextSerial * RANK_STEP,
    visitType: input.visitType,
    priority: input.priority ?? 0,
    status: initialStatus,
    paymentStatus,
    paymentMethod: paymentStatus === "PAID" ? input.paymentMethod ?? "CASH" : null,
    feeAmount,
    paidAt: paymentStatus === "PAID" ? now : null,
    idempotencyKey: input.idempotencyKey ?? null,
    version: 1,
    recallCount: 0,
    arrivedAt: initialStatus === "ARRIVED" ? now : null,
    calledAt: null,
    inRoomAt: null,
    skippedAt: null,
    completedAt: null,
    createdAt: now,
    updatedAt: now,
  };

  const nextSessions = bumpSession(state.sessions, sessionId, (s) => ({
    ...s,
    lastSerialNumber: nextSerial,
    stateVersion: s.stateVersion + 1,
  }));

  const nextEvents = appendEvent(state.events, {
    sessionId,
    entryId: entry.id,
    actor: input.actor ?? "STAFF",
    eventType: "ENQUEUED",
    fromStatus: null,
    toStatus: initialStatus,
    metadata: { serialNumber: nextSerial, visitType: input.visitType, priority: entry.priority },
    now,
  });

  return {
    state: {
      ...state,
      sessions: nextSessions,
      entries: [...state.entries, entry],
      events: nextEvents,
    },
    entry,
    deduplicated: false,
  };
}

/**
 * Atomic Call Next:
 * - FAST mode: auto-completes any active CALLED / IN_ROOM entry, then calls the top ARRIVED patient.
 * - STAGING mode: keeps IN_ROOM active while pre-calling next ARRIVED to door;
 *   if a patient is already CALLED, promotes them to IN_ROOM (completing previous IN_ROOM) and calls next ARRIVED.
 */
export function callNextPatient(
  state: ClinicState,
  sessionId = state.activeSessionId,
  actor = "DOCTOR",
  now = new Date().toISOString()
): { state: ClinicState; calledEntry: QueueEntry | null; completedEntry: QueueEntry | null } {
  const session = state.sessions.find((s) => s.id === sessionId);
  if (!session) {
    throw new QueueDomainError("SESSION_NOT_FOUND", "Chamber session not found.");
  }
  if (session.status !== "OPEN") {
    throw new QueueDomainError(
      "SESSION_NOT_OPEN",
      session.status === "PAUSED"
        ? "Resume the shift before calling the next patient."
        : "Open the shift before calling patients."
    );
  }

  const flowMode: FlowMode = state.chamber.flowMode;
  const waiting = getWaitingEntries(state, sessionId);
  const currentCalled = getCalledEntry(state, sessionId);
  const currentInRoom = getInRoomEntry(state, sessionId);

  if (waiting.length === 0) {
    throw new QueueDomainError("QUEUE_EMPTY", "No arrived patients waiting in the queue.");
  }

  let nextEntries = state.entries;
  let nextEvents = state.events;
  let completedEntry: QueueEntry | null = null;

  if (flowMode === "FAST") {
    // Auto-complete active IN_ROOM or CALLED entry
    const activeToFinish = currentInRoom ?? currentCalled;
    if (activeToFinish) {
      const finished: QueueEntry = {
        ...activeToFinish,
        status: "COMPLETED",
        completedAt: now,
        version: activeToFinish.version + 1,
        updatedAt: now,
      };
      completedEntry = finished;
      nextEntries = updateEntryInList(nextEntries, finished.id, () => finished);
      nextEvents = appendEvent(nextEvents, {
        sessionId,
        entryId: finished.id,
        actor,
        eventType: "COMPLETED",
        fromStatus: activeToFinish.status,
        toStatus: "COMPLETED",
        now,
      });
    }
  } else {
    // STAGING mode: max 1 IN_ROOM + max 1 CALLED
    if (currentCalled) {
      if (currentInRoom) {
        const finished: QueueEntry = {
          ...currentInRoom,
          status: "COMPLETED",
          completedAt: now,
          version: currentInRoom.version + 1,
          updatedAt: now,
        };
        completedEntry = finished;
        nextEntries = updateEntryInList(nextEntries, finished.id, () => finished);
        nextEvents = appendEvent(nextEvents, {
          sessionId,
          entryId: finished.id,
          actor,
          eventType: "COMPLETED",
          fromStatus: "IN_ROOM",
          toStatus: "COMPLETED",
          now,
        });
      }
      const promoted: QueueEntry = {
        ...currentCalled,
        status: "IN_ROOM",
        inRoomAt: now,
        version: currentCalled.version + 1,
        updatedAt: now,
      };
      nextEntries = updateEntryInList(nextEntries, promoted.id, () => promoted);
      nextEvents = appendEvent(nextEvents, {
        sessionId,
        entryId: promoted.id,
        actor,
        eventType: "IN_ROOM",
        fromStatus: "CALLED",
        toStatus: "IN_ROOM",
        now,
      });
    }
  }

  const picked = waiting[0];
  const calledEntry: QueueEntry = {
    ...picked,
    status: "CALLED",
    calledAt: now,
    version: picked.version + 1,
    updatedAt: now,
  };

  nextEntries = updateEntryInList(nextEntries, calledEntry.id, () => calledEntry);
  nextEvents = appendEvent(nextEvents, {
    sessionId,
    entryId: calledEntry.id,
    actor,
    eventType: "CALLED",
    fromStatus: "ARRIVED",
    toStatus: "CALLED",
    now,
  });

  const nextSessions = bumpSession(state.sessions, sessionId, (s) => ({
    ...s,
    stateVersion: s.stateVersion + 1,
    announcementSeq: s.announcementSeq + 1,
  }));

  return {
    state: {
      ...state,
      sessions: nextSessions,
      entries: nextEntries,
      events: nextEvents,
    },
    calledEntry,
    completedEntry,
  };
}

/** Directly call a specific ARRIVED patient (e.g., lab report interleave or emergency). */
export function callSpecificPatient(
  state: ClinicState,
  entryId: string,
  actor = "DOCTOR",
  now = new Date().toISOString()
): { state: ClinicState; calledEntry: QueueEntry } {
  const target = state.entries.find((e) => e.id === entryId);
  if (!target) {
    throw new QueueDomainError("ENTRY_NOT_FOUND", "Queue entry not found.");
  }
  const session = state.sessions.find((s) => s.id === target.sessionId);
  if (!session || session.status !== "OPEN") {
    throw new QueueDomainError("SESSION_NOT_OPEN", "Open the shift before calling patients.");
  }
  if (target.status !== "ARRIVED") {
    throw new QueueDomainError(
      "INVALID_TRANSITION",
      "Only an ARRIVED patient can be called directly."
    );
  }

  let nextEntries = state.entries;
  let nextEvents = state.events;
  const currentCalled = getCalledEntry(state, target.sessionId);
  const currentInRoom = getInRoomEntry(state, target.sessionId);

  if (state.chamber.flowMode === "FAST") {
    const activeToFinish = currentInRoom ?? currentCalled;
    if (activeToFinish) {
      nextEntries = updateEntryInList(nextEntries, activeToFinish.id, (e) => ({
        ...e,
        status: "COMPLETED",
        completedAt: now,
        version: e.version + 1,
        updatedAt: now,
      }));
      nextEvents = appendEvent(nextEvents, {
        sessionId: target.sessionId,
        entryId: activeToFinish.id,
        actor,
        eventType: "COMPLETED",
        fromStatus: activeToFinish.status,
        toStatus: "COMPLETED",
        now,
      });
    }
  } else if (currentCalled) {
    // In STAGING mode, return previously un-admitted CALLED entry back to ARRIVED or admit to IN_ROOM if empty
    if (!currentInRoom) {
      nextEntries = updateEntryInList(nextEntries, currentCalled.id, (e) => ({
        ...e,
        status: "IN_ROOM",
        inRoomAt: now,
        version: e.version + 1,
        updatedAt: now,
      }));
      nextEvents = appendEvent(nextEvents, {
        sessionId: target.sessionId,
        entryId: currentCalled.id,
        actor,
        eventType: "IN_ROOM",
        fromStatus: "CALLED",
        toStatus: "IN_ROOM",
        now,
      });
    } else {
      throw new QueueDomainError(
        "CALLED_SLOT_OCCUPIED",
        `Serial #${currentCalled.serialNumber} is already called. Admit or skip them first.`
      );
    }
  }

  const calledEntry: QueueEntry = {
    ...target,
    status: "CALLED",
    calledAt: now,
    version: target.version + 1,
    updatedAt: now,
  };

  nextEntries = updateEntryInList(nextEntries, calledEntry.id, () => calledEntry);
  nextEvents = appendEvent(nextEvents, {
    sessionId: target.sessionId,
    entryId: calledEntry.id,
    actor,
    eventType: "CALLED",
    fromStatus: "ARRIVED",
    toStatus: "CALLED",
    metadata: { directCall: true },
    now,
  });

  const nextSessions = bumpSession(state.sessions, target.sessionId, (s) => ({
    ...s,
    stateVersion: s.stateVersion + 1,
    announcementSeq: s.announcementSeq + 1,
  }));

  return {
    state: {
      ...state,
      sessions: nextSessions,
      entries: nextEntries,
      events: nextEvents,
    },
    calledEntry,
  };
}

export function recallPatient(
  state: ClinicState,
  entryId: string,
  actor = "DOCTOR",
  now = new Date().toISOString()
): { state: ClinicState; entry: QueueEntry } {
  const target = state.entries.find((e) => e.id === entryId);
  if (!target) {
    throw new QueueDomainError("ENTRY_NOT_FOUND", "Queue entry not found.");
  }
  if (target.status !== "CALLED") {
    throw new QueueDomainError("INVALID_TRANSITION", "Only a CALLED patient can be recalled.");
  }

  const updated: QueueEntry = {
    ...target,
    recallCount: target.recallCount + 1,
    calledAt: now,
    version: target.version + 1,
    updatedAt: now,
  };

  const nextSessions = bumpSession(state.sessions, target.sessionId, (s) => ({
    ...s,
    stateVersion: s.stateVersion + 1,
    announcementSeq: s.announcementSeq + 1,
  }));

  const nextEvents = appendEvent(state.events, {
    sessionId: target.sessionId,
    entryId: target.id,
    actor,
    eventType: "RECALLED",
    fromStatus: "CALLED",
    toStatus: "CALLED",
    metadata: { recallCount: updated.recallCount },
    now,
  });

  return {
    state: {
      ...state,
      sessions: nextSessions,
      entries: updateEntryInList(state.entries, target.id, () => updated),
      events: nextEvents,
    },
    entry: updated,
  };
}

function computeReinsertRank(
  state: ClinicState,
  entry: QueueEntry,
  overridePolicy?: ClinicSettings["skipReinsertPolicy"]
): { nextRank: number; rebalancedEntries: QueueEntry[] } {
  const policy = overridePolicy ?? state.clinic.skipReinsertPolicy;
  const offset = state.clinic.skipReinsertOffset;
  const session = state.sessions.find((s) => s.id === entry.sessionId);

  if (policy === "IMMEDIATE") {
    return { nextRank: entry.serialNumber * RANK_STEP, rebalancedEntries: state.entries };
  }

  if (policy === "END_OF_QUEUE") {
    const maxRank = state.entries
      .filter((e) => e.sessionId === entry.sessionId)
      .reduce((max, e) => Math.max(max, e.queueRank), (session?.lastSerialNumber ?? 0) * RANK_STEP);
    return { nextRank: maxRank + RANK_STEP, rebalancedEntries: state.entries };
  }

  // AFTER_N policy: insert after the N-th waiting patient of the same priority tier
  let sameTierWaiting = sortActiveQueue(
    state.entries.filter(
      (e) =>
        e.sessionId === entry.sessionId &&
        e.status === "ARRIVED" &&
        e.priority === entry.priority &&
        e.id !== entry.id
    )
  );

  if (sameTierWaiting.length === 0 || offset <= 0) {
    return { nextRank: entry.serialNumber * RANK_STEP, rebalancedEntries: state.entries };
  }

  if (sameTierWaiting.length <= offset) {
    const last = sameTierWaiting[sameTierWaiting.length - 1];
    return { nextRank: last.queueRank + RANK_STEP, rebalancedEntries: state.entries };
  }

  let before = sameTierWaiting[offset - 1];
  let after = sameTierWaiting[offset];
  let rebalancedEntries = state.entries;

  // Auto-rebalance if midpoint gap collapsed (< 2)
  if (after.queueRank - before.queueRank < 2) {
    const rankMap = new Map<string, number>();
    sameTierWaiting.forEach((w, idx) => {
      rankMap.set(w.id, (idx + 1) * RANK_STEP);
    });
    rebalancedEntries = state.entries.map((e) =>
      rankMap.has(e.id) ? { ...e, queueRank: rankMap.get(e.id)! } : e
    );
    sameTierWaiting = sortActiveQueue(
      rebalancedEntries.filter(
        (e) =>
          e.sessionId === entry.sessionId &&
          e.status === "ARRIVED" &&
          e.priority === entry.priority &&
          e.id !== entry.id
      )
    );
    before = sameTierWaiting[offset - 1];
    after = sameTierWaiting[offset];
  }

  const midpoint = Math.floor((before.queueRank + after.queueRank) / 2);
  return { nextRank: midpoint, rebalancedEntries };
}

export type EntryTransitionAction =
  | "CHECK_IN"
  | "ENTER_ROOM"
  | "SKIP"
  | "REINSERT"
  | "COMPLETE"
  | "CANCEL"
  | "UNDO";

export interface TransitionEntryOptions {
  actor?: string;
  expectedVersion?: number;
  reinsertPolicyOverride?: ClinicSettings["skipReinsertPolicy"];
  now?: string;
}

export function transitionEntry(
  state: ClinicState,
  entryId: string,
  action: EntryTransitionAction,
  options: TransitionEntryOptions = {}
): { state: ClinicState; entry: QueueEntry } {
  const now = options.now ?? new Date().toISOString();
  const actor = options.actor ?? "STAFF";
  const target = state.entries.find((e) => e.id === entryId);
  if (!target) {
    throw new QueueDomainError("ENTRY_NOT_FOUND", "Queue entry not found.");
  }

  if (options.expectedVersion !== undefined && target.version !== options.expectedVersion) {
    throw new QueueDomainError(
      "VERSION_CONFLICT",
      "This patient's status was just updated on another screen. Please retry."
    );
  }

  let workingEntries = state.entries;
  let nextEvents = state.events;
  let updated: QueueEntry;
  let eventType: QueueEventType;

  switch (action) {
    case "CHECK_IN": {
      if (target.status !== "BOOKED") {
        throw new QueueDomainError("INVALID_TRANSITION", "Only BOOKED patients can be checked in.");
      }
      updated = {
        ...target,
        status: "ARRIVED",
        arrivedAt: now,
        version: target.version + 1,
        updatedAt: now,
      };
      eventType = "ARRIVED";
      break;
    }

    case "ENTER_ROOM": {
      if (target.status !== "CALLED") {
        throw new QueueDomainError(
          "INVALID_TRANSITION",
          "Only a CALLED patient can enter the chamber."
        );
      }
      // Complete any existing IN_ROOM patient first to keep max-1 IN_ROOM invariant
      const existingInRoom = getInRoomEntry(state, target.sessionId);
      if (existingInRoom && existingInRoom.id !== target.id) {
        workingEntries = updateEntryInList(workingEntries, existingInRoom.id, (e) => ({
          ...e,
          status: "COMPLETED",
          completedAt: now,
          version: e.version + 1,
          updatedAt: now,
        }));
        nextEvents = appendEvent(nextEvents, {
          sessionId: target.sessionId,
          entryId: existingInRoom.id,
          actor,
          eventType: "COMPLETED",
          fromStatus: "IN_ROOM",
          toStatus: "COMPLETED",
          now,
        });
      }
      updated = {
        ...target,
        status: "IN_ROOM",
        inRoomAt: now,
        version: target.version + 1,
        updatedAt: now,
      };
      eventType = "IN_ROOM";
      break;
    }

    case "SKIP": {
      if (target.status !== "CALLED" && target.status !== "ARRIVED") {
        throw new QueueDomainError(
          "INVALID_TRANSITION",
          "Only CALLED or ARRIVED patients can be skipped."
        );
      }
      updated = {
        ...target,
        status: "SKIPPED",
        skippedAt: now,
        version: target.version + 1,
        updatedAt: now,
      };
      eventType = "SKIPPED";
      break;
    }

    case "REINSERT": {
      if (target.status !== "SKIPPED") {
        throw new QueueDomainError(
          "INVALID_TRANSITION",
          "Only SKIPPED patients can be re-inserted."
        );
      }
      const { nextRank, rebalancedEntries } = computeReinsertRank(
        state,
        target,
        options.reinsertPolicyOverride
      );
      workingEntries = rebalancedEntries;
      updated = {
        ...target,
        status: "ARRIVED",
        queueRank: nextRank,
        arrivedAt: target.arrivedAt ?? now,
        version: target.version + 1,
        updatedAt: now,
      };
      eventType = "REINSERTED";
      break;
    }

    case "COMPLETE": {
      if (target.status !== "CALLED" && target.status !== "IN_ROOM") {
        throw new QueueDomainError(
          "INVALID_TRANSITION",
          "Only a CALLED or IN_ROOM patient can be marked completed."
        );
      }
      updated = {
        ...target,
        status: "COMPLETED",
        completedAt: now,
        version: target.version + 1,
        updatedAt: now,
      };
      eventType = "COMPLETED";
      break;
    }

    case "CANCEL": {
      if (
        target.status !== "BOOKED" &&
        target.status !== "ARRIVED" &&
        target.status !== "SKIPPED"
      ) {
        throw new QueueDomainError(
          "INVALID_TRANSITION",
          "Cannot cancel a patient currently in consultation or already completed."
        );
      }
      updated = {
        ...target,
        status: "CANCELLED",
        version: target.version + 1,
        updatedAt: now,
      };
      eventType = "CANCELLED";
      break;
    }

    case "UNDO": {
      if (target.status === "CALLED") {
        updated = {
          ...target,
          status: "ARRIVED",
          calledAt: null,
          version: target.version + 1,
          updatedAt: now,
        };
      } else if (target.status === "IN_ROOM") {
        updated = {
          ...target,
          status: "ARRIVED",
          inRoomAt: null,
          version: target.version + 1,
          updatedAt: now,
        };
      } else if (target.status === "SKIPPED") {
        updated = {
          ...target,
          status: "ARRIVED",
          skippedAt: null,
          version: target.version + 1,
          updatedAt: now,
        };
      } else if (target.status === "COMPLETED") {
        const completedMs = target.completedAt ? new Date(target.completedAt).getTime() : 0;
        const nowMs = new Date(now).getTime();
        if (completedMs > 0 && nowMs - completedMs > UNDO_WINDOW_MS) {
          throw new QueueDomainError(
            "UNDO_EXPIRED",
            "Undo window (5 minutes) has expired for this completed visit."
          );
        }
        const existingInRoom = getInRoomEntry(state, target.sessionId);
        const existingCalled = getCalledEntry(state, target.sessionId);
        const restoredStatus: QueueStatus =
          !existingInRoom && state.chamber.flowMode === "STAGING"
            ? "IN_ROOM"
            : !existingCalled
            ? "CALLED"
            : "ARRIVED";
        updated = {
          ...target,
          status: restoredStatus,
          completedAt: null,
          version: target.version + 1,
          updatedAt: now,
        };
      } else {
        throw new QueueDomainError("INVALID_TRANSITION", "Nothing to undo for this entry.");
      }
      eventType = "UNDONE";
      break;
    }
  }

  workingEntries = updateEntryInList(workingEntries, target.id, () => updated);
  nextEvents = appendEvent(nextEvents, {
    sessionId: target.sessionId,
    entryId: target.id,
    actor,
    eventType,
    fromStatus: target.status,
    toStatus: updated.status,
    now,
  });

  const nextSessions = bumpSession(state.sessions, target.sessionId, (s) => ({
    ...s,
    stateVersion: s.stateVersion + 1,
  }));

  return {
    state: {
      ...state,
      sessions: nextSessions,
      entries: workingEntries,
      events: nextEvents,
    },
    entry: updated,
  };
}

export function updateEntryPriority(
  state: ClinicState,
  entryId: string,
  priority: Priority,
  actor = "STAFF",
  now = new Date().toISOString()
): ClinicState {
  const target = state.entries.find((e) => e.id === entryId);
  if (!target) {
    throw new QueueDomainError("ENTRY_NOT_FOUND", "Queue entry not found.");
  }

  const nextEntries = updateEntryInList(state.entries, entryId, (e) => ({
    ...e,
    priority,
    version: e.version + 1,
    updatedAt: now,
  }));

  const nextSessions = bumpSession(state.sessions, target.sessionId, (s) => ({
    ...s,
    stateVersion: s.stateVersion + 1,
  }));

  const nextEvents = appendEvent(state.events, {
    sessionId: target.sessionId,
    entryId,
    actor,
    eventType: "PRIORITY_CHANGED",
    fromStatus: target.status,
    toStatus: target.status,
    metadata: { from: target.priority, to: priority },
    now,
  });

  return {
    ...state,
    sessions: nextSessions,
    entries: nextEntries,
    events: nextEvents,
  };
}

export interface UpdateBillingInput {
  feeAmount?: number;
  paymentStatus?: PaymentStatus;
  paymentMethod?: PaymentMethod | null;
}

export function updateEntryBilling(
  state: ClinicState,
  entryId: string,
  billing: UpdateBillingInput,
  actor = "STAFF",
  now = new Date().toISOString()
): ClinicState {
  const target = state.entries.find((e) => e.id === entryId);
  if (!target) {
    throw new QueueDomainError("ENTRY_NOT_FOUND", "Queue entry not found.");
  }

  const feeAmount =
    billing.feeAmount !== undefined ? Math.max(0, billing.feeAmount) : target.feeAmount;
  const paymentStatus = billing.paymentStatus ?? target.paymentStatus;
  const paymentMethod =
    paymentStatus === "PAID"
      ? billing.paymentMethod ?? target.paymentMethod ?? "CASH"
      : billing.paymentMethod ?? null;

  const nextEntries = updateEntryInList(state.entries, entryId, (e) => ({
    ...e,
    feeAmount,
    paymentStatus,
    paymentMethod,
    paidAt: paymentStatus === "PAID" ? e.paidAt ?? now : null,
    version: e.version + 1,
    updatedAt: now,
  }));

  const nextEvents = appendEvent(state.events, {
    sessionId: target.sessionId,
    entryId,
    actor,
    eventType: "PAYMENT_UPDATED",
    fromStatus: target.status,
    toStatus: target.status,
    metadata: { feeAmount, paymentStatus, paymentMethod },
    now,
  });

  return {
    ...state,
    entries: nextEntries,
    events: nextEvents,
  };
}

/** Rolling median of the last 10 completed visits (clamped 3–30 min, default 8 min). */
export function computeEstimatedMinutesPerPatient(entries: QueueEntry[]): number {
  const durations = entries
    .filter((e) => e.status === "COMPLETED" && e.completedAt && (e.inRoomAt || e.calledAt))
    .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
    .slice(0, 10)
    .map((e) => {
      const start = new Date(e.inRoomAt ?? e.calledAt!).getTime();
      const end = new Date(e.completedAt!).getTime();
      return (end - start) / 60_000;
    })
    .filter((mins) => Number.isFinite(mins) && mins >= 1 && mins <= 60)
    .sort((a, b) => a - b);

  if (durations.length < 2) return 8;
  const mid = Math.floor(durations.length / 2);
  const median =
    durations.length % 2 === 0
      ? (durations[mid - 1] + durations[mid]) / 2
      : durations[mid];
  return Math.max(3, Math.min(30, Math.round(median)));
}

export function computeShiftSummary(
  state: ClinicState,
  sessionId = state.activeSessionId
): ShiftSummary {
  const sessionEntries = getSessionEntries(state, sessionId);

  const countsByStatus: Record<QueueStatus, number> = {
    BOOKED: 0,
    ARRIVED: 0,
    CALLED: 0,
    IN_ROOM: 0,
    SKIPPED: 0,
    COMPLETED: 0,
    CANCELLED: 0,
    NO_SHOW: 0,
  };

  const countsByVisitType: Record<VisitType, number> = {
    NEW: 0,
    FOLLOW_UP: 0,
    REPORT: 0,
  };

  let cash = 0;
  let mfs = 0;
  let card = 0;
  let other = 0;
  let unpaidAmount = 0;
  let waivedCount = 0;
  let refundedAmount = 0;

  for (const e of sessionEntries) {
    countsByStatus[e.status] += 1;
    countsByVisitType[e.visitType] += 1;

    if (e.paymentStatus === "PAID") {
      if (e.paymentMethod === "CASH") cash += e.feeAmount;
      else if (e.paymentMethod === "MFS") mfs += e.feeAmount;
      else if (e.paymentMethod === "CARD") card += e.feeAmount;
      else other += e.feeAmount;
    } else if (e.paymentStatus === "UNPAID" && e.status !== "CANCELLED" && e.status !== "NO_SHOW") {
      unpaidAmount += e.feeAmount;
    } else if (e.paymentStatus === "WAIVED") {
      waivedCount += 1;
    } else if (e.paymentStatus === "REFUNDED") {
      refundedAmount += e.feeAmount;
    }
  }

  return {
    sessionId,
    totalEntries: sessionEntries.length,
    countsByStatus,
    countsByVisitType,
    revenue: {
      totalCollected: cash + mfs + card + other,
      cash,
      mfs,
      card,
      other,
      unpaidAmount,
      waivedCount,
      refundedAmount,
    },
    avgConsultMinutes: computeEstimatedMinutesPerPatient(sessionEntries),
  };
}
