"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  Clock,
  Coffee,
  Play,
  Plus,
  Printer,
  RotateCcw,
  Search,
  SkipForward,
  Square,
  UserCheck,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { AppNav } from "@/components/AppNav";
import {
  PaymentBadge,
  PriorityBadge,
  QueueStatusBadge,
  VisitTypeBadge,
} from "@/components/StatusBadge";
import { ThermalSlipModal } from "@/components/ThermalSlipModal";
import {
  computeAge,
  formatBdPhoneLocal,
  formatBdt,
  formatNumberLocale,
  formatSerial,
  formatTimeClock,
  isValidBdPhone,
  normalizeBdPhone,
} from "@/core/bd-utils";
import {
  findPatientsByPhone,
  getActiveSession,
  getCalledEntry,
  getInRoomEntry,
  getSessionEntries,
  getWaitingEntries,
} from "@/core/queue-engine";
import {
  BD_BREAK_PRESETS,
  type Gender,
  type Patient,
  type PaymentMethod,
  type PaymentStatus,
  type Priority,
  type QueueEntry,
  type VisitType,
} from "@/core/types";
import { getGenderLabel, getPatientName, getPatientNotes } from "@/lib/i18n";
import { useClinicStore } from "@/store/clinic-store";

type QueueTab = "ACTIVE" | "BOOKED" | "SKIPPED" | "DONE";

export default function ReceptionPage() {
  const {
    state,
    snapshot,
    summary,
    createPatient,
    enqueuePatient,
    callNext,
    recall,
    transition,
    setPriority,
    updateBilling,
    updateSessionLifecycle,
    startNewSession,
  } = useClinicStore();

  const locale = state.display.locale;
  const bn = locale === "bn";
  const session = getActiveSession(state);
  const patientMap = useMemo(
    () => new Map(state.patients.map((p) => [p.id, p])),
    [state.patients]
  );

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [creatingNew, setCreatingNew] = useState(false);
  const [newPhone, setNewPhone] = useState("");
  const [newName, setNewName] = useState("");
  const [newAge, setNewAge] = useState("");
  const [newGender, setNewGender] = useState<Gender>("MALE");
  const [newNotes, setNewNotes] = useState("");

  const [visitType, setVisitType] = useState<VisitType>("NEW");
  const [initialStatus, setInitialStatus] = useState<"ARRIVED" | "BOOKED">("ARRIVED");
  const [priority, setEntryPriority] = useState<Priority>(0);
  const [feeAmount, setFeeAmount] = useState<number>(state.chamber.defaultFeeNew);
  const [paymentChoice, setPaymentChoice] = useState<"CASH" | "MFS" | "UNPAID" | "WAIVED">("CASH");

  const [activeTab, setActiveTab] = useState<QueueTab>("ACTIVE");
  const [slipEntry, setSlipEntry] = useState<QueueEntry | null>(null);
  const [showBreakModal, setShowBreakModal] = useState(false);
  const [showSettlementModal, setShowSettlementModal] = useState(false);
  const [showNewShiftModal, setShowNewShiftModal] = useState(false);
  const [newShiftName, setNewShiftName] = useState<"MORNING" | "EVENING">("EVENING");
  const [newShiftStatus, setNewShiftStatus] = useState<"OPEN" | "SCHEDULED">("OPEN");
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((prev) => (prev === msg ? null : prev)), 3500);
  };

  const lookupMatches = useMemo(
    () => findPatientsByPhone(state, searchQuery),
    [state, searchQuery]
  );

  const allSessionEntries = useMemo(
    () => (session ? getSessionEntries(state, session.id) : []),
    [state, session]
  );
  const waitingEntries = useMemo(
    () => (session ? getWaitingEntries(state, session.id) : []),
    [state, session]
  );
  const calledEntry = session ? getCalledEntry(state, session.id) : null;
  const inRoomEntry = session ? getInRoomEntry(state, session.id) : null;

  const bookedEntries = useMemo(
    () =>
      allSessionEntries
        .filter((e) => e.status === "BOOKED")
        .sort((a, b) => a.serialNumber - b.serialNumber),
    [allSessionEntries]
  );
  const skippedEntries = useMemo(
    () =>
      allSessionEntries
        .filter((e) => e.status === "SKIPPED")
        .sort((a, b) => a.serialNumber - b.serialNumber),
    [allSessionEntries]
  );
  const doneEntries = useMemo(
    () =>
      allSessionEntries
        .filter((e) => e.status === "COMPLETED" || e.status === "CANCELLED" || e.status === "NO_SHOW")
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [allSessionEntries]
  );

  const handleVisitTypeSelect = (vt: VisitType) => {
    setVisitType(vt);
    const defFee =
      vt === "NEW"
        ? state.chamber.defaultFeeNew
        : vt === "FOLLOW_UP"
        ? state.chamber.defaultFeeFollowUp
        : state.chamber.defaultFeeReport;
    setFeeAmount(defFee);
    if (defFee === 0) {
      setPaymentChoice("WAIVED");
    } else if (paymentChoice === "WAIVED") {
      setPaymentChoice("CASH");
    }
  };

  const startAddNewProfile = (prefillPhone?: string) => {
    setSelectedPatient(null);
    setCreatingNew(true);
    setNewPhone(prefillPhone ?? (searchQuery.replace(/\D/g, "").length >= 3 ? searchQuery : ""));
    setNewName("");
    setNewAge("");
    setNewNotes("");
  };

  const handleIssueSerial = (e: React.FormEvent, openSlipAfter = false) => {
    e.preventDefault();
    let targetPatient = selectedPatient;

    if (!targetPatient) {
      const phoneToUse = creatingNew ? newPhone : searchQuery;
      const created = createPatient({
        phone: phoneToUse,
        fullName: newName,
        age: newAge ? Number(newAge) : null,
        gender: newGender,
        notes: newNotes,
      });
      if (!created) return;
      targetPatient = created;
    }

    const paymentStatus: PaymentStatus =
      paymentChoice === "CASH" || paymentChoice === "MFS"
        ? "PAID"
        : paymentChoice === "WAIVED"
        ? "WAIVED"
        : "UNPAID";
    const paymentMethod: PaymentMethod | null =
      paymentChoice === "CASH" ? "CASH" : paymentChoice === "MFS" ? "MFS" : null;

    const entry = enqueuePatient({
      patientId: targetPatient.id,
      visitType,
      priority,
      initialStatus,
      feeAmount: paymentStatus === "WAIVED" ? 0 : feeAmount,
      paymentStatus,
      paymentMethod,
      idempotencyKey: `ui_${targetPatient.id}_${Date.now()}`,
      actor: "STAFF",
    });

    if (!entry) return;

    const pName = getPatientName(targetPatient, locale);
    showToast(
      bn
        ? `${pName}-এর সিরিয়াল #${formatSerial(entry.serialNumber, "bn")} ইস্যু হয়েছে`
        : `Issued Serial #${formatSerial(entry.serialNumber, "en")} for ${pName}`
    );
    setSelectedPatient(null);
    setCreatingNew(false);
    setSearchQuery("");
    setNewPhone("");
    setNewName("");
    setNewAge("");
    setNewNotes("");
    setEntryPriority(0);
    setInitialStatus("ARRIVED");
    handleVisitTypeSelect("NEW");

    if (openSlipAfter) {
      setSlipEntry(entry);
    }
  };

  const activeRows = useMemo(() => {
    const list: QueueEntry[] = [];
    if (inRoomEntry) list.push(inRoomEntry);
    if (calledEntry && calledEntry.id !== inRoomEntry?.id) list.push(calledEntry);
    return [...list, ...waitingEntries];
  }, [inRoomEntry, calledEntry, waitingEntries]);

  const currentTabEntries =
    activeTab === "ACTIVE"
      ? activeRows
      : activeTab === "BOOKED"
      ? bookedEntries
      : activeTab === "SKIPPED"
      ? skippedEntries
      : doneEntries;

  const slipPatient = slipEntry ? patientMap.get(slipEntry.patientId) ?? null : null;
  const slipWaitingAhead = slipEntry
    ? waitingEntries.findIndex((e) => e.id === slipEntry.id)
    : 0;

  return (
    <div className="min-h-screen bg-[#f7f9fc]">
      <AppNav />

      {toast && (
        <div className="fixed top-24 right-5 z-50 rounded-full bg-[#143661] px-5 py-2.5 text-sm font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6">
        {/* Clean Editorial KPI Strip */}
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-5">
          <div className="editorial-card rounded-2xl p-4">
            <div className="text-xs font-semibold text-[#1a8a9d]">
              {bn ? "এখন চলছে" : "Now Serving"}
            </div>
            <div className="mt-1.5 flex items-baseline justify-between">
              <span className="font-editorial text-3xl font-bold text-[#143661] tabular-nums">
                {snapshot.nowServing
                  ? formatSerial(snapshot.nowServing.serialNumber, locale)
                  : "—"}
              </span>
              <span className="text-xs text-[#60738e]">
                ~{formatNumberLocale(summary.avgConsultMinutes, locale)}{" "}
                {bn ? "মি." : "m"}
              </span>
            </div>
          </div>

          <div className="editorial-card rounded-2xl p-4">
            <div className="text-xs font-semibold text-[#1a8a9d]">
              {bn ? "অপেক্ষমাণ" : "Waiting"}
            </div>
            <div className="font-editorial mt-1.5 text-3xl font-bold text-[#0f1d32] tabular-nums">
              {formatNumberLocale(summary.countsByStatus.ARRIVED, locale)}
            </div>
          </div>

          <div className="editorial-card rounded-2xl p-4">
            <div className="text-xs font-semibold text-[#1a8a9d]">
              {bn ? "ফোনে বুকড" : "Booked"}
            </div>
            <div className="font-editorial mt-1.5 text-3xl font-bold text-[#0f1d32] tabular-nums">
              {formatNumberLocale(summary.countsByStatus.BOOKED, locale)}
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowSettlementModal(true)}
            className="editorial-card editorial-card-hover col-span-2 rounded-2xl p-4 text-left"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1a8a9d]">
                <Wallet className="h-3.5 w-3.5" />
                {bn ? "শিফটের মোট আদায় · হিসাব দেখুন" : "Shift Collection · View Report"}
              </span>
              <span className="rounded-full bg-[#fef7e6] px-2.5 py-0.5 text-[11px] font-semibold text-[#9a6310]">
                {bn ? "বকেয়া:" : "Due:"} {formatBdt(summary.revenue.unpaidAmount, locale)}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-baseline gap-x-4 gap-y-1">
              <span className="font-editorial text-2xl font-bold text-[#0f1d32] tabular-nums">
                {formatBdt(summary.revenue.totalCollected, locale)}
              </span>
              <span className="text-xs text-[#60738e]">
                {bn ? "নগদ" : "Cash"} {formatBdt(summary.revenue.cash, locale)} ·{" "}
                {bn ? "বিকাশ" : "bKash"} {formatBdt(summary.revenue.mfs, locale)} ·{" "}
                {formatNumberLocale(summary.revenue.waivedCount, locale)}{" "}
                {bn ? "ফ্রি" : "Free"}
              </span>
            </div>
          </button>
        </section>

        {/* Subtle Navy Assistant Proxy Calling Strip */}
        {state.clinic.proxyDoctorControlsEnabled && session && (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#143661] px-5 py-3.5 text-white shadow-sm">
            <div className="flex items-center gap-3 text-sm">
              <span className="rounded-full bg-white/15 px-3 py-0.5 text-xs font-semibold text-sky-100">
                {bn ? "সহকারী কন্ট্রোল" : "Assistant Control"}
              </span>
              {calledEntry ? (
                <span>
                  {bn ? "এখন চলছে:" : "Serving:"}{" "}
                  <strong className="text-sky-200 tabular-nums">
                    #{formatSerial(calledEntry.serialNumber, locale)}
                  </strong>{" "}
                  · {getPatientName(patientMap.get(calledEntry.patientId), locale)}
                </span>
              ) : (
                <span className="text-sky-100/80">
                  {bn ? "এখনো কোনো সিরিয়াল ডাকা হয়নি" : "No serial currently called"}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={session.status !== "OPEN" || waitingEntries.length === 0}
                onClick={() => {
                  const res = callNext("STAFF_PROXY");
                  if (res?.called) {
                    showToast(
                      bn
                        ? `সিরিয়াল #${formatSerial(res.called.serialNumber, "bn")} ডাকা হয়েছে`
                        : `Called Serial #${formatSerial(res.called.serialNumber, "en")}`
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-1.5 text-xs font-bold text-[#143661] transition hover:bg-sky-50 disabled:opacity-40"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                {bn ? "পরবর্তী রোগী ডাকুন" : "Call Next"}
              </button>
              <button
                type="button"
                disabled={!calledEntry}
                onClick={() => {
                  if (calledEntry) {
                    recall(calledEntry.id, "STAFF_PROXY");
                    showToast(
                      bn
                        ? `সিরিয়াল #${formatSerial(calledEntry.serialNumber, "bn")} পুনরায় ডাকা হয়েছে`
                        : `Recalled #${formatSerial(calledEntry.serialNumber, "en")}`
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20 disabled:opacity-40"
              >
                <BellRing className="h-3.5 w-3.5" />
                {bn ? "পুনরায় বেল" : "Recall"}
              </button>
              <button
                type="button"
                disabled={!calledEntry}
                onClick={() => {
                  if (calledEntry) {
                    transition(calledEntry.id, "SKIP", { actor: "STAFF_PROXY" });
                    showToast(
                      bn
                        ? `সিরিয়াল #${formatSerial(calledEntry.serialNumber, "bn")} অনুপস্থিত তালিকায়`
                        : `Skipped #${formatSerial(calledEntry.serialNumber, "en")}`
                    );
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-3.5 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-white/10 disabled:opacity-40"
              >
                <SkipForward className="h-3.5 w-3.5" />
                {bn ? "অনুপস্থিত" : "Skip"}
              </button>
            </div>
          </section>
        )}

        {/* Main 2-Column Workspace */}
        <div className="grid gap-6 lg:grid-cols-12">
          {/* LEFT: Intake & Family Phone Lookup */}
          <section className="lg:col-span-5">
            <div className="editorial-card rounded-2xl p-6">
              <div className="mb-5 flex items-center justify-between">
                <div>
                  <div className="text-xs font-semibold text-[#1a8a9d]">
                    {bn ? "রোগী নিবন্ধন" : "PATIENT INTAKE"}
                  </div>
                  <h2 className="font-editorial mt-0.5 flex items-center gap-2 text-xl font-bold text-[#0f1d32]">
                    <UserPlus className="h-5 w-5 text-[#143661]" />
                    {bn ? "নতুন সিরিয়াল দিন" : "Issue Serial"}
                  </h2>
                </div>
                <span className="rounded-full bg-[#e5effb] px-3 py-1 text-xs font-bold text-[#143661] tabular-nums">
                  {bn ? "পরবর্তী" : "Next"} #{formatSerial((session?.lastSerialNumber ?? 0) + 1, locale)}
                </span>
              </div>

              {/* Phone Search */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#3a4d68]">
                  {bn ? "১. মোবাইল নম্বর বা নাম দিয়ে খুঁজুন" : "1. Lookup by Phone or Name"}
                </label>
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#60738e]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      if (selectedPatient) setSelectedPatient(null);
                    }}
                    placeholder={
                      bn ? "০১৭১১-২৩৪৫৬৭ অথবা রোগীর নাম..." : "01711-234567 or patient name..."
                    }
                    className="w-full rounded-xl border border-[#dce4ee] bg-[#f7f9fc] py-2.5 pr-3.5 pl-10 text-sm text-[#0f1d32] placeholder:text-[#60738e]/70 focus:border-[#143661] focus:bg-white focus:outline-none"
                  />
                </div>
                <p className="text-[11px] text-[#60738e]">
                  {bn ? "একই নম্বরে পরিবারের সদস্য দেখতে লিখুন " : "Try "}
                  <button
                    type="button"
                    onClick={() => setSearchQuery("01711")}
                    className="font-semibold text-[#143661] underline"
                  >
                    {bn ? "০১৭১১" : "01711"}
                  </button>
                </p>
              </div>

              {/* Matching Family Profiles */}
              {searchQuery.trim().length >= 2 && !selectedPatient && !creatingNew && (
                <div className="mt-3 space-y-2 rounded-2xl border border-[#dce4ee] bg-[#f7f9fc] p-3.5">
                  <div className="flex items-center justify-between text-xs font-semibold text-[#143661]">
                    <span>
                      {bn
                        ? `মিলে যাওয়া প্রোফাইল (${formatNumberLocale(lookupMatches.length, locale)})`
                        : `Matching Profiles (${lookupMatches.length})`}
                    </span>
                    <button
                      type="button"
                      onClick={() => startAddNewProfile()}
                      className="inline-flex items-center gap-1 rounded-full bg-[#143661] px-3 py-1 text-[11px] font-semibold text-white hover:bg-[#0d2647]"
                    >
                      <Plus className="h-3 w-3" />
                      {lookupMatches.length > 0
                        ? bn
                          ? "পরিবারের সদস্য যোগ"
                          : "Add Family Member"
                        : bn
                        ? "নতুন রোগী"
                        : "New Patient"}
                    </button>
                  </div>

                  {lookupMatches.length === 0 ? (
                    <p className="py-1 text-xs text-[#60738e]">
                      {bn
                        ? "পুরনো কোনো রেকর্ড নেই। নতুন রোগী বাটনে ক্লিক করুন।"
                        : "No returning patient found. Click New Patient."}
                    </p>
                  ) : (
                    <div className="max-h-44 space-y-1.5 overflow-y-auto">
                      {lookupMatches.map((m) => {
                        const age = computeAge(m.patient.birthYear);
                        return (
                          <button
                            key={m.patient.id}
                            type="button"
                            onClick={() => {
                              setSelectedPatient(m.patient);
                              setCreatingNew(false);
                            }}
                            className="flex w-full items-center justify-between rounded-xl border border-[#dce4ee] bg-white px-3.5 py-2.5 text-left transition hover:border-[#143661]"
                          >
                            <div>
                              <div className="text-sm font-bold text-[#0f1d32]">
                                {getPatientName(m.patient, locale)}
                              </div>
                              <div className="text-[11px] text-[#60738e]">
                                {formatBdPhoneLocal(m.patient.phoneNormalized, locale)}
                                {age !== null
                                  ? ` · ${formatNumberLocale(age, locale)} ${bn ? "বছর" : "y"}`
                                  : ""}
                                {m.patient.gender
                                  ? ` · ${getGenderLabel(m.patient.gender, locale)}`
                                  : ""}
                              </div>
                            </div>
                            <span className="rounded-full bg-[#eef4fa] px-2.5 py-0.5 text-[11px] font-semibold text-[#143661]">
                              {formatNumberLocale(m.totalVisits, locale)}{" "}
                              {bn ? "ভিজিট" : `visit${m.totalVisits === 1 ? "" : "s"}`}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {!selectedPatient && !creatingNew && searchQuery.trim().length < 2 && (
                <button
                  type="button"
                  onClick={() => startAddNewProfile()}
                  className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-full border border-dashed border-[#c2d0e0] py-2.5 text-xs font-semibold text-[#143661] transition hover:border-[#143661] hover:bg-[#eef4fa]"
                >
                  <Plus className="h-4 w-4" />
                  {bn ? "নতুন রোগী নিবন্ধন করুন" : "Register New Patient"}
                </button>
              )}

              {selectedPatient && (
                <div className="mt-3 flex items-center justify-between rounded-2xl border border-[#c2d0e0] bg-[#e5effb]/60 px-4 py-3">
                  <div>
                    <div className="text-[11px] font-semibold text-[#1a8a9d]">
                      {bn ? "নির্বাচিত রোগী" : "Selected Patient"}
                    </div>
                    <div className="text-sm font-bold text-[#0f1d32]">
                      {getPatientName(selectedPatient, locale)}
                    </div>
                    <div className="text-xs text-[#3a4d68]">
                      {formatBdPhoneLocal(selectedPatient.phoneNormalized, locale)}
                      {computeAge(selectedPatient.birthYear) !== null
                        ? ` · ${formatNumberLocale(
                            computeAge(selectedPatient.birthYear)!,
                            locale
                          )} ${bn ? "বছর" : "yrs"}`
                        : ""}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedPatient(null)}
                    className="rounded-full p-1 text-[#60738e] hover:bg-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <form onSubmit={(e) => handleIssueSerial(e, false)} className="mt-5 space-y-4">
                {creatingNew && !selectedPatient && (
                  <div className="space-y-2.5 rounded-2xl border border-[#dce4ee] bg-[#f7f9fc] p-4">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#143661]">
                        {bn ? "নতুন রোগী / পরিবারের সদস্য" : "New Patient / Family Member"}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCreatingNew(false)}
                        className="text-xs font-medium text-[#60738e] hover:text-[#0f1d32]"
                      >
                        {bn ? "বাতিল" : "Cancel"}
                      </button>
                    </div>
                    <div>
                      <input
                        type="text"
                        required
                        value={newPhone}
                        onChange={(e) => setNewPhone(e.target.value)}
                        placeholder={
                          bn ? "মোবাইল নম্বর (যেমন: ০১৭১২-৩৪৫৬৭৮)" : "BD Mobile (01712-345678)"
                        }
                        className="w-full rounded-xl border border-[#dce4ee] bg-white px-3 py-2 text-sm focus:border-[#143661] focus:outline-none"
                      />
                      {newPhone && !isValidBdPhone(newPhone) && (
                        <p className="mt-1 text-[11px] text-amber-700">
                          {bn
                            ? "সঠিক ১১ সংখ্যার মোবাইল নম্বর দিন (০১৩–০১৯)।"
                            : `Valid 11-digit BD number needed (${normalizeBdPhone(newPhone) || "—"})`}
                        </p>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder={bn ? "রোগীর পূর্ণ নাম" : "Patient Full Name"}
                      className="w-full rounded-xl border border-[#dce4ee] bg-white px-3 py-2 text-sm focus:border-[#143661] focus:outline-none"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="number"
                        min={0}
                        max={120}
                        value={newAge}
                        onChange={(e) => setNewAge(e.target.value)}
                        placeholder={bn ? "বয়স (বছর)" : "Age (yrs)"}
                        className="rounded-xl border border-[#dce4ee] bg-white px-3 py-2 text-sm focus:border-[#143661] focus:outline-none"
                      />
                      <select
                        value={newGender}
                        onChange={(e) => setNewGender(e.target.value as Gender)}
                        className="rounded-xl border border-[#dce4ee] bg-white px-3 py-2 text-sm focus:border-[#143661] focus:outline-none"
                      >
                        <option value="MALE">{bn ? "পুরুষ" : "Male"}</option>
                        <option value="FEMALE">{bn ? "নারী" : "Female"}</option>
                        <option value="OTHER">{bn ? "অন্যান্য" : "Other"}</option>
                      </select>
                    </div>
                    <input
                      type="text"
                      value={newNotes}
                      onChange={(e) => setNewNotes(e.target.value)}
                      placeholder={
                        bn
                          ? "নোট (যেমন: থাইরয়েড রিপোর্ট, বয়োজ্যেষ্ঠ)"
                          : "Optional note (e.g. Thyroid report)"
                      }
                      className="w-full rounded-xl border border-[#dce4ee] bg-white px-3 py-2 text-xs focus:border-[#143661] focus:outline-none"
                    />
                  </div>
                )}

                {/* Visit Type */}
                <div>
                  <label className="mb-1.5 block text-xs font-semibold text-[#3a4d68]">
                    {bn ? "২. ভিজিটের ধরন" : "2. Visit Type"}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: "NEW", label: bn ? "নতুন" : "New", fee: state.chamber.defaultFeeNew },
                        {
                          id: "FOLLOW_UP",
                          label: bn ? "ফলো-আপ" : "Follow-up",
                          fee: state.chamber.defaultFeeFollowUp,
                        },
                        {
                          id: "REPORT",
                          label: bn ? "রিপোর্ট" : "Report",
                          fee: state.chamber.defaultFeeReport,
                        },
                      ] as const
                    ).map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => handleVisitTypeSelect(item.id)}
                        className={`rounded-xl border px-2 py-2.5 text-center transition ${
                          visitType === item.id
                            ? "border-[#143661] bg-[#143661] text-white"
                            : "border-[#dce4ee] bg-white text-[#3a4d68] hover:border-[#c2d0e0]"
                        }`}
                      >
                        <div className="text-xs font-semibold">{item.label}</div>
                        <div className="mt-0.5 text-[11px] opacity-85 tabular-nums">
                          {item.fee === 0 ? (bn ? "ফ্রি" : "Free") : formatBdt(item.fee, locale)}
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Check-in & Priority */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#3a4d68]">
                      {bn ? "উপস্থিতি" : "Check-In"}
                    </label>
                    <div className="grid grid-cols-2 gap-1 rounded-full bg-[#eef4fa] p-1">
                      <button
                        type="button"
                        onClick={() => setInitialStatus("ARRIVED")}
                        className={`rounded-full py-1.5 text-xs font-semibold ${
                          initialStatus === "ARRIVED"
                            ? "bg-white text-[#143661] shadow-xs"
                            : "text-[#60738e]"
                        }`}
                      >
                        {bn ? "উপস্থিত" : "Arrived"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setInitialStatus("BOOKED")}
                        className={`rounded-full py-1.5 text-xs font-semibold ${
                          initialStatus === "BOOKED"
                            ? "bg-white text-[#143661] shadow-xs"
                            : "text-[#60738e]"
                        }`}
                      >
                        {bn ? "ফোনে বুক" : "Booked"}
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-[#3a4d68]">
                      {bn ? "অগ্রাধিকার" : "Priority"}
                    </label>
                    <select
                      value={priority}
                      onChange={(e) => setEntryPriority(Number(e.target.value) as Priority)}
                      className="w-full rounded-xl border border-[#dce4ee] bg-white px-2.5 py-2 text-xs font-semibold text-[#0f1d32] focus:border-[#143661] focus:outline-none"
                    >
                      <option value={0}>{bn ? "সাধারণ" : "Normal"}</option>
                      <option value={1}>{bn ? "★ রেফারেন্স / বয়োজ্যেষ্ঠ" : "★ Silent Priority"}</option>
                      <option value={2}>{bn ? "জরুরি রোগী" : "Emergency"}</option>
                    </select>
                  </div>
                </div>

                {/* Fee & Payment */}
                <div className="space-y-2.5 rounded-2xl border border-[#dce4ee] bg-[#f7f9fc] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-xs font-semibold text-[#3a4d68]">
                      {bn ? "৩. ফি ও পেমেন্ট" : "3. Fee & Payment"}
                    </label>
                    <div className="flex items-center gap-1">
                      <span className="text-xs font-bold text-[#60738e]">৳</span>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={paymentChoice === "WAIVED" ? 0 : feeAmount}
                        disabled={paymentChoice === "WAIVED"}
                        onChange={(e) => setFeeAmount(Math.max(0, Number(e.target.value)))}
                        className="w-24 rounded-lg border border-[#dce4ee] bg-white px-2.5 py-1 text-right text-sm font-bold text-[#0f1d32] focus:border-[#143661] focus:outline-none disabled:bg-[#eef4fa]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: "CASH", label: bn ? "নগদ" : "Cash" },
                        { id: "MFS", label: bn ? "বিকাশ" : "bKash" },
                        { id: "UNPAID", label: bn ? "বকেয়া" : "Unpaid" },
                        { id: "WAIVED", label: bn ? "ফ্রি" : "Free" },
                      ] as const
                    ).map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => setPaymentChoice(p.id)}
                        className={`rounded-full py-1.5 text-xs font-semibold transition ${
                          paymentChoice === p.id
                            ? "bg-[#143661] text-white"
                            : "border border-[#dce4ee] bg-white text-[#3a4d68] hover:border-[#c2d0e0]"
                        }`}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={
                      (!selectedPatient && !creatingNew) || !session || session.status === "CLOSED"
                    }
                    className="inline-flex items-center justify-center gap-1.5 rounded-full bg-[#143661] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#0d2647] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {bn ? "সিরিয়াল দিন" : "Issue Serial"}
                  </button>
                  <button
                    type="button"
                    disabled={
                      (!selectedPatient && !creatingNew) || !session || session.status === "CLOSED"
                    }
                    onClick={(e) => handleIssueSerial(e, true)}
                    className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#143661] bg-white px-4 py-3 text-sm font-semibold text-[#143661] transition hover:bg-[#e5effb] disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Printer className="h-4 w-4" />
                    {bn ? "সিরিয়াল ও প্রিন্ট" : "Issue & Print"}
                  </button>
                </div>
              </form>
            </div>
          </section>

          {/* RIGHT: Live Queue Board */}
          <section className="lg:col-span-7">
            <div className="editorial-card overflow-hidden rounded-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#dce4ee] p-5">
                <div>
                  <h2 className="font-editorial text-xl font-bold text-[#0f1d32]">
                    {session
                      ? bn
                        ? session.shiftNameBn
                        : session.shiftName
                      : bn
                      ? "কোনো সক্রিয় শিফট নেই"
                      : "No Active Shift"}
                  </h2>
                  {session?.status === "PAUSED" ? (
                    <p className="mt-0.5 text-xs font-semibold text-amber-700">
                      {bn ? "বিরতি:" : "Paused:"}{" "}
                      {bn ? session.pauseReasonBn : session.pauseReason}
                      {session.pauseResumeAt
                        ? ` · ~${formatTimeClock(session.pauseResumeAt, locale)}`
                        : ""}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-xs text-[#60738e]">
                      {session ? formatNumberLocale(session.sessionDate, locale) : ""}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {session?.status === "SCHEDULED" && (
                    <button
                      type="button"
                      onClick={() => updateSessionLifecycle({ type: "OPEN" })}
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Play className="h-3.5 w-3.5" /> {bn ? "শিফট শুরু" : "Start Shift"}
                    </button>
                  )}
                  {session?.status === "OPEN" && (
                    <button
                      type="button"
                      onClick={() => setShowBreakModal(true)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#f2d699] bg-[#fef7e6] px-3.5 py-1.5 text-xs font-semibold text-[#9a6310] hover:bg-amber-100"
                    >
                      <Coffee className="h-3.5 w-3.5" /> {bn ? "নামাজ / বিরতি" : "Break"}
                    </button>
                  )}
                  {session?.status === "PAUSED" && (
                    <button
                      type="button"
                      onClick={() => updateSessionLifecycle({ type: "RESUME" })}
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      <Play className="h-3.5 w-3.5" /> {bn ? "পুনরায় চালু" : "Resume"}
                    </button>
                  )}
                  {session && session.status !== "CLOSED" && (
                    <button
                      type="button"
                      onClick={() => {
                        updateSessionLifecycle({ type: "CLOSE" });
                        showToast(
                          bn ? "শিফট সমাপ্ত করা হয়েছে" : "Shift closed."
                        );
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-[#dce4ee] bg-white px-3 py-1.5 text-xs font-semibold text-[#3a4d68] hover:border-[#143661]"
                    >
                      <Square className="h-3 w-3" /> {bn ? "শেষ" : "Close"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowNewShiftModal(true)}
                    className="inline-flex items-center gap-1 rounded-full bg-[#143661] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#0d2647]"
                  >
                    <Plus className="h-3.5 w-3.5" /> {bn ? "নতুন শিফট" : "New Shift"}
                  </button>
                </div>
              </div>

              {/* Clean Filter Pills */}
              <div className="flex flex-wrap items-center gap-1.5 border-b border-[#dce4ee] bg-[#f7f9fc] px-5 py-3">
                {(
                  [
                    { id: "ACTIVE", label: bn ? "সক্রিয় তালিকা" : "Active", count: activeRows.length },
                    { id: "BOOKED", label: bn ? "ফোনে বুকড" : "Booked", count: bookedEntries.length },
                    { id: "SKIPPED", label: bn ? "অনুপস্থিত" : "Skipped", count: skippedEntries.length },
                    { id: "DONE", label: bn ? "সম্পন্ন" : "Completed", count: doneEntries.length },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setActiveTab(t.id)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition ${
                      activeTab === t.id
                        ? "bg-[#143661] text-white"
                        : "text-[#3a4d68] hover:bg-white hover:text-[#143661]"
                    }`}
                  >
                    <span>{t.label}</span>
                    <span
                      className={`rounded-full px-1.5 text-[11px] tabular-nums ${
                        activeTab === t.id ? "bg-white/20 text-white" : "bg-[#dce4ee]/70 text-[#3a4d68]"
                      }`}
                    >
                      {formatNumberLocale(t.count, locale)}
                    </span>
                  </button>
                ))}
              </div>

              {/* Queue Rows */}
              <div className="divide-y divide-[#dce4ee]/70">
                {currentTabEntries.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-16 text-center">
                    <Users className="mb-2 h-8 w-8 text-[#c2d0e0]" />
                    <p className="text-sm text-[#60738e]">
                      {bn ? "এই তালিকায় কোনো রোগী নেই।" : "No patients in this view."}
                    </p>
                  </div>
                ) : (
                  currentTabEntries.map((entry) => {
                    const patient = patientMap.get(entry.patientId);
                    const age = computeAge(patient?.birthYear ?? null);
                    const note = getPatientNotes(patient, locale);
                    const isCalled = entry.status === "CALLED" || entry.status === "IN_ROOM";

                    return (
                      <div
                        key={entry.id}
                        className={`flex flex-col justify-between gap-3 px-5 py-4 transition sm:flex-row sm:items-center ${
                          isCalled ? "bg-[#e5effb]/55" : "hover:bg-[#f7f9fc]"
                        }`}
                      >
                        <div className="flex items-start gap-3.5">
                          <div
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl font-editorial text-lg font-bold tabular-nums ${
                              entry.priority === 2
                                ? "bg-rose-600 text-white"
                                : isCalled
                                ? "bg-[#143661] text-white"
                                : "bg-[#eef4fa] text-[#143661]"
                            }`}
                          >
                            {formatSerial(entry.serialNumber, locale)}
                          </div>

                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-[#0f1d32]">
                                {getPatientName(patient, locale)}
                              </span>
                              <QueueStatusBadge status={entry.status} locale={locale} />
                              <VisitTypeBadge type={entry.visitType} locale={locale} />
                              <PriorityBadge priority={entry.priority} locale={locale} />
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-[#60738e]">
                              <span className="tabular-nums">
                                {patient ? formatBdPhoneLocal(patient.phoneNormalized, locale) : ""}
                              </span>
                              {age !== null && (
                                <span>
                                  · {formatNumberLocale(age, locale)} {bn ? "বছর" : "y"}
                                </span>
                              )}
                              {note && <span className="text-[#3a4d68]">· {note}</span>}
                              <span className="inline-flex items-center gap-1">
                                · <Clock className="h-3 w-3" />
                                {formatTimeClock(entry.arrivedAt ?? entry.createdAt, locale)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5 sm:justify-end">
                          <PaymentBadge
                            status={entry.paymentStatus}
                            method={entry.paymentMethod}
                            locale={locale}
                          />

                          {entry.paymentStatus === "UNPAID" && entry.status !== "CANCELLED" && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  updateBilling(entry.id, {
                                    paymentStatus: "PAID",
                                    paymentMethod: "CASH",
                                  })
                                }
                                className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                +{bn ? "নগদ" : "Cash"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  updateBilling(entry.id, {
                                    paymentStatus: "PAID",
                                    paymentMethod: "MFS",
                                  })
                                }
                                className="rounded-full border border-pink-200 bg-pink-50 px-2.5 py-0.5 text-[11px] font-semibold text-pink-700 hover:bg-pink-100"
                              >
                                +{bn ? "বিকাশ" : "bKash"}
                              </button>
                            </>
                          )}

                          {entry.status === "BOOKED" && (
                            <button
                              type="button"
                              onClick={() => transition(entry.id, "CHECK_IN")}
                              className="inline-flex items-center gap-1 rounded-full bg-[#143661] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0d2647]"
                            >
                              <UserCheck className="h-3.5 w-3.5" />
                              {bn ? "উপস্থিত" : "Arrived"}
                            </button>
                          )}

                          {entry.status === "SKIPPED" && (
                            <button
                              type="button"
                              onClick={() => transition(entry.id, "REINSERT")}
                              className="inline-flex items-center gap-1 rounded-full bg-[#143661] px-3 py-1 text-xs font-semibold text-white hover:bg-[#0d2647]"
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                              {bn ? "যুক্ত করুন" : "Re-insert"}
                            </button>
                          )}

                          {entry.status === "ARRIVED" && (
                            <button
                              type="button"
                              onClick={() =>
                                setPriority(
                                  entry.id,
                                  entry.priority === 0 ? 1 : entry.priority === 1 ? 2 : 0
                                )
                              }
                              className="inline-flex items-center gap-1 rounded-full border border-[#dce4ee] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#3a4d68] hover:border-[#143661]"
                              title={bn ? "অগ্রাধিকার পরিবর্তন" : "Cycle priority"}
                            >
                              <AlertTriangle className="h-3 w-3" />
                              {entry.priority === 0
                                ? bn
                                  ? "অগ্রাধিকার"
                                  : "Priority"
                                : entry.priority === 1
                                ? bn
                                  ? "→ জরুরি"
                                  : "→ Urgent"
                                : bn
                                ? "→ সাধারণ"
                                : "→ Normal"}
                            </button>
                          )}

                          <button
                            type="button"
                            onClick={() => setSlipEntry(entry)}
                            className="rounded-full border border-[#dce4ee] bg-white p-1.5 text-[#3a4d68] hover:border-[#143661] hover:text-[#143661]"
                            title={bn ? "থার্মাল স্লিপ প্রিন্ট" : "Print Slip"}
                          >
                            <Printer className="h-3.5 w-3.5" />
                          </button>

                          {(entry.status === "BOOKED" ||
                            entry.status === "ARRIVED" ||
                            entry.status === "SKIPPED") && (
                            <button
                              type="button"
                              onClick={() => transition(entry.id, "CANCEL")}
                              className="rounded-full border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                              title={bn ? "বাতিল" : "Cancel"}
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </section>
        </div>
      </main>

      {slipEntry && slipPatient && session && (
        <ThermalSlipModal
          clinic={state.clinic}
          chamber={state.chamber}
          session={session}
          patient={slipPatient}
          entry={slipEntry}
          waitingAhead={Math.max(0, slipWaitingAhead)}
          estMinutesPerPatient={summary.avgConsultMinutes}
          onClose={() => setSlipEntry(null)}
        />
      )}

      {showBreakModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f1d32]/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#dce4ee] bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-editorial text-lg font-bold text-[#0f1d32]">
                {bn ? "নামাজ বা বিরতি" : "Pause Chamber"}
              </h3>
              <button
                type="button"
                onClick={() => setShowBreakModal(false)}
                className="rounded-full p-1 text-[#60738e] hover:bg-[#eef4fa]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-2.5">
              {BD_BREAK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    updateSessionLifecycle({
                      type: "PAUSE",
                      reasonEn: preset.labelEn,
                      reasonBn: preset.labelBn,
                      durationMinutes: preset.durationMinutes,
                    });
                    setShowBreakModal(false);
                  }}
                  className="flex w-full items-center justify-between rounded-2xl border border-[#dce4ee] p-4 text-left transition hover:border-[#143661] hover:bg-[#f7f9fc]"
                >
                  <div>
                    <div className="text-sm font-bold text-[#0f1d32]">{preset.labelBn}</div>
                    <div className="text-xs text-[#60738e]">{preset.labelEn}</div>
                  </div>
                  <span className="rounded-full bg-[#fef7e6] px-3 py-1 text-xs font-semibold text-[#9a6310]">
                    {formatNumberLocale(preset.durationMinutes, locale)} {bn ? "মিনিট" : "min"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {showSettlementModal && session && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f1d32]/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-3xl border border-[#dce4ee] bg-white p-6 shadow-2xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 className="font-editorial text-xl font-bold text-[#0f1d32]">
                  {bn ? "দৈনিক ফি ও হিসাবের সারাংশ" : "Shift Collection Summary"}
                </h3>
                <p className="text-xs text-[#60738e]">
                  {bn ? session.shiftNameBn : session.shiftName} ·{" "}
                  {bn ? state.chamber.doctorNameBn : state.chamber.doctorName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSettlementModal(false)}
                className="rounded-full p-1.5 text-[#60738e] hover:bg-[#eef4fa]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
                <div className="text-xs font-semibold text-emerald-700">
                  {bn ? "মোট আদায়" : "Total Collected"}
                </div>
                <div className="font-editorial mt-1 text-2xl font-bold text-emerald-950 tabular-nums">
                  {formatBdt(summary.revenue.totalCollected, locale)}
                </div>
              </div>
              <div className="rounded-2xl border border-[#f2d699] bg-[#fef7e6] p-4">
                <div className="text-xs font-semibold text-[#9a6310]">
                  {bn ? "বকেয়া" : "Unpaid"}
                </div>
                <div className="font-editorial mt-1 text-2xl font-bold text-[#0f1d32] tabular-nums">
                  {formatBdt(summary.revenue.unpaidAmount, locale)}
                </div>
              </div>
            </div>

            <div className="mt-4 divide-y divide-[#dce4ee]/70 rounded-2xl border border-[#dce4ee] text-sm">
              <div className="flex justify-between px-4 py-3">
                <span className="text-[#3a4d68]">{bn ? "নগদ (Cash)" : "Cash"}</span>
                <span className="font-bold text-[#0f1d32] tabular-nums">
                  {formatBdt(summary.revenue.cash, locale)}
                </span>
              </div>
              <div className="flex justify-between px-4 py-3">
                <span className="text-[#3a4d68]">{bn ? "বিকাশ / নগদ (MFS)" : "bKash / MFS"}</span>
                <span className="font-bold text-[#0f1d32] tabular-nums">
                  {formatBdt(summary.revenue.mfs, locale)}
                </span>
              </div>
              <div className="flex justify-between px-4 py-3">
                <span className="text-[#3a4d68]">{bn ? "ফ্রি / মওকুফ" : "Free / Waived"}</span>
                <span className="font-bold text-[#5b3ea6] tabular-nums">
                  {formatNumberLocale(summary.revenue.waivedCount, locale)}{" "}
                  {bn ? "জন" : "patient(s)"}
                </span>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setShowSettlementModal(false)}
                className="rounded-full bg-[#143661] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#0d2647]"
              >
                {bn ? "ঠিক আছে" : "Done"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showNewShiftModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f1d32]/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#dce4ee] bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-editorial text-lg font-bold text-[#0f1d32]">
                {bn ? "নতুন শিফট শুরু করুন" : "Start New Shift"}
              </h3>
              <button
                type="button"
                onClick={() => setShowNewShiftModal(false)}
                className="rounded-full p-1 text-[#60738e] hover:bg-[#eef4fa]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: "MORNING", label: bn ? "সকালের শিফট" : "Morning Shift" },
                    { id: "EVENING", label: bn ? "বিকাল/সন্ধ্যার শিফট" : "Evening Shift" },
                  ] as const
                ).map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setNewShiftName(preset.id)}
                    className={`rounded-full border py-2 text-xs font-semibold ${
                      newShiftName === preset.id
                        ? "border-[#143661] bg-[#143661] text-white"
                        : "border-[#dce4ee] text-[#3a4d68]"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
              <select
                value={newShiftStatus}
                onChange={(e) => setNewShiftStatus(e.target.value as "OPEN" | "SCHEDULED")}
                className="w-full rounded-xl border border-[#dce4ee] px-3 py-2.5 text-sm font-medium text-[#0f1d32]"
              >
                <option value="OPEN">{bn ? "সরাসরি চালু করুন" : "OPEN Immediately"}</option>
                <option value="SCHEDULED">
                  {bn ? "অগ্রিম ফোন বুকিং মোড" : "SCHEDULED (Advance bookings)"}
                </option>
              </select>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowNewShiftModal(false)}
                  className="rounded-full border border-[#dce4ee] px-4 py-2 text-xs font-semibold text-[#3a4d68]"
                >
                  {bn ? "বাতিল" : "Cancel"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const today = new Date().toISOString().slice(0, 10);
                    const ok = startNewSession({
                      sessionDate: today,
                      shiftName: newShiftName === "MORNING" ? "Morning Shift" : "Evening Shift",
                      shiftNameBn:
                        newShiftName === "MORNING"
                          ? "সকালের শিফট"
                          : "বিকাল/সন্ধ্যার শিফট (৩:৩০ – ৯:০০)",
                      initialStatus: newShiftStatus,
                    });
                    if (ok) {
                      setShowNewShiftModal(false);
                      showToast(
                        bn ? "নতুন শিফট তৈরি হয়েছে (#০১)" : "New shift created (#01)"
                      );
                    }
                  }}
                  className="rounded-full bg-[#143661] px-5 py-2 text-xs font-semibold text-white hover:bg-[#0d2647]"
                >
                  {bn ? "শিফট তৈরি করুন" : "Create Shift"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
