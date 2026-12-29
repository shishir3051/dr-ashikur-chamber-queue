import { maskPatientName } from "./bd-utils";
import {
  computeEstimatedMinutesPerPatient,
  getActiveSession,
  getCalledEntry,
  getInRoomEntry,
  getSessionEntries,
  getWaitingEntries,
} from "./queue-engine";
import type { ClinicState, DisplayQueueItemDTO, DisplaySnapshotDTO, QueueEntry } from "./types";

function projectEntry(
  entry: QueueEntry,
  patientMap: Map<string, { fullName: string; fullNameBn?: string | null }>,
  state: ClinicState
): DisplayQueueItemDTO {
  const rec = patientMap.get(entry.patientId);
  const fullName = rec?.fullName ?? "";
  const fullNameBn = rec?.fullNameBn ?? fullName;
  return {
    entryId: entry.id,
    serialNumber: entry.serialNumber,
    displayName: maskPatientName(fullName, state.clinic.tvNameMasking),
    displayNameBn: maskPatientName(fullNameBn, state.clinic.tvNameMasking),
    visitType: entry.visitType,
    isEmergency: entry.priority === 2,
    status: entry.status as "ARRIVED" | "CALLED" | "IN_ROOM",
    calledAt: entry.calledAt,
    recallCount: entry.recallCount,
  };
}

/**
 * Builds the sanitized Waiting Room TV snapshot.
 * Deliberately strips patient phone numbers, fees, payment status, and clinical notes.
 */
export function buildDisplaySnapshot(
  state: ClinicState,
  now = new Date().toISOString()
): DisplaySnapshotDTO {
  const session = getActiveSession(state);
  const patientNameMap = new Map(
    state.patients.map((p) => [p.id, { fullName: p.fullName, fullNameBn: p.fullNameBn }])
  );

  if (!session) {
    return {
      stateVersion: 0,
      announcementSeq: 0,
      serverTime: now,
      clinic: {
        name: state.clinic.name,
        nameBn: state.clinic.nameBn,
        tvNameMasking: state.clinic.tvNameMasking,
      },
      chamber: {
        name: state.chamber.name,
        nameBn: state.chamber.nameBn,
        doctorName: state.chamber.doctorName,
        doctorNameBn: state.chamber.doctorNameBn,
        doctorSpecialty: state.chamber.doctorSpecialty,
        doctorSpecialtyBn: state.chamber.doctorSpecialtyBn,
        flowMode: state.chamber.flowMode,
        locale: state.display.locale,
      },
      session: null,
      nowServing: null,
      inRoom: null,
      upNext: [],
      waiting: [],
      waitingCount: 0,
      completedCount: 0,
    };
  }

  const allSessionEntries = getSessionEntries(state, session.id);
  const called = getCalledEntry(state, session.id);
  const inRoom = getInRoomEntry(state, session.id);
  const waiting = getWaitingEntries(state, session.id);

  // In FAST mode, Now Serving is whichever is CALLED or IN_ROOM.
  // In STAGING mode, nowServing is CALLED (calling to door) and inRoom is inside chamber.
  const nowServingEntry =
    state.chamber.flowMode === "FAST" ? called ?? inRoom : called;
  const inRoomEntry = state.chamber.flowMode === "STAGING" ? inRoom : null;

  const upNextEntries = waiting.slice(0, 2);
  const remainingWaiting = waiting.slice(2, 12);
  const completedCount = allSessionEntries.filter((e) => e.status === "COMPLETED").length;

  return {
    stateVersion: session.stateVersion,
    announcementSeq: session.announcementSeq,
    serverTime: now,
    clinic: {
      name: state.clinic.name,
      nameBn: state.clinic.nameBn,
      tvNameMasking: state.clinic.tvNameMasking,
    },
    chamber: {
      name: state.chamber.name,
      nameBn: state.chamber.nameBn,
      doctorName: state.chamber.doctorName,
      doctorNameBn: state.chamber.doctorNameBn,
      doctorSpecialty: state.chamber.doctorSpecialty,
      doctorSpecialtyBn: state.chamber.doctorSpecialtyBn,
      flowMode: state.chamber.flowMode,
      locale: state.display.locale,
    },
    session: {
      id: session.id,
      status: session.status,
      sessionDate: session.sessionDate,
      shiftName: session.shiftName,
      shiftNameBn: session.shiftNameBn,
      scheduledStartAt: session.scheduledStartAt,
      pauseReason: session.pauseReason,
      pauseReasonBn: session.pauseReasonBn,
      pauseResumeAt: session.pauseResumeAt,
      estimatedMinutesPerPatient: computeEstimatedMinutesPerPatient(allSessionEntries),
    },
    nowServing: nowServingEntry ? projectEntry(nowServingEntry, patientNameMap, state) : null,
    inRoom: inRoomEntry ? projectEntry(inRoomEntry, patientNameMap, state) : null,
    upNext: upNextEntries.map((e) => projectEntry(e, patientNameMap, state)),
    waiting: remainingWaiting.map((e) => projectEntry(e, patientNameMap, state)),
    waitingCount: waiting.length,
    completedCount,
  };
}
