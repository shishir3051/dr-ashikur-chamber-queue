"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  ClipboardList,
  ExternalLink,
  MapPin,
  Monitor,
  SlidersHorizontal,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { AppNav } from "@/components/AppNav";
import { VisitTypeBadge } from "@/components/StatusBadge";
import { formatBdt, formatNumberLocale, formatSerial } from "@/core/bd-utils";
import type { FlowMode, SkipReinsertPolicy, TvNameMasking } from "@/core/types";
import { useClinicStore } from "@/store/clinic-store";

export default function HubPage() {
  const {
    state,
    snapshot,
    summary,
    updateClinicSettings,
    updateChamberSettings,
    setDisplayLocale,
  } = useClinicStore();

  const locale = state.display.locale;
  const bn = locale === "bn";

  const itemDisplayName = (item: { displayName: string | null; displayNameBn: string | null }) =>
    bn ? item.displayNameBn ?? item.displayName : item.displayName;

  const screens = [
    {
      num: bn ? "০১" : "01",
      role: bn ? "সহকারী ডেস্ক" : "Reception",
      title: bn ? "রিসেপশন ও সিরিয়াল ডেস্ক" : "Reception & Serial Desk",
      href: "/reception",
      icon: ClipboardList,
      description: bn
        ? "মোবাইল নম্বরে পরিবারের সদস্য খোঁজা, সরাসরি ও ফোনে সিরিয়াল, নগদ/বিকাশ হিসাব ও থার্মাল স্লিপ প্রিন্ট।"
        : "Family phone lookup, walk-in & phone bookings, Cash/bKash billing, and thermal serial slips.",
    },
    {
      num: bn ? "০২" : "02",
      role: bn ? "চিকিৎসক" : "Doctor",
      title: bn ? "ডাক্তার কনসোল" : "Doctor's Console",
      href: "/doctor",
      icon: Stethoscope,
      description: bn
        ? "এক ক্লিকে পরবর্তী রোগী ডাকা, পুনরায় বেল বাজানো, রিপোর্ট রোগী আগে ডাকা ও ৫ সেকেন্ডে আনডু।"
        : "One-click Call Next, Recall chime, direct Report calling, keyboard shortcuts, and 5-second Undo.",
    },
    {
      num: bn ? "০৩" : "03",
      role: bn ? "ওয়েটিং রুম" : "Waiting Room",
      title: bn ? "ওয়েটিং রুম টিভি পর্দা" : "Waiting Room TV Display",
      href: "/display",
      icon: Monitor,
      description: bn
        ? "বড় বাংলা সিরিয়াল নম্বর, অডিও বেল ও নামাজের বিরতি ব্যানার — রোগীর গোপনীয়তা সুরক্ষিত রেখে।"
        : "High-contrast Bangla/English signage with audio chimes, prayer break banners, and privacy masking.",
    },
  ];

  return (
    <div className="min-h-screen bg-[#f7f9fc]">
      <AppNav />

      {/* AIRY EDITORIAL HERO (exact rhythm & visual language of ashik-mama.vercel.app) */}
      <section className="hero-wash border-b border-[#dce4ee]">
        <div className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-12 sm:px-6 lg:grid-cols-12 lg:py-16">
          {/* Left Editorial Column */}
          <div className="space-y-6 lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full bg-[#e5effb] px-4 py-1.5 text-xs font-semibold text-[#143661]">
              <Sparkles className="h-3.5 w-3.5 text-[#1a8a9d]" />
              <span>
                {bn
                  ? "চেম্বার সিরিয়াল ও কিউ ব্যবস্থাপনা · কুমিল্লা, বাংলাদেশ"
                  : "Chamber Queue & Serial System · Cumilla, Bangladesh"}
              </span>
            </div>

            <h1 className="font-editorial text-4xl font-bold text-[#0f1d32] sm:text-5xl">
              {bn ? (
                <>
                  ডা. আশিকুর রহমান —
                  <br />
                  শান্ত, শৃঙ্খলাপূর্ণ ও
                  <br />
                  আধুনিক চেম্বার সেবা।
                </>
              ) : (
                <>
                  Dr. Ashikur Rahman —
                  <br />
                  Calm, orderly, and
                  <br />
                  modern chamber care.
                </>
              )}
            </h1>

            <p className="max-w-xl text-[15px] leading-relaxed text-[#3a4d68]">
              {bn
                ? "রিসেপশন, ডাক্তার কনসোল ও ওয়েটিং রুম টিভি — তিনটি পর্দার নিখুঁত সমন্বয়ে রোগীদের অপেক্ষা হোক স্বচ্ছ, শান্ত ও নিশ্চিন্ত।"
                : "Three synchronized screens connecting Reception, the Doctor's Console, and the Waiting Room TV so every patient visit flows with quiet clarity."}
            </p>

            {/* Signature Pill CTAs */}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/doctor"
                className="inline-flex items-center gap-2 rounded-full bg-[#143661] px-6 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-[#0d2647]"
              >
                <span>{bn ? "ডাক্তার কনসোল" : "Doctor Console"}</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/reception"
                className="inline-flex items-center gap-2 rounded-full border border-[#c2d0e0] bg-white px-6 py-3 text-sm font-semibold text-[#0f1d32] transition hover:border-[#143661] hover:text-[#143661]"
              >
                <ClipboardList className="h-4 w-4 text-[#1a8a9d]" />
                <span>{bn ? "রিসেপশন ডেস্ক" : "Reception Desk"}</span>
              </Link>
            </div>

            {/* Quiet 3-Column Editorial Stat Row (mirrors ashik-mama hero footer) */}
            <div className="grid grid-cols-3 gap-6 border-t border-[#dce4ee] pt-6">
              <div>
                <div className="text-xs font-semibold text-[#1a8a9d]">
                  {bn ? "অপেক্ষমাণ রোগী" : "Waiting Queue"}
                </div>
                <div className="mt-1 text-lg font-bold text-[#0f1d32] tabular-nums">
                  {formatNumberLocale(summary.countsByStatus.ARRIVED, locale)}{" "}
                  {bn ? "জন" : "patients"}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-[#1a8a9d]">
                  {bn ? "সম্পন্ন ভিজিট" : "Completed"}
                </div>
                <div className="mt-1 text-lg font-bold text-[#0f1d32] tabular-nums">
                  {formatNumberLocale(summary.countsByStatus.COMPLETED, locale)}{" "}
                  {bn ? "জন" : "seen"}
                </div>
              </div>
              <div>
                <div className="text-xs font-semibold text-[#1a8a9d]">
                  {bn ? "শিফট আদায়" : "Shift Collection"}
                </div>
                <div className="mt-1 text-lg font-bold text-[#0f1d32] tabular-nums">
                  {formatBdt(summary.revenue.totalCollected, locale)}
                </div>
              </div>
            </div>
          </div>

          {/* Right Framed Doctor Portrait + Live Queue Card (echoes ashik-mama hero portrait card) */}
          <div className="lg:col-span-5">
            <div className="editorial-frame rounded-3xl p-3">
              <div className="relative overflow-hidden rounded-2xl bg-[#0e2442]">
                {/* Doctor Portrait with soft bottom gradient fade */}
                <div className="relative aspect-[4/3.6] w-full overflow-hidden">
                  <img
                    src="/images/dr-ashikur-rahman.jpg"
                    alt={bn ? state.chamber.doctorNameBn : state.chamber.doctorName}
                    className="h-full w-full object-cover object-top"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0d2240] via-[#0d2240]/35 to-transparent" />

                  {/* Live status pill top-left */}
                  <div className="absolute top-3.5 left-3.5 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-[#0d2240]/75 px-3 py-1 text-[11px] font-semibold text-white backdrop-blur-md">
                    <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                    <span>{bn ? "লাইভ চেম্বার" : "Live Chamber"}</span>
                  </div>

                  {/* Doctor caption pinned cleanly over bottom gradient */}
                  <div className="absolute right-4 bottom-3.5 left-4 flex items-end justify-between gap-3 text-white">
                    <div>
                      <div className="font-editorial text-xl font-bold leading-snug">
                        {bn ? state.chamber.doctorNameBn : state.chamber.doctorName}
                      </div>
                      <div className="text-xs text-sky-100/90">
                        {bn ? "রেজিস্ট্রার, মেডিসিন বিভাগ · কুমেক হাসপাতাল" : "Registrar, Dept. of Medicine · CMCH"}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Integrated Live Queue Strip */}
                <div className="bg-gradient-to-r from-[#0d2240] via-[#143661] to-[#174072] px-5 py-4 text-white">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[11px] font-semibold text-sky-200/90">
                        {bn ? "এখন চলছে" : "Now Serving"}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2.5">
                        <span className="font-editorial text-3xl font-bold leading-none text-white tabular-nums">
                          {snapshot.nowServing
                            ? `#${formatSerial(snapshot.nowServing.serialNumber, locale)}`
                            : "—"}
                        </span>
                        {snapshot.nowServing && itemDisplayName(snapshot.nowServing) && (
                          <span className="text-sm font-semibold text-sky-50">
                            {itemDisplayName(snapshot.nowServing)}
                          </span>
                        )}
                      </div>
                    </div>
                    {snapshot.nowServing && (
                      <VisitTypeBadge
                        type={snapshot.nowServing.visitType}
                        locale={locale}
                        dark
                      />
                    )}
                  </div>

                  {snapshot.upNext.length > 0 && (
                    <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/12 pt-3 text-xs">
                      <span className="shrink-0 font-semibold text-amber-200">
                        {bn ? "পরবর্তী:" : "Up Next:"}
                      </span>
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {snapshot.upNext.map((item) => (
                          <span
                            key={item.entryId}
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 text-[11px] text-white"
                          >
                            <strong className="text-amber-200 tabular-nums">
                              #{formatSerial(item.serialNumber, locale)}
                            </strong>
                            <span>{itemDisplayName(item) ?? ""}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Clean frame footer matching ashik-mama portrait footer */}
              <div className="flex items-center justify-between px-2 pt-3 pb-1 text-xs text-[#60738e]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <MapPin className="h-3.5 w-3.5 text-[#1a8a9d]" />
                  {bn ? "কুমিল্লা · বাংলাদেশ" : "Cumilla · Bangladesh"}
                </span>
                <a
                  href="/display"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#dce4ee] bg-[#f7f9fc] px-2.5 py-1 text-[11px] font-semibold text-[#143661] transition hover:border-[#143661]"
                >
                  <span>{bn ? "পূর্ণ পর্দায় টিভি" : "Full TV"}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 01: THREE COORDINATED SCREENS (soft alt band) */}
      <section className="border-b border-[#dce4ee] bg-[#edf2f8]/65 py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-8 max-w-2xl">
            <div className="text-xs font-semibold text-[#1a8a9d]">
              {bn ? "০১ · তিনটি সমন্বিত পর্দা" : "01 · THREE CONNECTED SCREENS"}
            </div>
            <h2 className="font-editorial mt-1.5 text-3xl font-bold text-[#0f1d32]">
              {bn ? "চেম্বারের সকল স্ক্রিন" : "Chamber Workspaces"}
            </h2>
            <p className="mt-2 text-sm text-[#3a4d68]">
              {bn
                ? "প্রতিটি পর্দা আলাদা ট্যাবে বা আলাদা ডিভাইসে খুলুন — সব তথ্য সাথে সাথে লাইভ আপডেট হবে।"
                : "Open each screen in its own tab or device — updates sync instantly across all screens."}
            </p>
          </div>

          <div className="grid gap-5 lg:grid-cols-3">
            {screens.map((screen) => {
              const Icon = screen.icon;
              return (
                <div
                  key={screen.href}
                  className="editorial-card editorial-card-hover flex flex-col justify-between rounded-2xl p-6"
                >
                  <div>
                    <div className="mb-5 flex items-center justify-between">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#eef4fa] text-[#143661]">
                        <Icon className="h-5 w-5" />
                      </div>
                      <span className="rounded-full bg-[#eef4fa] px-3 py-1 text-[11px] font-semibold text-[#3a4d68]">
                        {screen.num} · {screen.role}
                      </span>
                    </div>
                    <h3 className="font-editorial text-xl font-bold text-[#0f1d32]">
                      {screen.title}
                    </h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#3a4d68]">
                      {screen.description}
                    </p>
                  </div>

                  <div className="mt-6 flex items-center gap-2.5 pt-2">
                    <Link
                      href={screen.href}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#143661] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#0d2647]"
                    >
                      <span>{bn ? "খুলুন" : "Open"}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                    <a
                      href={screen.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1 rounded-full border border-[#dce4ee] bg-white px-4 py-2.5 text-xs font-semibold text-[#3a4d68] transition hover:border-[#143661] hover:text-[#143661]"
                    >
                      <span>{bn ? "নতুন ট্যাব" : "New Tab"}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* SECTION 02: CHAMBER SETTINGS */}
      <section className="py-14">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1a8a9d]">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                <span>{bn ? "০২ · পরিচালনা নীতিমালা" : "02 · CHAMBER POLICIES"}</span>
              </div>
              <h2 className="font-editorial mt-1.5 text-3xl font-bold text-[#0f1d32]">
                {bn ? "চেম্বার সেটিংস" : "Live Chamber Preferences"}
              </h2>
            </div>
            <span className="formula-mono rounded-lg border border-[#dce4ee] bg-white px-3 py-1 text-[11px] font-medium text-[#60738e]">
              S = k log W
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="editorial-card space-y-3 rounded-2xl p-5">
              <div className="text-xs font-semibold text-[#1a8a9d]">
                {bn ? "কলিং পদ্ধতি" : "Calling Flow"}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(["FAST", "STAGING"] as FlowMode[]).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => updateChamberSettings({ flowMode: mode })}
                    className={`rounded-full px-3 py-2 text-xs font-semibold transition ${
                      state.chamber.flowMode === mode
                        ? "bg-[#143661] text-white"
                        : "border border-[#dce4ee] bg-[#f7f9fc] text-[#3a4d68] hover:border-[#c2d0e0]"
                    }`}
                  >
                    {mode === "FAST"
                      ? bn
                        ? "দ্রুত (১ ক্লিক)"
                        : "Fast"
                      : bn
                      ? "স্টেজিং"
                      : "Staging"}
                  </button>
                ))}
              </div>
              <p className="text-xs text-[#60738e]">
                {state.chamber.flowMode === "FAST"
                  ? bn
                    ? "এক ক্লিকে বর্তমান রোগী সম্পন্ন হয়ে পরবর্তী ডাকা হবে।"
                    : "One click completes current and calls next."
                  : bn
                  ? "একজন ভেতরে রেখেই পরবর্তীজনকে দরজায় ডাকা যাবে।"
                  : "Keep one inside while pre-calling next to door."}
              </p>
            </div>

            <div className="editorial-card space-y-3 rounded-2xl p-5">
              <div className="text-xs font-semibold text-[#1a8a9d]">
                {bn ? "টিভিতে নামের গোপনীয়তা" : "TV Privacy Masking"}
              </div>
              <select
                value={state.clinic.tvNameMasking}
                onChange={(e) =>
                  updateClinicSettings({ tvNameMasking: e.target.value as TvNameMasking })
                }
                className="w-full rounded-xl border border-[#dce4ee] bg-[#f7f9fc] px-3 py-2 text-xs font-semibold text-[#0f1d32] focus:border-[#143661] focus:bg-white focus:outline-none"
              >
                <option value="MASKED">
                  {bn ? "আংশিক গোপন (মোঃ ক***)" : "Masked (Md. K***)"}
                </option>
                <option value="SERIAL_ONLY">
                  {bn ? "শুধু সিরিয়াল নম্বর" : "Serial Only"}
                </option>
                <option value="FIRST_NAME">
                  {bn ? "প্রথম নাম" : "First Name"}
                </option>
                <option value="FULL">{bn ? "পূর্ণ নাম" : "Full Name"}</option>
              </select>
              <p className="text-xs text-[#60738e]">
                {bn
                  ? "মোবাইল নম্বর ও ফি কখনোই টিভি পর্দায় পাঠানো হয় না।"
                  : "Phones and fees are never sent to the TV display."}
              </p>
            </div>

            <div className="editorial-card space-y-3 rounded-2xl p-5">
              <div className="text-xs font-semibold text-[#1a8a9d]">
                {bn ? "অনুপস্থিত ফিরলে নিয়ম" : "Skipped Re-Insert"}
              </div>
              <select
                value={state.clinic.skipReinsertPolicy}
                onChange={(e) =>
                  updateClinicSettings({
                    skipReinsertPolicy: e.target.value as SkipReinsertPolicy,
                  })
                }
                className="w-full rounded-xl border border-[#dce4ee] bg-[#f7f9fc] px-3 py-2 text-xs font-semibold text-[#0f1d32] focus:border-[#143661] focus:bg-white focus:outline-none"
              >
                <option value="AFTER_N">
                  {bn ? "২ জন রোগীর পরে বসবে" : "After 2 Waiting"}
                </option>
                <option value="IMMEDIATE">
                  {bn ? "তাৎক্ষণিক পরবর্তী" : "Immediate Next"}
                </option>
                <option value="END_OF_QUEUE">
                  {bn ? "তালিকার শেষে" : "End of Queue"}
                </option>
              </select>
              <p className="text-xs text-[#60738e]">
                {bn
                  ? "স্লিপের সিরিয়াল নম্বর অপরিবর্তিত থাকে।"
                  : "Printed serial number stays immutable."}
              </p>
            </div>

            <div className="editorial-card space-y-3 rounded-2xl p-5">
              <div className="text-xs font-semibold text-[#1a8a9d]">
                {bn ? "ভাষা ও সহকারী কন্ট্রোল" : "Language & Proxy"}
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {(["bn", "en"] as const).map((loc) => (
                  <button
                    key={loc}
                    type="button"
                    onClick={() => setDisplayLocale(loc)}
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition ${
                      locale === loc
                        ? "bg-[#143661] text-white"
                        : "border border-[#dce4ee] bg-[#f7f9fc] text-[#3a4d68]"
                    }`}
                  >
                    {loc === "bn" ? "বাংলা" : "English"}
                  </button>
                ))}
              </div>
              <label className="flex cursor-pointer items-center justify-between gap-2 pt-1 text-xs font-semibold text-[#3a4d68]">
                <span>{bn ? "সহকারী কলিং বার" : "Assistant Proxy Bar"}</span>
                <input
                  type="checkbox"
                  checked={state.clinic.proxyDoctorControlsEnabled}
                  onChange={(e) =>
                    updateClinicSettings({ proxyDoctorControlsEnabled: e.target.checked })
                  }
                  className="h-4 w-4 rounded accent-[#143661]"
                />
              </label>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
