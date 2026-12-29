"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ExternalLink, Globe, Monitor, RotateCcw } from "lucide-react";
import { getActiveSession } from "@/core/queue-engine";
import { useClinicStore } from "@/store/clinic-store";

export function AppNav() {
  const pathname = usePathname();
  const { state, lastError, clearError, resetDemoData, setDisplayLocale } = useClinicStore();
  const session = getActiveSession(state);
  const locale = state.display.locale;
  const bn = locale === "bn";

  const links = [
    { href: "/", label: bn ? "মূল পাতা" : "Overview" },
    { href: "/reception", label: bn ? "রিসেপশন" : "Reception" },
    { href: "/doctor", label: bn ? "ডাক্তার কনসোল" : "Doctor Console" },
    { href: "/display", label: bn ? "টিভি মনিটর" : "TV Monitor" },
  ];

  const statusText =
    session?.status === "OPEN"
      ? bn
        ? "চেম্বার চালু"
        : "Chamber Open"
      : session?.status === "PAUSED"
      ? bn
        ? "বিরতি চলছে"
        : "On Break"
      : session?.status === "SCHEDULED"
      ? bn
        ? "অগ্রিম বুকিং চালু"
        : "Booking Open"
      : bn
      ? "শিফট সমাপ্ত"
      : "Closed";

  const statusDot =
    session?.status === "OPEN"
      ? "bg-emerald-500"
      : session?.status === "PAUSED"
      ? "bg-amber-500"
      : session?.status === "SCHEDULED"
      ? "bg-[#1a8a9d]"
      : "bg-slate-400";

  return (
    <header className="sticky top-0 z-30">
      {/* Subtle 2px signature top navy accent line */}
      <div className="h-[2.5px] w-full bg-gradient-to-r from-[#143661] via-[#1a8a9d] to-[#143661]" />

      {/* Whisper-quiet utility bar (matches ashik-mama.vercel.app) */}
      <div className="border-b border-[#dce4ee]/80 bg-[#f7f9fc]/95">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-1.5 text-xs text-[#60738e] sm:px-6">
          <div className="flex items-center gap-2.5 truncate">
            <span className={`h-2 w-2 shrink-0 rounded-full ${statusDot}`} />
            <span className="font-medium text-[#3a4d68]">
              {bn ? state.chamber.doctorNameBn : state.chamber.doctorName}
            </span>
            <span className="hidden text-[#c2d0e0] sm:inline">·</span>
            <span className="hidden sm:inline">
              {bn ? state.clinic.addressBn : state.clinic.address.split("(")[0].trim()}
            </span>
            <span className="text-[#c2d0e0]">·</span>
            <span className="font-semibold text-[#1a8a9d]">{statusText}</span>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <button
              type="button"
              onClick={resetDemoData}
              className="hidden items-center gap-1 text-[11px] font-medium text-[#60738e] transition hover:text-[#143661] sm:inline-flex"
              title={bn ? "ডেমো রিসেট করুন" : "Reset demo state"}
            >
              <RotateCcw className="h-3 w-3" />
              <span>{bn ? "রিসেট" : "Reset"}</span>
            </button>

            <button
              type="button"
              onClick={() => setDisplayLocale(bn ? "en" : "bn")}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#c2d0e0] bg-white px-3 py-0.5 text-[11px] font-semibold text-[#0f1d32] transition hover:border-[#143661] hover:text-[#143661]"
            >
              <Globe className="h-3 w-3 text-[#143661]" />
              <span>{bn ? "View in English" : "বাংলায় দেখুন"}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main Frosted Editorial Header */}
      <div className="glass-header border-b border-[#dce4ee]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="group flex items-center gap-3">
            <img
              src="/images/dr-ashikur-rahman.jpg"
              alt={bn ? state.chamber.doctorNameBn : state.chamber.doctorName}
              className="h-10 w-10 rounded-xl object-cover object-top shadow-xs ring-1 ring-[#143661]/20 transition group-hover:ring-[#143661]/45"
            />
            <div className="leading-snug">
              <div className="font-editorial text-base font-bold text-[#0f1d32]">
                {bn ? state.chamber.doctorNameBn : state.chamber.doctorName}
              </div>
              <p className="text-[11px] text-[#60738e]">
                {bn ? "মেডিসিন ও থাইরয়েড চেম্বার" : "Medicine & Thyroid Chamber"}
              </p>
            </div>
          </Link>

          {/* Calm editorial text navigation */}
          <nav className="flex items-center gap-1 sm:gap-2">
            {links.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition sm:text-[13px] ${
                    active
                      ? "bg-[#e5effb] text-[#143661]"
                      : "text-[#3a4d68] hover:bg-[#eef4fa] hover:text-[#0f1d32]"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          {/* Single dignified primary pill CTA */}
          <a
            href="/display"
            target="_blank"
            rel="noopener noreferrer"
            className="hidden items-center gap-2 rounded-full bg-[#143661] px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-[#0d2647] md:inline-flex"
          >
            <Monitor className="h-3.5 w-3.5" />
            <span>{bn ? "টিভি পর্দা খুলুন" : "Open TV Screen"}</span>
            <ExternalLink className="h-3 w-3 opacity-80" />
          </a>
        </div>
      </div>

      {lastError && (
        <div className="border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs font-medium text-rose-800 sm:px-6">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
            <span>{lastError}</span>
            <button
              type="button"
              onClick={clearError}
              className="rounded-full bg-rose-100 px-3 py-0.5 text-xs font-bold text-rose-800 hover:bg-rose-200"
            >
              {bn ? "বন্ধ করুন" : "Dismiss"}
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
