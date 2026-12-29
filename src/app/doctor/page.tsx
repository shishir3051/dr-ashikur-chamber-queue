"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  BellRing,
  Check,
  Clock,
  Coffee,
  DoorOpen,
  Keyboard,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { PaymentBadge, PriorityBadge, VisitTypeBadge } from "@/components/StatusBadge";
import {
  computeAge,
  formatNumberLocale,
  formatSerial,
  formatTimeClock,
} from "@/core/bd-utils";
import {
  getActiveSession,
  getCalledEntry,
  getInRoomEntry,
  getSessionEntries,
  getWaitingEntries,
} from "@/core/queue-engine";
import { BD_BREAK_PRESETS, type Locale, type QueueEntry } from "@/core/types";
import {
  getGenderLabel,
  getPatientName,
  getPatientNotes,
  getVisitTypeLabel,
} from "@/lib/i18n";
import { useClinicStore } from "@/store/clinic-store";

interface UndoBanner {
  entryId: string;
  label: string;
}

function ElapsedTimer({ sinceIso, locale }: { sinceIso: string | null; locale: Locale }) {
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!sinceIso) {
      setElapsedSec(0);
      return;
    }
    const update = () => {
      const diff = Math.max(0, Math.floor((Date.now() - new Date(sinceIso).getTime()) / 1000));
      setElapsedSec(diff);
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [sinceIso]);

  const mins = String(Math.floor(elapsedSec / 60)).padStart(2, "0");
  const secs = String(elapsedSec % 60).padStart(2, "0");
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#dce4ee] bg-[#f7f9fc] px-3 py-1 text-xs font-semibold text-[#143661] tabular-nums">
      <Clock className="h-3.5 w-3.5 text-[#1a8a9d]" />
      {formatNumberLocale(`${mins}:${secs}`, locale)}
    </span>
  );
}

export default function DoctorConsolePage() {
  const {
    state,
    summary,
    callNext,
    callSpecific,
    recall,
    transition,
    updateSessionLifecycle,
    updateChamberSettings,
  } = useClinicStore();

  const locale = state.display.locale;
  const bn = locale === "bn";
  const session = getActiveSession(state);
  const patientMap = useMemo(
    () => new Map(state.patients.map((p) => [p.id, p])),
    [state.patients]
  );

  const calledEntry = session ? getCalledEntry(state, session.id) : null;
  const inRoomEntry = session ? getInRoomEntry(state, session.id) : null;
  const waitingEntries = useMemo(
    () => (session ? getWaitingEntries(state, session.id) : []),
    [state, session]
  );
  const allEntries = useMemo(
    () => (session ? getSessionEntries(state, session.id) : []),
    [state, session]
  );
  const skippedEntries = useMemo(
    () => allEntries.filter((e) => e.status === "SKIPPED"),
    [allEntries]
  );
  const recentCompleted = useMemo(
    () =>
      allEntries
        .filter((e) => e.status === "COMPLETED")
        .sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""))
        .slice(0, 5),
    [allEntries]
  );

  const [undoBanner, setUndoBanner] = useState<UndoBanner | null>(null);
  const [showBreakModal, setShowBreakModal] = useState(false);

  const pushUndo = useCallback(
    (entry: QueueEntry, actionType: "COMPLETED" | "SKIPPED") => {
      const serial = formatSerial(entry.serialNumber, locale);
      setUndoBanner({
        entryId: entry.id,
        label: bn
          ? actionType === "COMPLETED"
            ? `সিরিয়াল #${serial} সম্পন্ন হয়েছে`
            : `সিরিয়াল #${serial} অনুপস্থিত তালিকায়`
          : actionType === "COMPLETED"
          ? `Completed Serial #${serial}`
          : `Skipped Serial #${serial}`,
      });
    },
    [bn, locale]
  );

  useEffect(() => {
    if (!undoBanner) return;
    const t = window.setTimeout(() => setUndoBanner(null), 6500);
    return () => window.clearTimeout(t);
  }, [undoBanner]);

  const handleCallNext = useCallback(() => {
    const res = callNext("DOCTOR");
    if (res?.completed) {
      pushUndo(res.completed, "COMPLETED");
    }
  }, [callNext, pushUndo]);

  const handleRecall = useCallback(() => {
    if (!calledEntry) return;
    recall(calledEntry.id, "DOCTOR");
  }, [calledEntry, recall]);

  const handleSkip = useCallback(() => {
    if (!calledEntry) return;
    const res = transition(calledEntry.id, "SKIP", { actor: "DOCTOR" });
    if (res) pushUndo(res, "SKIPPED");
  }, [calledEntry, transition, pushUndo]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (showBreakModal) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "BUTTON") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.code === "Space") {
        e.preventDefault();
        if (session?.status === "OPEN" && waitingEntries.length > 0) handleCallNext();
      } else if (e.key.toLowerCase() === "r") {
        e.preventDefault();
        handleRecall();
      } else if (e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSkip();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    showBreakModal,
    session?.status,
    waitingEntries.length,
    handleCallNext,
    handleRecall,
    handleSkip,
  ]);

  const activePatient = calledEntry ? patientMap.get(calledEntry.patientId) : null;
  const inRoomPatient = inRoomEntry ? patientMap.get(inRoomEntry.patientId) : null;
  const nextUp = waitingEntries[0] ?? null;
  const nextUpPatient = nextUp ? patientMap.get(nextUp.patientId) : null;
  const isStaging = state.chamber.flowMode === "STAGING";
  const activeNote = getPatientNotes(activePatient, locale);

  return (
    <div className="min-h-screen bg-[#f7f9fc]">
      <AppNav />

      {undoBanner && (
        <div className="fixed top-24 right-5 z-50 flex items-center gap-3 rounded-full bg-[#143661] py-2 pr-2.5 pl-5 text-sm font-semibold text-white shadow-2xl">
          <span>{undoBanner.label}</span>
          <button
            type="button"
            onClick={() => {
              transition(undoBanner.entryId, "UNDO", { actor: "DOCTOR" });
              setUndoBanner(null);
            }}
            className="inline-flex items-center gap-1 rounded-full bg-white px-3.5 py-1 text-xs font-bold text-[#143661] hover:bg-sky-50"
          >
            <RotateCcw className="h-3.5 w-3.5" /> {bn ? "ফিরিয়ে আনুন" : "Undo"}
          </button>
        </div>
      )}

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-7 sm:px-6">
        {/* Serene Editorial Top Context Bar */}
        <section className="flex flex-wrap items-end justify-between gap-4 border-b border-[#dce4ee] pb-5">
          <div className="flex items-center gap-4">
            <img
              src="/images/dr-ashikur-rahman.jpg"
              alt={bn ? state.chamber.doctorNameBn : state.chamber.doctorName}
              className="hidden h-15 w-15 shrink-0 rounded-2xl object-cover object-top shadow-sm ring-2 ring-white sm:block"
            />
            <div>
              <div className="text-xs font-semibold text-[#1a8a9d]">
                {bn ? "ডাক্তার কনসোল · সরাসরি নিয়ন্ত্রণ" : "DOCTOR CONSOLE · LIVE"}
              </div>
              <h1 className="font-editorial mt-0.5 text-2xl font-bold text-[#0f1d32] sm:text-3xl">
                {bn ? state.chamber.doctorNameBn : state.chamber.doctorName}
              </h1>
              <p className="mt-0.5 text-xs text-[#60738e]">
                {bn ? session?.shiftNameBn : session?.shiftName} ·{" "}
                {bn ? "সম্পন্ন" : "Seen"}{" "}
                <strong className="text-[#0f1d32]">
                  {formatNumberLocale(summary.countsByStatus.COMPLETED, locale)}
                </strong>{" "}
                · {bn ? "অপেক্ষমাণ" : "Waiting"}{" "}
                <strong className="text-[#143661]">
                  {formatNumberLocale(summary.countsByStatus.ARRIVED, locale)}
                </strong>{" "}
                · {bn ? "গড় সময়" : "Avg"}{" "}
                <strong className="text-[#0f1d32]">
                  ~{formatNumberLocale(summary.avgConsultMinutes, locale)} {bn ? "মিনিট" : "min"}
                </strong>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center rounded-full border border-[#dce4ee] bg-white p-1 text-xs font-semibold">
              <button
                type="button"
                onClick={() => updateChamberSettings({ flowMode: "FAST" })}
                className={`rounded-full px-3.5 py-1 transition ${
                  !isStaging ? "bg-[#143661] text-white" : "text-[#60738e]"
                }`}
              >
                {bn ? "দ্রুত (১ ক্লিক)" : "Fast (1-Click)"}
              </button>
              <button
                type="button"
                onClick={() => updateChamberSettings({ flowMode: "STAGING" })}
                className={`rounded-full px-3.5 py-1 transition ${
                  isStaging ? "bg-[#143661] text-white" : "text-[#60738e]"
                }`}
              >
                {bn ? "স্টেজিং" : "Staging"}
              </button>
            </div>

            {session?.status === "OPEN" && (
              <button
                type="button"
                onClick={() => setShowBreakModal(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#f2d699] bg-[#fef7e6] px-4 py-2 text-xs font-semibold text-[#9a6310] hover:bg-amber-100"
              >
                <Coffee className="h-3.5 w-3.5" /> {bn ? "নামাজ / বিরতি" : "Break"}
              </button>
            )}
            {session?.status === "PAUSED" && (
              <button
                type="button"
                onClick={() => updateSessionLifecycle({ type: "RESUME" }, "DOCTOR")}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Play className="h-3.5 w-3.5" /> {bn ? "পুনরায় চালু" : "Resume"}
              </button>
            )}
            {session?.status === "SCHEDULED" && (
              <button
                type="button"
                onClick={() => updateSessionLifecycle({ type: "OPEN" }, "DOCTOR")}
                className="inline-flex items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
              >
                <Play className="h-3.5 w-3.5" /> {bn ? "চেম্বার চালু" : "Open"}
              </button>
            )}
          </div>
        </section>

        {session?.status === "PAUSED" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#f2d699] bg-[#fef7e6] px-5 py-4 text-[#0f1d32]">
            <div className="flex items-center gap-3">
              <Coffee className="h-5 w-5 text-[#9a6310]" />
              <div>
                <div className="text-sm font-bold">
                  {bn ? "বিরতি চলছে — " : "Paused — "}
                  {bn ? session.pauseReasonBn : session.pauseReason}
                </div>
                <div className="text-xs text-[#60738e]">
                  {bn ? "টিভিতে বিরতির বার্তা দেখানো হচ্ছে।" : "Break banner is visible on TV."}
                  {session.pauseResumeAt
                    ? ` ${bn ? "পুনরায় শুরু:" : "Resume:"} ${formatTimeClock(
                        session.pauseResumeAt,
                        locale
                      )}`
                    : ""}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => updateSessionLifecycle({ type: "RESUME" }, "DOCTOR")}
              className="rounded-full bg-[#143661] px-4 py-1.5 text-xs font-semibold text-white"
            >
              {bn ? "চালু করুন" : "Resume"}
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* LEFT: Main Consultation Sanctuary */}
          <section className="space-y-5 lg:col-span-7">
            {isStaging && inRoomEntry && (
              <div className="editorial-card rounded-2xl border-emerald-200 bg-emerald-50/50 p-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5">
                    <div className="flex h-13 w-13 items-center justify-center rounded-2xl bg-emerald-700 font-editorial text-2xl font-bold text-white tabular-nums">
                      {formatSerial(inRoomEntry.serialNumber, locale)}
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-emerald-700">
                        {bn ? "চেম্বারের ভেতরে আছেন" : "Inside Chamber"}
                      </div>
                      <div className="font-editorial text-lg font-bold text-[#0f1d32]">
                        {getPatientName(inRoomPatient, locale)}
                      </div>
                      <div className="mt-1 flex items-center gap-2">
                        <VisitTypeBadge type={inRoomEntry.visitType} locale={locale} />
                        <ElapsedTimer
                          sinceIso={inRoomEntry.inRoomAt ?? inRoomEntry.calledAt}
                          locale={locale}
                        />
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const done = transition(inRoomEntry.id, "COMPLETE", { actor: "DOCTOR" });
                      if (done) pushUndo(done, "COMPLETED");
                    }}
                    className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                  >
                    <Check className="h-4 w-4" /> {bn ? "সম্পন্ন" : "Complete"}
                  </button>
                </div>
              </div>
            )}

            {/* Main Active Patient Card */}
            <div className="editorial-frame rounded-3xl p-7">
              <div className="mb-6 flex items-center justify-between">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#1a8a9d]">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                  {isStaging
                    ? bn
                      ? "দরজায় ডাকা হয়েছে"
                      : "Called to Door"
                    : bn
                    ? "এখন দেখা হচ্ছে"
                    : "Now Serving"}
                </span>
                {calledEntry && <ElapsedTimer sinceIso={calledEntry.calledAt} locale={locale} />}
              </div>

              {calledEntry && activePatient ? (
                <div className="space-y-6">
                  <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
                    <div
                      className={`flex h-24 w-24 shrink-0 flex-col items-center justify-center rounded-2xl text-white shadow-md ${
                        calledEntry.priority === 2 ? "bg-rose-600" : "bg-[#143661]"
                      }`}
                    >
                      <span className="text-[10px] font-semibold text-sky-200">
                        {bn ? "সিরিয়াল" : "SERIAL"}
                      </span>
                      <span className="font-editorial text-5xl font-bold leading-none tabular-nums">
                        {formatSerial(calledEntry.serialNumber, locale)}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-editorial text-2xl font-bold text-[#0f1d32] sm:text-3xl">
                          {getPatientName(activePatient, locale)}
                        </h2>
                        <VisitTypeBadge type={calledEntry.visitType} locale={locale} />
                        <PriorityBadge priority={calledEntry.priority} locale={locale} />
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 text-sm text-[#3a4d68]">
                        {computeAge(activePatient.birthYear) !== null && (
                          <span>
                            {formatNumberLocale(computeAge(activePatient.birthYear)!, locale)}{" "}
                            {bn ? "বছর" : "yrs"}
                          </span>
                        )}
                        {activePatient.gender && (
                          <span>· {getGenderLabel(activePatient.gender, locale)}</span>
                        )}
                        <PaymentBadge
                          status={calledEntry.paymentStatus}
                          method={calledEntry.paymentMethod}
                          locale={locale}
                        />
                        {calledEntry.recallCount > 0 && (
                          <span className="rounded-full bg-[#fef7e6] px-2.5 py-0.5 text-xs font-semibold text-[#9a6310]">
                            {bn
                              ? `পুনরায় ডাকা ${formatNumberLocale(calledEntry.recallCount, locale)}×`
                              : `Recalled ${calledEntry.recallCount}×`}
                          </span>
                        )}
                      </div>
                      {activeNote && (
                        <p className="rounded-xl border border-[#dce4ee] bg-[#f7f9fc] px-3.5 py-2 text-xs font-medium text-[#3a4d68]">
                          {bn ? "নোট:" : "Note:"} {activeNote}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Secondary Pill Controls */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-[#dce4ee] pt-5">
                    <button
                      type="button"
                      onClick={handleRecall}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#f2d699] bg-[#fef7e6] px-4 py-2 text-xs font-semibold text-[#9a6310] transition hover:bg-amber-100"
                    >
                      <BellRing className="h-3.5 w-3.5" />
                      {bn ? "পুনরায় ডাকুন (R)" : "Recall (R)"}
                    </button>

                    {isStaging && (
                      <button
                        type="button"
                        onClick={() =>
                          transition(calledEntry.id, "ENTER_ROOM", { actor: "DOCTOR" })
                        }
                        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-4 py-2 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                      >
                        <DoorOpen className="h-3.5 w-3.5" />
                        {bn ? "ভেতরে নিন" : "Admit Room"}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={handleSkip}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#dce4ee] bg-white px-4 py-2 text-xs font-semibold text-[#3a4d68] transition hover:border-orange-300 hover:text-orange-700"
                    >
                      <SkipForward className="h-3.5 w-3.5" />
                      {bn ? "অনুপস্থিত (S)" : "Skip Absent (S)"}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const done = transition(calledEntry.id, "COMPLETE", { actor: "DOCTOR" });
                        if (done) pushUndo(done, "COMPLETED");
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#dce4ee] bg-white px-4 py-2 text-xs font-semibold text-[#3a4d68] transition hover:border-[#143661] hover:text-[#143661]"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {bn ? "শুধু সম্পন্ন" : "Finish Only"}
                    </button>

                    {!isStaging && (
                      <button
                        type="button"
                        onClick={() => transition(calledEntry.id, "UNDO", { actor: "DOCTOR" })}
                        className="inline-flex items-center gap-1.5 rounded-full border border-[#dce4ee] bg-white px-4 py-2 text-xs font-semibold text-[#60738e] transition hover:text-[#143661]"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {bn ? "অপেক্ষায় ফেরান" : "Return"}
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-2xl border border-dashed border-[#c2d0e0] bg-[#f7f9fc] py-12 text-center">
                  <Sparkles className="mx-auto mb-2 h-8 w-8 text-[#1a8a9d]/60" />
                  <p className="font-editorial text-lg font-bold text-[#0f1d32]">
                    {bn ? "পরবর্তী রোগী দেখার জন্য প্রস্তুত" : "Ready for the next patient"}
                  </p>
                  <p className="mt-1 text-xs text-[#60738e]">
                    {bn
                      ? "নিচের বাটনে ক্লিক করুন অথবা Space চাপুন।"
                      : "Click below or press Spacebar."}
                  </p>
                </div>
              )}

              {/* Primary Dignified Navy CTA */}
              <div className="mt-6">
                <button
                  type="button"
                  disabled={session?.status !== "OPEN" || waitingEntries.length === 0}
                  onClick={handleCallNext}
                  className="flex w-full flex-col items-center justify-center gap-1 rounded-2xl bg-[#143661] px-6 py-4.5 text-white shadow-md transition hover:bg-[#0d2647] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#c2d0e0] disabled:shadow-none"
                >
                  <span className="flex items-center gap-2 text-lg font-bold">
                    <span>
                      {calledEntry && !isStaging
                        ? bn
                          ? "সম্পন্ন ও পরবর্তী রোগী ডাকুন"
                          : "Complete & Call Next"
                        : isStaging && calledEntry
                        ? bn
                          ? "ভেতরে নিন ও পরবর্তী ডাকুন"
                          : "Admit & Call Next"
                        : bn
                        ? "পরবর্তী রোগী ডাকুন"
                        : "Call Next Patient"}
                    </span>
                    <ArrowRight className="h-5 w-5" />
                  </span>
                  <span className="text-xs text-sky-200">
                    {nextUp && nextUpPatient
                      ? `${bn ? "পরবর্তী:" : "Up Next:"} #${formatSerial(
                          nextUp.serialNumber,
                          locale
                        )} · ${getPatientName(nextUpPatient, locale)} (${getVisitTypeLabel(
                          nextUp.visitType,
                          locale
                        )})`
                      : bn
                      ? "কোনো রোগী অপেক্ষমাণ নেই"
                      : "No waiting patients"}
                  </span>
                </button>

                <div className="mt-3 flex flex-wrap items-center justify-center gap-4 text-[11px] text-[#60738e]">
                  <span className="inline-flex items-center gap-1">
                    <Keyboard className="h-3.5 w-3.5" /> {bn ? "শর্টকাট:" : "Keys:"}
                  </span>
                  <span>
                    <kbd className="formula-mono rounded border border-[#dce4ee] bg-[#f7f9fc] px-1.5 py-0.5 text-[10px] text-[#3a4d68]">
                      Space
                    </kbd>{" "}
                    {bn ? "পরবর্তী" : "Next"}
                  </span>
                  <span>
                    <kbd className="formula-mono rounded border border-[#dce4ee] bg-[#f7f9fc] px-1.5 py-0.5 text-[10px] text-[#3a4d68]">
                      R
                    </kbd>{" "}
                    {bn ? "পুনরায়" : "Recall"}
                  </span>
                  <span>
                    <kbd className="formula-mono rounded border border-[#dce4ee] bg-[#f7f9fc] px-1.5 py-0.5 text-[10px] text-[#3a4d68]">
                      S
                    </kbd>{" "}
                    {bn ? "অনুপস্থিত" : "Skip"}
                  </span>
                </div>
              </div>
            </div>

            {recentCompleted.length > 0 && (
              <div className="editorial-card rounded-2xl p-4">
                <div className="mb-2.5 text-xs font-semibold text-[#60738e]">
                  {bn
                    ? "সম্প্রতি সম্পন্ন (৫ মিনিটের মধ্যে ফিরানো যাবে)"
                    : "Recently Completed (5-min Undo)"}
                </div>
                <div className="flex flex-wrap gap-2">
                  {recentCompleted.map((e) => (
                    <div
                      key={e.id}
                      className="inline-flex items-center gap-2 rounded-full border border-[#dce4ee] bg-[#f7f9fc] py-1 pr-1.5 pl-3 text-xs"
                    >
                      <span className="font-bold text-[#143661] tabular-nums">
                        #{formatSerial(e.serialNumber, locale)}
                      </span>
                      <span className="text-[#3a4d68]">
                        {getPatientName(patientMap.get(e.patientId), locale)}
                      </span>
                      <button
                        type="button"
                        onClick={() => transition(e.id, "UNDO", { actor: "DOCTOR" })}
                        className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-semibold text-[#143661] ring-1 ring-[#dce4ee] hover:bg-[#143661] hover:text-white"
                      >
                        {bn ? "ফিরান" : "Undo"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>

          {/* RIGHT: Calm Waiting Queue */}
          <section className="space-y-4 lg:col-span-5">
            <div className="editorial-card overflow-hidden rounded-2xl">
              <div className="border-b border-[#dce4ee] px-5 py-4">
                <h2 className="font-editorial text-lg font-bold text-[#0f1d32]">
                  {bn
                    ? `অপেক্ষমাণ তালিকা (${formatNumberLocale(waitingEntries.length, locale)} জন)`
                    : `Waiting Queue (${waitingEntries.length})`}
                </h2>
                <p className="mt-0.5 text-xs text-[#60738e]">
                  {bn
                    ? "রিপোর্ট বা জরুরি রোগী আগে দেখতে 'এখনই ডাকুন' চাপুন।"
                    : "Tap Call Now on any Report or Urgent patient."}
                </p>
              </div>

              <div className="max-h-[540px] divide-y divide-[#dce4ee]/70 overflow-y-auto">
                {waitingEntries.length === 0 ? (
                  <div className="py-14 text-center text-sm text-[#60738e]">
                    {bn ? "অপেক্ষমাণ তালিকা খালি।" : "Waiting queue is empty."}
                  </div>
                ) : (
                  waitingEntries.map((entry, idx) => {
                    const p = patientMap.get(entry.patientId);
                    const age = computeAge(p?.birthYear ?? null);
                    const note = getPatientNotes(p, locale);
                    return (
                      <div
                        key={entry.id}
                        className={`flex items-center justify-between gap-3 px-4 py-3.5 transition ${
                          idx === 0 ? "bg-[#e5effb]/55" : "hover:bg-[#f7f9fc]"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-editorial text-base font-bold tabular-nums ${
                              entry.priority === 2
                                ? "bg-rose-600 text-white"
                                : idx === 0
                                ? "bg-[#143661] text-white"
                                : "bg-[#eef4fa] text-[#143661]"
                            }`}
                          >
                            {formatSerial(entry.serialNumber, locale)}
                          </div>
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-bold text-[#0f1d32]">
                                {getPatientName(p, locale)}
                              </span>
                              <VisitTypeBadge type={entry.visitType} locale={locale} />
                              <PriorityBadge priority={entry.priority} locale={locale} />
                            </div>
                            <div className="mt-0.5 text-[11px] text-[#60738e]">
                              {idx === 0
                                ? bn
                                  ? "পরবর্তী · "
                                  : "Up Next · "
                                : bn
                                ? `ক্রম ${formatNumberLocale(idx + 1, locale)} · `
                                : `#${idx + 1} · `}
                              {age !== null
                                ? `${formatNumberLocale(age, locale)} ${bn ? "বছর" : "y"} · `
                                : ""}
                              {note ?? (bn ? "উপস্থিত" : "Arrived")}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={session?.status !== "OPEN"}
                          onClick={() => callSpecific(entry.id, "DOCTOR")}
                          className="shrink-0 rounded-full border border-[#c2d0e0] bg-white px-3 py-1 text-xs font-semibold text-[#143661] transition hover:border-[#143661] hover:bg-[#143661] hover:text-white disabled:opacity-40"
                        >
                          {bn ? "এখনই ডাকুন" : "Call Now"}
                        </button>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {skippedEntries.length > 0 && (
              <div className="rounded-2xl border border-[#f2d699] bg-[#fef7e6]/70 p-4">
                <div className="mb-2.5 text-xs font-semibold text-[#9a6310]">
                  {bn
                    ? `অনুপস্থিত রোগী (${formatNumberLocale(skippedEntries.length, locale)} জন)`
                    : `Skipped (${skippedEntries.length})`}
                </div>
                <div className="space-y-2">
                  {skippedEntries.map((e) => (
                    <div
                      key={e.id}
                      className="flex items-center justify-between rounded-xl border border-[#f2d699]/80 bg-white px-3.5 py-2"
                    >
                      <div className="text-xs">
                        <span className="mr-2 font-bold text-[#9a6310] tabular-nums">
                          #{formatSerial(e.serialNumber, locale)}
                        </span>
                        <span className="font-semibold text-[#0f1d32]">
                          {getPatientName(patientMap.get(e.patientId), locale)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => transition(e.id, "REINSERT", { actor: "DOCTOR" })}
                        className="inline-flex items-center gap-1 rounded-full bg-[#fef7e6] px-3 py-1 text-[11px] font-semibold text-[#9a6310] hover:bg-amber-100"
                      >
                        <UserCheck className="h-3 w-3" /> {bn ? "ফিরিয়ে নিন" : "Return"}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      {showBreakModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0f1d32]/60 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-3xl border border-[#dce4ee] bg-white p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="font-editorial text-lg font-bold text-[#0f1d32]">
                {bn ? "নামাজ বা বিরতি নিন" : "Take a Break"}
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
                    updateSessionLifecycle(
                      {
                        type: "PAUSE",
                        reasonEn: preset.labelEn,
                        reasonBn: preset.labelBn,
                        durationMinutes: preset.durationMinutes,
                      },
                      "DOCTOR"
                    );
                    setShowBreakModal(false);
                  }}
                  className="flex w-full items-center justify-between rounded-2xl border border-[#dce4ee] p-4 text-left transition hover:border-[#143661] hover:bg-[#f7f9fc]"
                >
                  <div>
                    <div className="text-sm font-bold text-[#0f1d32]">{preset.labelBn}</div>
                    <div className="text-xs text-[#60738e]">{preset.labelEn}</div>
                  </div>
                  <span className="rounded-full bg-[#fef7e6] px-3 py-1 text-xs font-semibold text-[#9a6310]">
                    {formatNumberLocale(preset.durationMinutes, locale)} {bn ? "মিনিট" : "m"}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
