"use client";

import { toBanglaDigits } from "@/core/bd-utils";
import type { Locale } from "@/core/types";

interface AnnouncementItem {
  serialNumber: number;
  roomLabel: string;
  locale: Locale;
  isEmergency: boolean;
}

/**
 * Sequential hospital-chime + voice callout engine.
 * - Uses Web Audio API synthesized 3-tone melodic chime (zero external CDN dependency).
 * - Queues rapid overlapping announcements sequentially so calls never garble.
 * - Uses browser speechSynthesis when available, with hook point for bundled offline Bangla MP3 clips.
 */
class ClinicAudioAnnouncer {
  private ctx: AudioContext | null = null;
  private queue: AnnouncementItem[] = [];
  private isPlaying = false;
  private unlocked = false;

  async unlock(): Promise<boolean> {
    if (typeof window === "undefined") return false;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return false;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === "suspended") {
        await this.ctx.resume();
      }
      this.unlocked = true;
      // Soft confirmation ding
      await this.playChime(false, 0.14);
      return true;
    } catch {
      return false;
    }
  }

  isUnlocked(): boolean {
    return this.unlocked;
  }

  enqueue(item: AnnouncementItem): void {
    // Cap backlog to 3 items so a rapid burst never causes 30 seconds of delayed audio
    if (this.queue.length >= 3) {
      this.queue.shift();
    }
    this.queue.push(item);
    void this.drain();
  }

  private async drain(): Promise<void> {
    if (this.isPlaying || !this.unlocked) return;
    this.isPlaying = true;
    try {
      while (this.queue.length > 0) {
        const next = this.queue.shift()!;
        await this.playChime(next.isEmergency, 0.28);
        await this.speakCallout(next);
        await this.wait(300);
      }
    } finally {
      this.isPlaying = false;
    }
  }

  private async playChime(isEmergency: boolean, volume: number): Promise<void> {
    if (!this.ctx) return;
    if (this.ctx.state === "suspended") {
      try {
        await this.ctx.resume();
      } catch {
        return;
      }
    }

    const now = this.ctx.currentTime;
    // Pleasant hospital bell chord (C5 -> E5 -> G5), or urgent double bell for emergency
    const notes = isEmergency
      ? [
          { freq: 880, start: 0, dur: 0.22 },
          { freq: 659.25, start: 0.22, dur: 0.22 },
          { freq: 880, start: 0.48, dur: 0.35 },
        ]
      : [
          { freq: 523.25, start: 0, dur: 0.28 },
          { freq: 659.25, start: 0.2, dur: 0.28 },
          { freq: 783.99, start: 0.4, dur: 0.55 },
        ];

    for (const note of notes) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(note.freq, now + note.start);

      gain.gain.setValueAtTime(0.001, now + note.start);
      gain.gain.exponentialRampToValueAtTime(volume, now + note.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + note.start + note.dur);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + note.start);
      osc.stop(now + note.start + note.dur + 0.03);
    }

    await this.wait(isEmergency ? 900 : 1000);
  }

  private speakCallout(item: AnnouncementItem): Promise<void> {
    return new Promise((resolve) => {
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        resolve();
        return;
      }
      try {
        const synth = window.speechSynthesis;
        const voices = synth.getVoices();
        const bnVoice = voices.find((v) => v.lang.toLowerCase().startsWith("bn"));
        const enVoice =
          voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ??
          voices.find((v) => v.lang.toLowerCase().startsWith("en"));

        const useBn = item.locale === "bn" && Boolean(bnVoice);
        const text = useBn
          ? `${item.isEmergency ? "জরুরি। " : ""}সিরিয়াল নম্বর ${toBanglaDigits(
              item.serialNumber
            )}, অনুগ্রহ করে ${item.roomLabel} এ প্রবেশ করুন।`
          : `${item.isEmergency ? "Emergency. " : ""}Serial number ${
              item.serialNumber
            }, please proceed to ${item.roomLabel}.`;

        const utter = new SpeechSynthesisUtterance(text);
        if (useBn && bnVoice) {
          utter.voice = bnVoice;
          utter.lang = bnVoice.lang;
        } else if (enVoice) {
          utter.voice = enVoice;
          utter.lang = enVoice.lang;
        } else {
          utter.lang = "en-US";
        }
        utter.rate = 0.92;
        utter.pitch = 1;

        let settled = false;
        const done = () => {
          if (settled) return;
          settled = true;
          resolve();
        };

        utter.onend = done;
        utter.onerror = done;
        window.setTimeout(done, 4500);
        synth.cancel();
        synth.speak(utter);
      } catch {
        resolve();
      }
    });
  }

  private wait(ms: number): Promise<void> {
    return new Promise((resolve) => window.setTimeout(resolve, ms));
  }
}

export const clinicAudioAnnouncer = new ClinicAudioAnnouncer();
