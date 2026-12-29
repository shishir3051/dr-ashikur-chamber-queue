"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  QueueDomainError,
  callNextPatient,
  callSpecificPatient,
  computeShiftSummary,
  createPatient,
  createSession,
  enqueuePatient,
  recallPatient,
  transitionEntry,
  transitionSession,
  updateEntryBilling,
  updateEntryPriority,
  type CreatePatientInput,
  type CreateSessionInput,
  type EnqueuePatientInput,
  type EntryTransitionAction,
  type SessionLifecycleAction,
  type TransitionEntryOptions,
  type UpdateBillingInput,
} from "@/core/queue-engine";
import { createSeedState, DETERMINISTIC_SEED_ANCHOR_ISO } from "@/core/seed";
import { buildDisplaySnapshot } from "@/core/snapshot";
import type {
  Chamber,
  ClinicSettings,
  ClinicState,
  DisplaySnapshotDTO,
  Locale,
  Priority,
  QueueEntry,
  ShiftSummary,
} from "@/core/types";

const STORAGE_KEY = "dr_ashikur_chamber_state_v4";
const CHANNEL_NAME = "dr_ashikur_chamber_live_sync_v4";

interface SyncMessage {
  type: "STATE_SYNC" | "PING" | "PONG";
  senderId: string;
  sentAt: number;
  state?: ClinicState;
}

export interface ClinicStoreValue {
  state: ClinicState;
  hydrated: boolean;
  snapshot: DisplaySnapshotDTO;
  summary: ShiftSummary;
  lastSyncedAt: string;
  connectedTabs: number;
  lastError: string | null;
  clearError: () => void;

  // Actions mirroring Phase 2 REST / RPC endpoints
  createPatient: (input: CreatePatientInput) => ReturnType<typeof createPatient>["patient"] | null;
  enqueuePatient: (input: EnqueuePatientInput) => QueueEntry | null;
  callNext: (actor?: string) => { called: QueueEntry | null; completed: QueueEntry | null } | null;
  callSpecific: (entryId: string, actor?: string) => QueueEntry | null;
  recall: (entryId: string, actor?: string) => QueueEntry | null;
  transition: (
    entryId: string,
    action: EntryTransitionAction,
    options?: TransitionEntryOptions
  ) => QueueEntry | null;
  setPriority: (entryId: string, priority: Priority, actor?: string) => boolean;
  updateBilling: (entryId: string, billing: UpdateBillingInput, actor?: string) => boolean;
  updateSessionLifecycle: (action: SessionLifecycleAction, actor?: string) => boolean;
  startNewSession: (input: CreateSessionInput) => boolean;
  updateClinicSettings: (patch: Partial<ClinicSettings>) => void;
  updateChamberSettings: (patch: Partial<Chamber>) => void;
  setDisplayLocale: (locale: Locale) => void;
  resetDemoData: () => void;
}

const ClinicStoreContext = createContext<ClinicStoreValue | null>(null);

function loadPersistedState(): ClinicState {
  if (typeof window === "undefined") return createSeedState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const seed = createSeedState();
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
      return seed;
    }
    const parsed = JSON.parse(raw) as ClinicState;
    if (!parsed || !parsed.clinic || !parsed.chamber || !Array.isArray(parsed.sessions)) {
      throw new Error("Invalid state shape");
    }
    return parsed;
  } catch {
    const seed = createSeedState();
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed));
    } catch {
      // ignore storage quota error
    }
    return seed;
  }
}

const ANCHOR_MS = new Date(DETERMINISTIC_SEED_ANCHOR_ISO).getTime();

export function ClinicProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ClinicState>(() => createSeedState(ANCHOR_MS));
  const [hydrated, setHydrated] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string>(DETERMINISTIC_SEED_ANCHOR_ISO);
  const [lastError, setLastError] = useState<string | null>(null);
  const [peerIds, setPeerIds] = useState<Set<string>>(() => new Set());

  const tabIdRef = useRef<string>(
    `tab_${Math.random().toString(36).slice(2, 10)}`
  );
  const channelRef = useRef<BroadcastChannel | null>(null);
  const stateRef = useRef<ClinicState>(state);
  stateRef.current = state;

  const commitState = useCallback((next: ClinicState) => {
    const nowIso = new Date().toISOString();
    stateRef.current = next;
    setState(next);
    setLastSyncedAt(nowIso);
    setLastError(null);

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }

    try {
      channelRef.current?.postMessage({
        type: "STATE_SYNC",
        senderId: tabIdRef.current,
        sentAt: Date.now(),
        state: next,
      } satisfies SyncMessage);
    } catch {
      // ignore closed channel
    }
  }, []);

  useEffect(() => {
    const initial = loadPersistedState();
    stateRef.current = initial;
    setState(initial);
    setHydrated(true);
    setLastSyncedAt(new Date().toISOString());

    // Real-time sub-5ms tab-to-tab sync via BroadcastChannel
    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== "undefined") {
      channel = new BroadcastChannel(CHANNEL_NAME);
      channelRef.current = channel;

      channel.onmessage = (event: MessageEvent<SyncMessage>) => {
        const msg = event.data;
        if (!msg || msg.senderId === tabIdRef.current) return;

        if (msg.type === "STATE_SYNC" && msg.state) {
          stateRef.current = msg.state;
          setState(msg.state);
          setLastSyncedAt(new Date().toISOString());
        } else if (msg.type === "PING") {
          setPeerIds((prev) => new Set(prev).add(msg.senderId));
          channel?.postMessage({
            type: "PONG",
            senderId: tabIdRef.current,
            sentAt: Date.now(),
          } satisfies SyncMessage);
        } else if (msg.type === "PONG") {
          setPeerIds((prev) => new Set(prev).add(msg.senderId));
        }
      };

      channel.postMessage({
        type: "PING",
        senderId: tabIdRef.current,
        sentAt: Date.now(),
      } satisfies SyncMessage);
    }

    // Cross-tab fallback via storage event (works even if BroadcastChannel isn't supported)
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue) as ClinicState;
          stateRef.current = parsed;
          setState(parsed);
          setLastSyncedAt(new Date().toISOString());
        } catch {
          // ignore malformed payload
        }
      }
    };
    window.addEventListener("storage", onStorage);

    // 30-second silent fallback poll (mirrors TV Wi-Fi recovery spec)
    const pollInterval = window.setInterval(() => {
      const fresh = loadPersistedState();
      const currSession = stateRef.current.sessions.find(
        (s) => s.id === stateRef.current.activeSessionId
      );
      const freshSession = fresh.sessions.find((s) => s.id === fresh.activeSessionId);
      if (
        fresh.activeSessionId !== stateRef.current.activeSessionId ||
        (freshSession?.stateVersion ?? 0) > (currSession?.stateVersion ?? 0)
      ) {
        stateRef.current = fresh;
        setState(fresh);
      }
      setLastSyncedAt(new Date().toISOString());
    }, 30_000);

    return () => {
      window.removeEventListener("storage", onStorage);
      window.clearInterval(pollInterval);
      channel?.close();
      channelRef.current = null;
    };
  }, []);

  useEffect(() => {
    const isBn = state.display.locale === "bn";
    document.documentElement.lang = isBn ? "bn" : "en";
    document.documentElement.classList.toggle("lang-bn", isBn);
  }, [state.display.locale]);

  const handleDomainError = useCallback((err: unknown) => {
    if (err instanceof QueueDomainError) {
      setLastError(err.message);
    } else if (err instanceof Error) {
      setLastError(err.message);
    } else {
      setLastError("Unexpected error while updating queue.");
    }
  }, []);

  const value = useMemo<ClinicStoreValue>(() => {
    const snapshot = buildDisplaySnapshot(state, lastSyncedAt);
    const summary = computeShiftSummary(state);

    return {
      state,
      hydrated,
      snapshot,
      summary,
      lastSyncedAt,
      connectedTabs: peerIds.size + 1,
      lastError,
      clearError: () => setLastError(null),

      createPatient: (input) => {
        try {
          const res = createPatient(stateRef.current, input);
          commitState(res.state);
          return res.patient;
        } catch (err) {
          handleDomainError(err);
          return null;
        }
      },

      enqueuePatient: (input) => {
        try {
          const res = enqueuePatient(stateRef.current, input);
          commitState(res.state);
          return res.entry;
        } catch (err) {
          handleDomainError(err);
          return null;
        }
      },

      callNext: (actor = "DOCTOR") => {
        try {
          const res = callNextPatient(stateRef.current, stateRef.current.activeSessionId, actor);
          commitState(res.state);
          return { called: res.calledEntry, completed: res.completedEntry };
        } catch (err) {
          handleDomainError(err);
          return null;
        }
      },

      callSpecific: (entryId, actor = "DOCTOR") => {
        try {
          const res = callSpecificPatient(stateRef.current, entryId, actor);
          commitState(res.state);
          return res.calledEntry;
        } catch (err) {
          handleDomainError(err);
          return null;
        }
      },

      recall: (entryId, actor = "DOCTOR") => {
        try {
          const res = recallPatient(stateRef.current, entryId, actor);
          commitState(res.state);
          return res.entry;
        } catch (err) {
          handleDomainError(err);
          return null;
        }
      },

      transition: (entryId, action, options) => {
        try {
          const res = transitionEntry(stateRef.current, entryId, action, options);
          commitState(res.state);
          return res.entry;
        } catch (err) {
          handleDomainError(err);
          return null;
        }
      },

      setPriority: (entryId, priority, actor = "STAFF") => {
        try {
          const next = updateEntryPriority(stateRef.current, entryId, priority, actor);
          commitState(next);
          return true;
        } catch (err) {
          handleDomainError(err);
          return false;
        }
      },

      updateBilling: (entryId, billing, actor = "STAFF") => {
        try {
          const next = updateEntryBilling(stateRef.current, entryId, billing, actor);
          commitState(next);
          return true;
        } catch (err) {
          handleDomainError(err);
          return false;
        }
      },

      updateSessionLifecycle: (action, actor = "STAFF") => {
        try {
          const next = transitionSession(
            stateRef.current,
            stateRef.current.activeSessionId,
            action,
            actor
          );
          commitState(next);
          return true;
        } catch (err) {
          handleDomainError(err);
          return false;
        }
      },

      startNewSession: (input) => {
        try {
          const res = createSession(stateRef.current, input);
          commitState(res.state);
          return true;
        } catch (err) {
          handleDomainError(err);
          return false;
        }
      },

      updateClinicSettings: (patch) => {
        const curr = stateRef.current;
        const next: ClinicState = {
          ...curr,
          clinic: { ...curr.clinic, ...patch },
          sessions: curr.sessions.map((s) =>
            s.id === curr.activeSessionId ? { ...s, stateVersion: s.stateVersion + 1 } : s
          ),
        };
        commitState(next);
      },

      updateChamberSettings: (patch) => {
        const curr = stateRef.current;
        const next: ClinicState = {
          ...curr,
          chamber: { ...curr.chamber, ...patch },
          sessions: curr.sessions.map((s) =>
            s.id === curr.activeSessionId ? { ...s, stateVersion: s.stateVersion + 1 } : s
          ),
        };
        commitState(next);
      },

      setDisplayLocale: (locale) => {
        const curr = stateRef.current;
        const next: ClinicState = {
          ...curr,
          display: { ...curr.display, locale },
          sessions: curr.sessions.map((s) =>
            s.id === curr.activeSessionId ? { ...s, stateVersion: s.stateVersion + 1 } : s
          ),
        };
        commitState(next);
      },

      resetDemoData: () => {
        commitState(createSeedState());
      },
    };
  }, [state, hydrated, lastSyncedAt, peerIds.size, lastError, commitState, handleDomainError]);

  return (
    <ClinicStoreContext.Provider value={value}>{children}</ClinicStoreContext.Provider>
  );
}

export function useClinicStore(): ClinicStoreValue {
  const ctx = useContext(ClinicStoreContext);
  if (!ctx) {
    throw new Error("useClinicStore must be used inside <ClinicProvider>.");
  }
  return ctx;
}
