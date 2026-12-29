import { describe, expect, it } from "vitest";
import {
  formatBdPhoneLocal,
  isValidBdPhone,
  maskPatientName,
  normalizeBdPhone,
  toBanglaDigits,
} from "../bd-utils";
import {
  QueueDomainError,
  callNextPatient,
  callSpecificPatient,
  computeShiftSummary,
  createPatient,
  createSession,
  enqueuePatient,
  findPatientsByPhone,
  getCalledEntry,
  getInRoomEntry,
  getWaitingEntries,
  recallPatient,
  transitionEntry,
  transitionSession,
  updateEntryBilling,
  updateEntryPriority,
} from "../queue-engine";
import { createSeedState } from "../seed";
import { buildDisplaySnapshot } from "../snapshot";

describe("BD Phone, Numeral, and Privacy Masking Utilities", () => {
  it("normalizes English and Bangla BD phone formats into +8801XXXXXXXXX", () => {
    expect(normalizeBdPhone("01712-345678")).toBe("+8801712345678");
    expect(normalizeBdPhone("8801819876543")).toBe("+8801819876543");
    expect(normalizeBdPhone("+880 1912 345 001")).toBe("+8801912345001");
    expect(normalizeBdPhone("০১৭১১-২৩৪৫৬৭")).toBe("+8801711234567");
    expect(isValidBdPhone("01712345678")).toBe(true);
    expect(isValidBdPhone("01212345678")).toBe(false); // Invalid BD operator prefix
    expect(formatBdPhoneLocal("+8801712345678", "en")).toBe("01712-345678");
    expect(formatBdPhoneLocal("+8801712345678", "bn")).toBe("০১৭১২-৩৪৫৬৭৮");
    expect(toBanglaDigits(140)).toBe("১৪০");
  });

  it("masks patient names while preserving honorifics like Md. and Mst.", () => {
    expect(maskPatientName("Md. Kamrul Hasan", "MASKED")).toBe("Md. K***");
    expect(maskPatientName("Mst. Rahima Khatun", "MASKED")).toBe("Mst. R***");
    expect(maskPatientName("Farzana Yasmin", "MASKED")).toBe("F*** Y.");
    expect(maskPatientName("Md. Kamrul Hasan", "FIRST_NAME")).toBe("Md. Kamrul");
    expect(maskPatientName("Md. Kamrul Hasan", "SERIAL_ONLY")).toBeNull();
    expect(maskPatientName("Md. Kamrul Hasan", "FULL")).toBe("Md. Kamrul Hasan");
  });
});

describe("Queue Engine — Shared Family Phone, Idempotency & Invariants", () => {
  it("allows multiple family members under the same phone number and returns all on lookup", () => {
    let state = createSeedState();
    const res = createPatient(state, {
      phone: "01711-234567", // Already used by Kamrul & Nasrin
      fullName: "Ayan Hasan",
      age: 7,
      gender: "MALE",
    });
    state = res.state;

    const matches = findPatientsByPhone(state, "01711234567");
    expect(matches.map((m) => m.patient.fullName)).toContain("Md. Kamrul Hasan");
    expect(matches.map((m) => m.patient.fullName)).toContain("Nasrin Akter");
    expect(matches.map((m) => m.patient.fullName)).toContain("Ayan Hasan");
    expect(matches).toHaveLength(3);
  });

  it("enforces idempotency key and blocks accidental duplicate active check-in", () => {
    const base = createSeedState();
    const { state: s1, patient } = createPatient(base, {
      phone: "01799001122",
      fullName: "Rashedul Islam",
      age: 34,
    });

    const first = enqueuePatient(s1, {
      patientId: patient.id,
      visitType: "NEW",
      idempotencyKey: "req-abc-123",
    });
    expect(first.deduplicated).toBe(false);
    expect(first.entry.serialNumber).toBe(11);

    // Retry with same idempotency key returns same serial without incrementing
    const retry = enqueuePatient(first.state, {
      patientId: patient.id,
      visitType: "NEW",
      idempotencyKey: "req-abc-123",
    });
    expect(retry.deduplicated).toBe(true);
    expect(retry.entry.serialNumber).toBe(11);
    expect(retry.state.sessions[0].lastSerialNumber).toBe(11);

    // Different request for same already-active patient is rejected
    expect(() =>
      enqueuePatient(first.state, {
        patientId: patient.id,
        visitType: "NEW",
        idempotencyKey: "req-different-456",
      })
    ).toThrow(QueueDomainError);
  });

  it("respects Fast Mode 1-click Call Next (auto-completes current, honors Silent Priority, bumps announcementSeq)", () => {
    const state = createSeedState();
    // Seed has Serial #4 CALLED, Serial #6 ARRIVED with priority=1, Serial #5 ARRIVED priority=0
    const beforeSeq = state.sessions[0].announcementSeq;
    const { state: next, calledEntry, completedEntry } = callNextPatient(state);

    expect(completedEntry?.serialNumber).toBe(4);
    expect(completedEntry?.status).toBe("COMPLETED");
    expect(calledEntry?.serialNumber).toBe(6); // Silent priority beats Serial #5
    expect(calledEntry?.status).toBe("CALLED");
    expect(next.sessions[0].announcementSeq).toBe(beforeSeq + 1);
  });

  it("respects Staging Mode (1 IN_ROOM + 1 CALLED simultaneously)", () => {
    const base = createSeedState();
    const stagingState = {
      ...base,
      chamber: { ...base.chamber, flowMode: "STAGING" as const },
    };

    // Serial #4 is currently CALLED; calling next promotes #4 to IN_ROOM and calls #6
    const step1 = callNextPatient(stagingState);
    expect(getInRoomEntry(step1.state)?.serialNumber).toBe(4);
    expect(getCalledEntry(step1.state)?.serialNumber).toBe(6);

    // Calling next again completes #4, promotes #6 to IN_ROOM, and calls #5
    const step2 = callNextPatient(step1.state);
    expect(step2.completedEntry?.serialNumber).toBe(4);
    expect(getInRoomEntry(step2.state)?.serialNumber).toBe(6);
    expect(getCalledEntry(step2.state)?.serialNumber).toBe(5);
  });

  it("keeps serial_number immutable and inserts skipped patients AFTER_N via midpoint queueRank", () => {
    const state = createSeedState();
    // Seed waiting order (priority 0): #5 (rank 5000), #7 (rank 7000), #8 (rank 8000)
    // Plus #6 has priority 1.
    // Serial #3 is SKIPPED with priority 0. Policy is AFTER_N (offset = 2).
    const { state: reinserted, entry } = transitionEntry(state, "qe_3", "REINSERT");

    expect(entry.serialNumber).toBe(3); // Immutable!
    expect(entry.status).toBe("ARRIVED");
    expect(entry.queueRank).toBe(7500); // Midpoint between #7 (7000) and #8 (8000)

    const waitingOrder = getWaitingEntries(reinserted).map((e) => e.serialNumber);
    // #6 (priority 1), then #5 (5000), #7 (7000), #3 (7500), #8 (8000)
    expect(waitingOrder).toEqual([6, 5, 7, 3, 8]);
  });

  it("increments announcementSeq on Recall and prevents stale version conflicts", () => {
    const state = createSeedState();
    const beforeSeq = state.sessions[0].announcementSeq;
    const { state: s1, entry } = recallPatient(state, "qe_4");
    expect(entry.recallCount).toBe(1);
    expect(s1.sessions[0].announcementSeq).toBe(beforeSeq + 1);

    // Passing stale expectedVersion throws VERSION_CONFLICT
    expect(() =>
      transitionEntry(s1, "qe_4", "SKIP", { expectedVersion: 1 })
    ).toThrow(QueueDomainError);
  });

  it("handles Prayer Break pause/resume, session close NO_SHOW sweep, and shift financial summary", () => {
    let state = createSeedState();
    state = transitionSession(state, state.activeSessionId, {
      type: "PAUSE",
      reasonEn: "Maghrib Prayer Break",
      reasonBn: "মাগরিবের নামাজের বিরতি",
      durationMinutes: 10,
    });
    expect(state.sessions[0].status).toBe("PAUSED");
    expect(() => callNextPatient(state)).toThrow(QueueDomainError);

    state = transitionSession(state, state.activeSessionId, { type: "RESUME" });
    expect(state.sessions[0].status).toBe("OPEN");

    // Update payment and check summary
    state = updateEntryBilling(state, "qe_8", {
      paymentStatus: "PAID",
      paymentMethod: "MFS",
      feeAmount: 1000,
    });
    state = updateEntryPriority(state, "qe_7", 2);
    const direct = callSpecificPatient(state, "qe_7");
    expect(direct.calledEntry.serialNumber).toBe(7);

    // Close shift -> remaining BOOKED (#9, #10) become NO_SHOW
    const closed = transitionSession(direct.state, direct.state.activeSessionId, { type: "CLOSE" });
    const summary = computeShiftSummary(closed);
    expect(summary.countsByStatus.NO_SHOW).toBe(2);
    expect(summary.revenue.cash).toBe(3700);
    expect(summary.revenue.mfs).toBe(2700);
    expect(summary.revenue.waivedCount).toBe(1);

    // New shift starts serials cleanly back at 1
    const nextShift = createSession(closed, {
      sessionDate: "2026-12-29",
      shiftName: "Morning Shift",
      shiftNameBn: "সকালের শিফট",
      initialStatus: "SCHEDULED",
    });
    expect(nextShift.session.lastSerialNumber).toBe(0);
    expect(nextShift.session.status).toBe("SCHEDULED");
  });

  it("strips phone numbers, fees, and notes from the TV DisplaySnapshotDTO", () => {
    const state = createSeedState();
    const snapshot = buildDisplaySnapshot(state);
    const serialized = JSON.stringify(snapshot);

    expect(snapshot.nowServing?.serialNumber).toBe(4);
    expect(snapshot.upNext[0]?.serialNumber).toBe(6); // Priority patient shown up next
    expect(snapshot.upNext[0]?.isEmergency).toBe(false); // Silent priority is NOT shown as emergency
    expect(serialized).not.toContain("01711");
    expect(serialized).not.toContain("+880");
    expect(serialized).not.toContain("feeAmount");
    expect(serialized).not.toContain("paymentStatus");
    expect(serialized).not.toContain("Hypertension");
  });
});
