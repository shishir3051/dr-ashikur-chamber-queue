"use client";

import React, { useState } from "react";
import { Printer, X } from "lucide-react";
import {
  formatBdPhoneLocal,
  formatBdt,
  formatNumberLocale,
  formatSerial,
  formatTimeClock,
} from "@/core/bd-utils";
import type { Chamber, ChamberSession, ClinicSettings, Locale, Patient, QueueEntry } from "@/core/types";
import { getPatientName } from "@/lib/i18n";

interface ThermalSlipModalProps {
  clinic: ClinicSettings;
  chamber: Chamber;
  session: ChamberSession;
  patient: Patient;
  entry: QueueEntry;
  waitingAhead: number;
  estMinutesPerPatient: number;
  onClose: () => void;
}

export function ThermalSlipModal({
  clinic,
  chamber,
  session,
  patient,
  entry,
  waitingAhead,
  estMinutesPerPatient,
  onClose,
}: ThermalSlipModalProps) {
  const [paperWidth, setPaperWidth] = useState<"58mm" | "80mm">("58mm");
  const [locale, setLocale] = useState<Locale>(clinic.defaultLocale);

  const visitLabel =
    locale === "bn"
      ? entry.visitType === "NEW"
        ? "নতুন রোগী"
        : entry.visitType === "FOLLOW_UP"
        ? "ফলো-আপ"
        : "রিপোর্ট দেখানো"
      : entry.visitType === "NEW"
      ? "New Patient"
      : entry.visitType === "FOLLOW_UP"
      ? "Follow-up"
      : "Report Showing";

  const paymentLabel =
    entry.paymentStatus === "PAID"
      ? locale === "bn"
        ? `পরিশোধিত (${entry.paymentMethod === "MFS" ? "বিকাশ/MFS" : "নগদ"})`
        : `PAID (${entry.paymentMethod === "MFS" ? "bKash/MFS" : entry.paymentMethod ?? "CASH"})`
      : entry.paymentStatus === "WAIVED"
      ? locale === "bn"
        ? "ফ্রি / মওকুফ"
        : "WAIVED / FREE"
      : locale === "bn"
      ? "বকেয়া"
      : "UNPAID";

  const estWait = Math.max(0, waitingAhead * estMinutesPerPatient);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-base font-extrabold text-[#143661]">
              {locale === "bn" ? "থার্মাল সিরিয়াল স্লিপ প্রিভিউ" : "Thermal Serial Slip Preview"}
            </h3>
            <p className="text-xs text-slate-500">
              {locale === "bn"
                ? "এক ক্লিকে প্রিন্ট করতে Chrome-এ --kiosk-printing ব্যবহার করুন।"
                : "Tip: Launch Chrome with --kiosk-printing for 1-click silent printing."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 flex items-center justify-between gap-2 rounded-xl bg-slate-100 p-1.5 text-xs font-semibold">
          <div className="flex gap-1">
            {(["58mm", "80mm"] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setPaperWidth(w)}
                className={`rounded-lg px-3 py-1.5 ${
                  paperWidth === w ? "bg-white text-slate-900 shadow-xs" : "text-slate-600"
                }`}
              >
                {w} Roll
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {(["bn", "en"] as const).map((loc) => (
              <button
                key={loc}
                type="button"
                onClick={() => setLocale(loc)}
                className={`rounded-lg px-3 py-1.5 ${
                  locale === loc ? "bg-white text-teal-700 shadow-xs" : "text-slate-600"
                }`}
              >
                {loc === "bn" ? "বাংলা" : "English"}
              </button>
            ))}
          </div>
        </div>

        {/* Printable Slip Surface */}
        <div className="flex justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
          <div
            id="thermal-slip-print-root"
            style={{ width: paperWidth === "58mm" ? "58mm" : "76mm" }}
            className="rounded bg-white p-3 text-slate-950 shadow-sm ring-1 ring-slate-200"
          >
            <div className="border-b border-dashed border-slate-400 pb-2 text-center">
              <div className="text-xs font-extrabold uppercase tracking-wide">
                {locale === "bn" ? clinic.nameBn : clinic.name}
              </div>
              <div className="text-[10px] text-slate-600">
                {locale === "bn" ? clinic.addressBn : clinic.address}
              </div>
              <div className="mt-1 text-[11px] font-bold">
                {locale === "bn" ? chamber.doctorNameBn : chamber.doctorName}
              </div>
              <div className="text-[10px] text-slate-700">
                {locale === "bn" ? chamber.nameBn : chamber.name} •{" "}
                {locale === "bn" ? session.shiftNameBn : session.shiftName}
              </div>
            </div>

            <div className="my-2.5 border-b border-dashed border-slate-400 pb-2.5 text-center">
              <div className="text-[10px] font-bold uppercase tracking-widest text-slate-600">
                {locale === "bn" ? "সিরিয়াল নম্বর" : "SERIAL NUMBER"}
              </div>
              <div className="font-mono text-5xl font-black leading-none tracking-tight tabular-nums">
                {formatSerial(entry.serialNumber, locale)}
              </div>
              {entry.priority === 2 && (
                <div className="mt-1 inline-block rounded border border-black px-2 py-0.5 text-[10px] font-black uppercase">
                  {locale === "bn" ? "জরুরি" : "EMERGENCY"}
                </div>
              )}
            </div>

            <div className="space-y-1 text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">{locale === "bn" ? "রোগী:" : "Patient:"}</span>
                <span className="text-right font-bold">{getPatientName(patient, locale)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">{locale === "bn" ? "মোবাইল:" : "Phone:"}</span>
                <span className="font-mono">{formatBdPhoneLocal(patient.phoneNormalized, locale)}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">{locale === "bn" ? "ধরন:" : "Visit:"}</span>
                <span className="font-semibold">{visitLabel}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">{locale === "bn" ? "ফি:" : "Fee:"}</span>
                <span className="font-mono font-bold">
                  {formatBdt(entry.feeAmount, locale)} • {paymentLabel}
                </span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-slate-600">{locale === "bn" ? "সময়:" : "Issued:"}</span>
                <span>{formatTimeClock(entry.createdAt, locale)}</span>
              </div>
              {waitingAhead > 0 && (
                <div className="flex justify-between gap-2 border-t border-dotted border-slate-300 pt-1">
                  <span className="text-slate-600">
                    {locale === "bn" ? "সম্ভাব্য অপেক্ষা:" : "Est. Wait:"}
                  </span>
                  <span className="font-semibold">
                    ~{formatNumberLocale(estWait, locale)}{" "}
                    {locale === "bn" ? "মিনিট" : "min"}
                  </span>
                </div>
              )}
            </div>

            <div className="mt-3 border-t border-dashed border-slate-400 pt-1.5 text-center text-[9px] text-slate-600">
              {locale === "bn"
                ? "টিভি মনিটরে আপনার সিরিয়াল লক্ষ্য করুন। ধন্যবাদ।"
                : "Please watch the waiting room TV monitor. Thank you."}
            </div>
          </div>
        </div>

        <div className="mt-4 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {locale === "bn" ? "বন্ধ করুন" : "Close"}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#143661] px-4 py-2 text-sm font-bold text-white shadow-sm hover:bg-[#0E2748]"
          >
            <Printer className="h-4 w-4" />
            {locale === "bn" ? "স্লিপ প্রিন্ট করুন" : "Print Slip"}
          </button>
        </div>
      </div>
    </div>
  );
}
