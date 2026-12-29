"use client";

import React from "react";
import type {
  Locale,
  PaymentMethod,
  PaymentStatus,
  Priority,
  QueueStatus,
  SessionStatus,
  VisitType,
} from "@/core/types";

export function VisitTypeBadge({
  type,
  locale = "bn",
  dark = false,
}: {
  type: VisitType;
  locale?: Locale;
  dark?: boolean;
}) {
  const labels: Record<VisitType, { en: string; bn: string; light: string; dark: string }> = {
    NEW: {
      en: "New",
      bn: "নতুন রোগী",
      light: "bg-[#e5effb] text-[#143661] border-[#c2d0e0]",
      dark: "bg-sky-400/18 text-sky-100 border-sky-300/30",
    },
    FOLLOW_UP: {
      en: "Follow-up",
      bn: "ফলো-আপ",
      light: "bg-[#e6f6f9] text-[#126877] border-[#b7e2ea]",
      dark: "bg-teal-400/20 text-teal-100 border-teal-300/30",
    },
    REPORT: {
      en: "Report",
      bn: "রিপোর্ট",
      light: "bg-[#f3efff] text-[#5b3ea6] border-[#d8cef7]",
      dark: "bg-violet-400/22 text-violet-100 border-violet-300/35",
    },
  };

  const cfg = labels[type];
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
        dark ? cfg.dark : cfg.light
      }`}
    >
      {locale === "bn" ? cfg.bn : cfg.en}
    </span>
  );
}

export function PriorityBadge({
  priority,
  locale = "bn",
  dark = false,
}: {
  priority: Priority;
  locale?: Locale;
  dark?: boolean;
}) {
  if (priority === 0) return null;
  if (priority === 2) {
    return (
      <span
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${
          dark
            ? "border-rose-400/50 bg-rose-500/25 text-rose-100"
            : "border-rose-200 bg-rose-50 text-rose-700"
        }`}
      >
        <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
        {locale === "bn" ? "জরুরি" : "Emergency"}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
        dark
          ? "border-sky-300/35 bg-sky-400/15 text-sky-100"
          : "border-[#c2d0e0] bg-[#eef4fa] text-[#143661]"
      }`}
      title={
        locale === "bn"
          ? "বিশেষ অগ্রাধিকার (টিভি পর্দায় জরুরি হিসেবে দেখাবে না)"
          : "Silent Priority (Does not display Emergency label on TV)"
      }
    >
      ★ {locale === "bn" ? "অগ্রাধিকার" : "Priority"}
    </span>
  );
}

export function QueueStatusBadge({
  status,
  locale = "bn",
}: {
  status: QueueStatus;
  locale?: Locale;
}) {
  const map: Record<QueueStatus, { en: string; bn: string; cls: string }> = {
    BOOKED: { en: "Booked", bn: "ফোনে বুকড", cls: "bg-[#f1f5f9] text-[#60738e] border-[#dce4ee]" },
    ARRIVED: { en: "Waiting", bn: "অপেক্ষমাণ", cls: "bg-[#e6f6f9] text-[#126877] border-[#b7e2ea]" },
    CALLED: { en: "Called", bn: "ডাকা হয়েছে", cls: "bg-[#fef7e6] text-[#9a6310] border-[#f2d699]" },
    IN_ROOM: { en: "In Room", bn: "চেম্বারে", cls: "bg-emerald-50 text-emerald-800 border-emerald-200" },
    SKIPPED: { en: "Skipped", bn: "অনুপস্থিত", cls: "bg-orange-50 text-orange-700 border-orange-200" },
    COMPLETED: { en: "Done", bn: "সম্পন্ন", cls: "bg-[#f1f5f9] text-[#60738e] border-[#dce4ee]" },
    CANCELLED: { en: "Cancelled", bn: "বাতিল", cls: "bg-rose-50 text-rose-600 border-rose-200" },
    NO_SHOW: { en: "No-Show", bn: "আসেননি", cls: "bg-[#f1f5f9] text-[#60738e] border-[#dce4ee]" },
  };
  const cfg = map[status];
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${cfg.cls}`}>
      {locale === "bn" ? cfg.bn : cfg.en}
    </span>
  );
}

export function PaymentBadge({
  status,
  method,
  locale = "bn",
}: {
  status: PaymentStatus;
  method: PaymentMethod | null;
  locale?: Locale;
}) {
  if (status === "PAID") {
    const label =
      locale === "bn"
        ? method === "MFS"
          ? "পরিশোধ · বিকাশ"
          : method === "CARD"
          ? "পরিশোধ · কার্ড"
          : "পরিশোধ · নগদ"
        : method === "MFS"
        ? "Paid · bKash"
        : method === "CARD"
        ? "Paid · Card"
        : "Paid · Cash";
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
        {label}
      </span>
    );
  }
  if (status === "WAIVED") {
    return (
      <span className="inline-flex items-center rounded-full border border-[#d8cef7] bg-[#f3efff] px-2.5 py-0.5 text-[11px] font-semibold text-[#5b3ea6]">
        {locale === "bn" ? "ফ্রি · মওকুফ" : "Free · Waived"}
      </span>
    );
  }
  if (status === "REFUNDED") {
    return (
      <span className="inline-flex items-center rounded-full border border-[#dce4ee] bg-[#eef4fa] px-2.5 py-0.5 text-[11px] font-semibold text-[#60738e]">
        {locale === "bn" ? "ফেরত" : "Refunded"}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-[#f2d699] bg-[#fef7e6] px-2.5 py-0.5 text-[11px] font-semibold text-[#9a6310]">
      {locale === "bn" ? "বকেয়া" : "Unpaid"}
    </span>
  );
}

export function SessionStatusPill({
  status,
  locale = "bn",
}: {
  status: SessionStatus;
  locale?: Locale;
}) {
  const styles: Record<SessionStatus, string> = {
    OPEN: "bg-emerald-50 text-emerald-700 border-emerald-200",
    PAUSED: "bg-amber-50 text-amber-800 border-amber-200",
    SCHEDULED: "bg-[#e6f6f9] text-[#126877] border-[#b7e2ea]",
    CLOSED: "bg-[#eef4fa] text-[#60738e] border-[#dce4ee]",
  };
  const dot: Record<SessionStatus, string> = {
    OPEN: "bg-emerald-500 animate-pulse",
    PAUSED: "bg-amber-500",
    SCHEDULED: "bg-[#1a8a9d]",
    CLOSED: "bg-slate-400",
  };
  const label: Record<SessionStatus, { bn: string; en: string }> = {
    OPEN: { bn: "চেম্বার চালু", en: "Open" },
    PAUSED: { bn: "বিরতি", en: "Paused" },
    SCHEDULED: { bn: "নির্ধারিত", en: "Scheduled" },
    CLOSED: { bn: "সমাপ্ত", en: "Closed" },
  };
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${styles[status]}`}
    >
      <span className={`h-2 w-2 rounded-full ${dot[status]}`} />
      {locale === "bn" ? label[status].bn : label[status].en}
    </span>
  );
}
