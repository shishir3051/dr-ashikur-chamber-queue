"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Coffee,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Wifi,
} from "lucide-react";
import { VisitTypeBadge } from "@/components/StatusBadge";
import {
  formatNumberLocale,
  formatSerial,
  formatTimeClock,
  toBanglaDigits,
} from "@/core/bd-utils";
import { clinicAudioAnnouncer } from "@/lib/audio-announcer";
import { useClinicStore } from "@/store/clinic-store";

interface WakeLockSentinelLike {
  release: () => Promise<void>;
}

export default function WaitingRoomDisplayPage() {
  const { snapshot, hydrated, setDisplayLocale } = useClinicStore();
  const locale = snapshot.chamber.locale;
  const bn = locale === "bn";

  const [audioStarted, setAudioStarted] = useState(false);
  const [muted, setMuted] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [flashing, setFlashing] = useState(false);
  const [clockText, setClockText] = useState("");
  const [isOnline, setIsOnline] = useState(true);

  const lastAnnouncedSeqRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      const raw = now.toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
        timeZone: "Asia/Dhaka",
      });
      setClockText(locale === "bn" ? toBanglaDigits(raw) : raw);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [locale]);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  const requestWakeLock = async () => {
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
      };
      if (nav.wakeLock) {
        wakeLockRef.current = await nav.wakeLock.request("screen");
      }
    } catch {
      // Unsupported browser or denied
    }
  };

  useEffect(() => {
    const onVisChange = () => {
      if (document.visibilityState === "visible" && audioStarted) {
        void requestWakeLock();
      }
    };
    document.addEventListener("visibilitychange", onVisChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisChange);
      void wakeLockRef.current?.release?.();
    };
  }, [audioStarted]);

  useEffect(() => {
    if (!hydrated) return;

    if (lastAnnouncedSeqRef.current === null) {
      lastAnnouncedSeqRef.current = snapshot.announcementSeq;
      return;
    }

    if (snapshot.announcementSeq > lastAnnouncedSeqRef.current) {
      lastAnnouncedSeqRef.current = snapshot.announcementSeq;
      const called = snapshot.nowServing;
      if (!called) return;

      const calledMs = called.calledAt ? new Date(called.calledAt).getTime() : Date.now();
      if (Date.now() - calledMs > 60_000) return;

      setFlashing(false);
      window.requestAnimationFrame(() => setFlashing(true));
      const flashTimer = window.setTimeout(() => setFlashing(false), 3600);

      if (audioStarted && !muted) {
        clinicAudioAnnouncer.enqueue({
          serialNumber: called.serialNumber,
          roomLabel: bn ? snapshot.chamber.nameBn : snapshot.chamber.name,
          locale,
          isEmergency: called.isEmergency,
        });
      }

      return () => window.clearTimeout(flashTimer);
    }
  }, [
    hydrated,
    snapshot.announcementSeq,
    snapshot.nowServing,
    snapshot.chamber.name,
    snapshot.chamber.nameBn,
    audioStarted,
    muted,
    locale,
    bn,
  ]);

  const handleStartDisplay = async () => {
    await clinicAudioAnnouncer.unlock();
    await requestWakeLock();
    setAudioStarted(true);
    setMuted(false);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore fullscreen restrictions
    }
  };

  const itemDisplayName = (item: { displayName: string | null; displayNameBn: string | null }) =>
    bn ? item.displayNameBn ?? item.displayName : item.displayName;

  const t = bn
    ? {
        nowServing: "এখন চলছে",
        nowCalling: "এখন ডাকা হচ্ছে",
        insideRoom: "চেম্বারের ভেতরে",
        upNext: "পরবর্তী সিরিয়াল",
        waitingList: "অপেক্ষমাণ তালিকা",
        waitingTotal: "মোট অপেক্ষমাণ",
        completedTotal: "সম্পন্ন",
        estWait: "সম্ভাব্য সময়",
        min: "মিনিট",
        recalled: "পুনরায় ডাকা হচ্ছে",
        emergency: "জরুরি রোগী",
        pleaseProceed: "অনুগ্রহ করে চেম্বারে প্রবেশ করুন",
        waitingEmpty: "কোনো রোগী অপেক্ষমাণ নেই",
        readyStandby: "পরবর্তী সিরিয়ালের জন্য প্রস্তুত",
        scheduledTitle: "চেম্বার শীঘ্রই শুরু হবে",
        scheduledSub: "অনুগ্রহ করে রিসেপশনে আপনার সিরিয়াল নিশ্চিত করুন",
        closedTitle: "আজকের চেম্বার শেষ হয়েছে",
        closedSub: "আসার জন্য ধন্যবাদ — সুস্থ থাকুন",
        resumeAt: "সম্ভাব্য পুনরায় শুরু",
        live: "লাইভ",
        offline: "অফলাইন",
        hub: "মূল পাতা",
      }
    : {
        nowServing: "Now Serving",
        nowCalling: "Now Calling",
        insideRoom: "Inside Chamber",
        upNext: "Up Next",
        waitingList: "Waiting Queue",
        waitingTotal: "Total Waiting",
        completedTotal: "Completed",
        estWait: "Est. Wait",
        min: "min",
        recalled: "Recalling Patient",
        emergency: "Emergency Priority",
        pleaseProceed: "Please proceed to the chamber",
        waitingEmpty: "No patients currently waiting",
        readyStandby: "Standing by for next serial",
        scheduledTitle: "Chamber Shift Starting Soon",
        scheduledSub: "Check-in is open at the Reception Desk",
        closedTitle: "Chamber Session Closed",
        closedSub: "Thank you for visiting — take care",
        resumeAt: "Expected resume",
        live: "LIVE",
        offline: "OFFLINE",
        hub: "Overview",
      };

  const sessionStatus = snapshot.session?.status ?? "CLOSED";
  const estPerPatient = snapshot.session?.estimatedMinutesPerPatient ?? 8;

  return (
    <div className="relative flex min-h-screen flex-col justify-between overflow-hidden bg-[#0c1f3a] bg-gradient-to-br from-[#0a1b33] via-[#112c52] to-[#0b1e38] p-[3.5vmin] text-slate-50 select-none">
      <div className="tv-grid-bg pointer-events-none absolute inset-0" />
      <div className="pointer-events-none absolute -top-44 -left-44 h-[520px] w-[520px] rounded-full bg-[#1a8a9d]/20 blur-[140px]" />
      <div className="pointer-events-none absolute -right-44 -bottom-44 h-[520px] w-[520px] rounded-full bg-[#1d4e89]/30 blur-[140px]" />

      {/* Dignified Editorial Audio Unlock Overlay (echoes ashik-mama gift modal) */}
      {!audioStarted && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0a1b33]/92 p-6 backdrop-blur-md">
          <div className="w-full max-w-lg rounded-3xl border border-white/15 bg-gradient-to-b from-[#143661] to-[#0e2442] p-8 text-center shadow-2xl">
            <img
              src="/images/dr-ashikur-rahman.jpg"
              alt={bn ? snapshot.chamber.doctorNameBn : snapshot.chamber.doctorName}
              className="mx-auto mb-4 h-20 w-20 rounded-2xl object-cover object-top shadow-xl ring-2 ring-white/25"
            />
            <h1 className="font-editorial text-2xl font-bold text-white">
              {bn ? "ওয়েটিং রুম টিভি পর্দা" : "Waiting Room TV Display"}
            </h1>
            <p className="mt-1 text-sm font-medium text-sky-200">
              {bn ? snapshot.chamber.doctorNameBn : snapshot.chamber.doctorName}
            </p>
            <p className="mt-3 text-sm leading-relaxed text-slate-300">
              {bn
                ? "সিরিয়াল ডাকার অডিও বেল, ভয়েস ঘোষণা ও স্ক্রিন চালু রাখার জন্য নিচের বাটনে একবার ক্লিক করুন।"
                : "Click once to enable audio chimes, voice announcements, and screen Wake Lock."}
            </p>
            <button
              type="button"
              onClick={handleStartDisplay}
              className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-full bg-white px-6 py-3.5 text-sm font-bold text-[#143661] shadow-lg transition hover:bg-sky-50"
            >
              <Volume2 className="h-4 w-4" />
              {bn ? "ডিসপ্লে ও অডিও বেল চালু করুন" : "Start Display & Enable Audio"}
            </button>
            <button
              type="button"
              onClick={() => {
                setAudioStarted(true);
                setMuted(true);
              }}
              className="mt-3 text-xs font-medium text-slate-300 hover:text-white"
            >
              {bn ? "শব্দ ছাড়াই চালু করুন" : "Continue muted"}
            </button>
          </div>
        </div>
      )}

      {/* HEADER */}
      <header className="relative z-10 flex flex-wrap items-center justify-between gap-4 border-b border-white/12 pb-4">
        <div className="flex items-center gap-4">
          <img
            src="/images/dr-ashikur-rahman.jpg"
            alt={bn ? snapshot.chamber.doctorNameBn : snapshot.chamber.doctorName}
            className="hidden h-16 w-16 shrink-0 rounded-2xl object-cover object-top shadow-lg ring-2 ring-white/25 sm:block"
          />
          <div>
            <h1 className="font-editorial text-2xl font-bold text-white sm:text-3xl lg:text-4xl">
              {bn ? snapshot.chamber.doctorNameBn : snapshot.chamber.doctorName}
            </h1>
            <p className="mt-0.5 text-sm text-sky-200/90">
              {bn ? snapshot.chamber.doctorSpecialtyBn : snapshot.chamber.doctorSpecialty}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="text-2xl font-bold text-white tabular-nums sm:text-3xl">
            {clockText}
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${
                isOnline
                  ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                  : "border-rose-400/40 bg-rose-500/20 text-rose-200"
              }`}
            >
              <Wifi className="h-3.5 w-3.5" />
              {isOnline ? t.live : t.offline}
            </span>

            <button
              type="button"
              onClick={() => setDisplayLocale(bn ? "en" : "bn")}
              className="rounded-full border border-white/18 bg-white/8 px-3.5 py-1 text-xs font-semibold text-white hover:bg-white/15"
            >
              {bn ? "English" : "বাংলা"}
            </button>

            <button
              type="button"
              onClick={() => {
                if (muted) void clinicAudioAnnouncer.unlock();
                setMuted((m) => !m);
              }}
              className="rounded-full border border-white/18 bg-white/8 p-1.5 text-slate-100 hover:bg-white/15"
            >
              {muted ? (
                <VolumeX className="h-4 w-4 text-rose-300" />
              ) : (
                <Volume2 className="h-4 w-4 text-sky-200" />
              )}
            </button>

            <button
              type="button"
              onClick={toggleFullscreen}
              className="rounded-full border border-white/18 bg-white/8 p-1.5 text-slate-100 hover:bg-white/15"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>

            <Link
              href="/"
              className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/6 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-white/15"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> {t.hub}
            </Link>
          </div>
        </div>
      </header>

      {/* BODY */}
      <main className="relative z-10 my-5 grid flex-1 gap-6 lg:grid-cols-12">
        {sessionStatus === "PAUSED" ? (
          <div className="col-span-12 flex flex-col items-center justify-center rounded-3xl border border-amber-300/30 bg-amber-400/10 p-10 text-center backdrop-blur-sm">
            <div className="mb-5 flex h-18 w-18 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-200">
              <Coffee className="h-10 w-10" />
            </div>
            <h2 className="font-editorial text-4xl font-bold text-amber-100 sm:text-5xl">
              {bn
                ? snapshot.session?.pauseReasonBn ?? "সংক্ষিপ্ত বিরতি"
                : snapshot.session?.pauseReason ?? "Short Break"}
            </h2>
            {snapshot.session?.pauseResumeAt && (
              <p className="mt-4 text-xl font-semibold text-white">
                {t.resumeAt}:{" "}
                <span className="text-amber-200">
                  {formatTimeClock(snapshot.session.pauseResumeAt, locale)}
                </span>
              </p>
            )}
          </div>
        ) : sessionStatus === "SCHEDULED" || sessionStatus === "CLOSED" ? (
          <div className="col-span-12 flex flex-col items-center justify-center rounded-3xl border border-white/12 bg-white/[0.04] p-10 text-center backdrop-blur-sm">
            <h2 className="font-editorial text-4xl font-bold text-white sm:text-5xl">
              {sessionStatus === "SCHEDULED" ? t.scheduledTitle : t.closedTitle}
            </h2>
            <p className="mt-4 text-xl text-sky-200">
              {sessionStatus === "SCHEDULED" ? t.scheduledSub : t.closedSub}
            </p>
          </div>
        ) : (
          <>
            {/* LEFT 7 COLS: NOW SERVING */}
            <section className="flex flex-col gap-4 lg:col-span-7">
              <div
                className={`relative flex flex-1 flex-col items-center justify-center rounded-3xl border p-8 text-center backdrop-blur-md transition ${
                  snapshot.nowServing?.isEmergency
                    ? "border-rose-400/55 bg-gradient-to-b from-rose-950/70 to-[#0d2240]/92"
                    : "border-white/18 bg-gradient-to-b from-[#163a68]/85 to-[#0d2240]/92"
                } ${flashing ? "animate-tv-flash" : "shadow-2xl shadow-black/35"}`}
              >
                <div className="mb-3 inline-flex items-center gap-2.5 rounded-full border border-white/15 bg-white/10 px-5 py-1.5">
                  <span
                    className={`h-2.5 w-2.5 rounded-full ${
                      snapshot.nowServing?.isEmergency
                        ? "bg-rose-400 animate-ping"
                        : "bg-emerald-400 animate-pulse"
                    }`}
                  />
                  <span className="font-editorial text-xl font-bold text-sky-100 sm:text-2xl">
                    {snapshot.chamber.flowMode === "STAGING" ? t.nowCalling : t.nowServing}
                  </span>
                </div>

                {snapshot.nowServing ? (
                  <>
                    <div className="font-editorial my-2 text-[8.5rem] font-bold leading-none text-white tabular-nums sm:text-[11.5rem] lg:text-[13rem]">
                      {formatSerial(snapshot.nowServing.serialNumber, locale)}
                    </div>

                    {itemDisplayName(snapshot.nowServing) && (
                      <div className="font-editorial mt-2 text-2xl font-bold text-sky-50 sm:text-4xl">
                        {itemDisplayName(snapshot.nowServing)}
                      </div>
                    )}

                    <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
                      <VisitTypeBadge
                        type={snapshot.nowServing.visitType}
                        locale={locale}
                        dark
                      />
                      {snapshot.nowServing.isEmergency && (
                        <span className="rounded-full border border-rose-400/50 bg-rose-500/30 px-3.5 py-1 text-xs font-bold text-rose-100">
                          {t.emergency}
                        </span>
                      )}
                      {snapshot.nowServing.recallCount > 0 && (
                        <span className="rounded-full border border-amber-300/45 bg-amber-400/20 px-3.5 py-1 text-xs font-bold text-amber-100">
                          {t.recalled} ({formatNumberLocale(snapshot.nowServing.recallCount, locale)})
                        </span>
                      )}
                    </div>

                    <p className="mt-6 text-base text-sky-200/90 sm:text-lg">
                      {t.pleaseProceed} ·{" "}
                      {bn ? snapshot.chamber.nameBn : snapshot.chamber.name}
                    </p>
                  </>
                ) : (
                  <div className="font-editorial py-16 text-2xl font-bold text-slate-300">
                    {t.readyStandby}
                  </div>
                )}
              </div>

              {snapshot.chamber.flowMode === "STAGING" && snapshot.inRoom && (
                <div className="flex items-center justify-between rounded-2xl border border-emerald-400/30 bg-emerald-950/55 px-6 py-4">
                  <div className="flex items-center gap-4">
                    <span className="text-sm font-semibold text-emerald-200">{t.insideRoom}</span>
                    <span className="font-editorial text-3xl font-bold text-white tabular-nums">
                      #{formatSerial(snapshot.inRoom.serialNumber, locale)}
                    </span>
                    {itemDisplayName(snapshot.inRoom) && (
                      <span className="text-lg font-medium text-white">
                        {itemDisplayName(snapshot.inRoom)}
                      </span>
                    )}
                  </div>
                  <VisitTypeBadge type={snapshot.inRoom.visitType} locale={locale} dark />
                </div>
              )}
            </section>

            {/* RIGHT 5 COLS: UP NEXT & WAITING */}
            <section className="flex flex-col gap-5 lg:col-span-5">
              <div className="rounded-3xl border border-white/15 bg-white/[0.06] p-5 backdrop-blur-sm">
                <div className="mb-3.5 flex items-center justify-between">
                  <h2 className="font-editorial text-lg font-bold text-amber-200">
                    {t.upNext}
                  </h2>
                  <span className="rounded-full bg-white/10 px-3 py-0.5 text-xs font-medium text-sky-100">
                    {t.estWait} ~{formatNumberLocale(estPerPatient, locale)} {t.min}
                  </span>
                </div>

                {snapshot.upNext.length === 0 ? (
                  <div className="py-5 text-center text-sm text-slate-300">{t.waitingEmpty}</div>
                ) : (
                  <div className="space-y-3">
                    {snapshot.upNext.map((item, idx) => (
                      <div
                        key={item.entryId}
                        className={`flex items-center justify-between rounded-2xl border px-5 py-4 ${
                          idx === 0
                            ? "border-amber-300/40 bg-[#0c1f3a]/90"
                            : "border-white/12 bg-[#0c1f3a]/55"
                        }`}
                      >
                        <div className="flex items-center gap-4">
                          <span
                            className={`font-editorial text-4xl font-bold tabular-nums sm:text-5xl ${
                              item.isEmergency ? "text-rose-400" : "text-amber-200"
                            }`}
                          >
                            {formatSerial(item.serialNumber, locale)}
                          </span>
                          <div>
                            {itemDisplayName(item) && (
                              <div className="text-lg font-bold text-white sm:text-xl">
                                {itemDisplayName(item)}
                              </div>
                            )}
                            <div className="mt-1 flex items-center gap-2">
                              <VisitTypeBadge type={item.visitType} locale={locale} dark />
                            </div>
                          </div>
                        </div>
                        <span className="text-xs font-medium text-sky-200/80 tabular-nums">
                          ~{formatNumberLocale((idx + 1) * estPerPatient, locale)} {t.min}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-1 flex-col rounded-3xl border border-white/12 bg-white/[0.04] p-5 backdrop-blur-sm">
                <div className="mb-3.5 flex items-center justify-between">
                  <h2 className="font-editorial text-base font-bold text-sky-100">
                    {t.waitingList}
                  </h2>
                  <span className="text-xs font-semibold text-sky-200/80 tabular-nums">
                    {t.waitingTotal}: {formatNumberLocale(snapshot.waitingCount, locale)}{" "}
                    {bn ? "জন" : ""}
                  </span>
                </div>

                {snapshot.waiting.length === 0 ? (
                  <div className="flex flex-1 items-center justify-center text-sm text-slate-400">
                    {snapshot.upNext.length > 0 ? "—" : t.waitingEmpty}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {snapshot.waiting.slice(0, 8).map((item) => (
                      <div
                        key={item.entryId}
                        className="flex items-center justify-between rounded-2xl border border-white/10 bg-[#0c1f3a]/70 px-4 py-3"
                      >
                        <div className="flex items-center gap-3 overflow-hidden">
                          <span className="font-editorial text-2xl font-bold text-sky-200 tabular-nums">
                            {formatSerial(item.serialNumber, locale)}
                          </span>
                          {itemDisplayName(item) && (
                            <span className="truncate text-sm font-medium text-white/95">
                              {itemDisplayName(item)}
                            </span>
                          )}
                        </div>
                        <VisitTypeBadge type={item.visitType} locale={locale} dark />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        )}
      </main>

      <footer className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/12 pt-3 text-xs text-sky-200/75">
        <div>
          {snapshot.session
            ? bn
              ? snapshot.session.shiftNameBn
              : snapshot.session.shiftName
            : ""}
        </div>
        <div className="flex items-center gap-4 tabular-nums">
          <span>
            {t.completedTotal}: {formatNumberLocale(snapshot.completedCount, locale)}
          </span>
          <span>
            {t.waitingTotal}: {formatNumberLocale(snapshot.waitingCount, locale)}
          </span>
        </div>
      </footer>
    </div>
  );
}
