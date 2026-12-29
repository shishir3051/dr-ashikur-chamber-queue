# Doctor Chamber Queue Management System — Hardened Architecture Blueprint (v2)

A production-ready architecture for a real-time, 3-screen private clinic queue management system (**Reception Desk**, **Doctor's Console**, **Waiting Room TV Kiosk**), hardened for multi-shift operations, flaky clinic Wi-Fi, patient privacy, and zero-friction doctor UX.

---

## 1. System Architecture & 3-Screen Responsibilities

```mermaid
flowchart LR
  subgraph ClinicClients["Clinic Interfaces"]
    R["1. Reception Desk<br/>(PC / Tablet • STAFF)"]
    D["2. Doctor Console<br/>(PC / Tablet • DOCTOR)"]
    TV["3. Waiting Room Monitor<br/>(Smart TV / Android Box • KIOSK)"]
  end

  subgraph Backend["Application & Real-Time Layer"]
    API["REST API / RPC Layer<br/>(Auth, RBAC, State Machine, Idempotency)"]
    RT["Real-Time Push Hub<br/>(SSE or Realtime Broadcast)"]
  end

  DB[("PostgreSQL<br/>(Atomic Serials, Partial Unique Indexes,<br/>Audit Log, RLS)")]

  R -->|"Authenticated HTTPS"| API
  D -->|"Authenticated HTTPS"| API
  API -->|"ACID Transactions"| DB
  API -->|"Sanitized Versioned Snapshot"| RT
  RT -->|"Push (<500ms) + 30s Silent Poll"| TV
  RT -->|"Live Sync"| R
  RT -->|"Live Sync"| D
```

| Screen | Role / Auth | Primary Responsibilities | Key Ergonomic Requirements |
| :--- | :--- | :--- | :--- |
| **1. Reception Desk** | `STAFF` / `ADMIN` (JWT / Session) | Multi-member phone lookup, walk-in & advance phone booking, serial slip printing, arrival check-in, payment/waiver recording, skipped-patient re-insertion, shift & break management, optional proxy doctor controls. | Keyboard-first entry, debounced phone search, idempotent submit, live shift KPI bar (waiting / seen / cash collected). |
| **2. Doctor's Console** | `DOCTOR` (or `STAFF` in proxy mode) | 1-click **Call Next**, **Recall** (re-triggers chime/voice), **Skip** (absent), **Pause/Resume** (with reason & ETA), undo accidental click (5s window), view visit type (`NEW`, `FOLLOW_UP`, `REPORT`) & notes. | **Fast Mode** (1 click completes current + calls next) & **Staging Mode** (1 `IN_ROOM` + 1 `CALLED`), keyboard shortcuts (`Space`, `R`, `S`). |
| **3. Waiting Room TV** | `KIOSK` (Permanent paired device / chamber token — **never** per-session URL) | Full-screen live board: **Now Serving**, **Up Next**, upcoming queue, break/idle banners, bilingual toggle (e.g., EN / BN), chime + voice callout, connection health indicator. | Zero PII/financial leakage, Wake Lock anti-sleep, overscan-safe margins, audio autoplay unlock gate, offline pre-recorded voice clips. |

---

## 2. Hardened Queue & Session State Machines

### 2.1 Chamber Session Lifecycle

```mermaid
stateDiagram-v2
  [*] --> SCHEDULED : Create shift (e.g. Morning books Evening)
  SCHEDULED --> OPEN : Doctor starts sitting
  OPEN --> PAUSED : Break (reason + resume ETA shown on TV)
  PAUSED --> OPEN : Resume sitting
  SCHEDULED --> CLOSED : Shift cancelled
  OPEN --> CLOSED : End of shift (marks remaining BOOKED as NO_SHOW)
  PAUSED --> CLOSED : End of shift
```

- **Why `SCHEDULED` matters:** Receptionists routinely take phone serials hours before the doctor arrives. `SCHEDULED` accepts `BOOKED` / early `ARRIVED` check-ins while showing an idle/upcoming-shift banner on the TV.
- **DB Invariant:** At most **one** active (`OPEN` or `PAUSED`) session per `chamber_id` at any time.

### 2.2 Queue Entry Lifecycle

```mermaid
stateDiagram-v2
  [*] --> BOOKED : Phone / Advance booking (Hidden on TV)
  [*] --> ARRIVED : Walk-in check-in (Visible on TV)

  BOOKED --> ARRIVED : Patient arrives at desk
  BOOKED --> CANCELLED : Cancelled before arrival
  BOOKED --> NO_SHOW : Session closed without arrival

  ARRIVED --> CALLED : Doctor clicks Call Next
  ARRIVED --> CANCELLED : Patient leaves before visit

  CALLED --> IN_ROOM : Patient enters (Staging Mode)
  CALLED --> COMPLETED : Auto-completed on next Call (Fast Mode)
  CALLED --> SKIPPED : No response after recall
  CALLED --> ARRIVED : Undo accidental call

  IN_ROOM --> COMPLETED : Visit finished / Call Next
  IN_ROOM --> ARRIVED : Undo / sent back to wait (e.g. quick lab test)

  SKIPPED --> ARRIVED : Patient returns (re-inserted per clinic policy)
  SKIPPED --> CANCELLED : Never returned / left

  COMPLETED --> IN_ROOM : Guarded undo (within 5 min / admin)
```

### 2.3 Configurable Doctor Flow Modes (Per Chamber)

| Mode | Active DB Invariants | What **"Call Next"** Does (Single Atomic TX) | Best For |
| :--- | :--- | :--- | :--- |
| **Fast Mode** *(Default)* | At most `1` `CALLED` (or `IN_ROOM`) per session | Marks current `CALLED`/`IN_ROOM` as `COMPLETED`, picks top `ARRIVED`, sets `CALLED`, increments `announcement_seq`. | High-volume private chambers (1 click per patient). |
| **Staging Mode** | At most `1` `IN_ROOM` **and** at most `1` `CALLED` per session | Keeps `IN_ROOM` active while calling next `ARRIVED` to chamber door (`CALLED`). Separate **Enter/Start** button completes `IN_ROOM` and moves `CALLED -> IN_ROOM`. | Chambers with long corridors or assistant-managed doors. |

### 2.4 Immutable Serials vs. Flexible Queue Ordering

- **`serial_number`** is **strictly immutable** once issued (matches paper slip and patient expectation).
- **`queue_rank`** (`BIGINT`, initialized to `serial_number * 1000`) governs queue order within a priority tier.
- **Active Queue Sort Order:**
  ```sql
  ORDER BY priority DESC, queue_rank ASC, serial_number ASC
  ```
- **Priority Tiers:** `0 = NORMAL`, `1 = PRIORITY` (elderly / wheelchair / VIP / doctor override), `2 = EMERGENCY` (multiple emergencies stay FIFO via `queue_rank`).
- **Skipped Patient Re-insertion Policy** (configurable per clinic/chamber):
  - `IMMEDIATE`: keep original `queue_rank` (served next).
  - `AFTER_N` *(recommended default, N = 2)*: set `queue_rank` to the midpoint between the N-th and (N+1)-th waiting patient's `queue_rank`. Rebalance ranks (`row_number() * 1000`) if midpoint gap `< 2`.
  - `END_OF_QUEUE`: set `queue_rank = (last_serial_number + 1) * 1000`.

---

## 3. PostgreSQL Schema (Production-Grade)

Design principles applied:
- **Multi-tenant ready** (`clinics` + `chambers` + `users` + `clinic_memberships`) with RLS isolation.
- **Persistent `displays` table** decouples TV URLs/pairing from daily `chamber_sessions`.
- **Non-unique `patients.phone`** supports family members (parent + child/spouse) sharing one phone number.
- **`TIMESTAMPTZ` everywhere**, `TEXT` + `CHECK` constraints, `NUMERIC(10,2)` for currency, explicit FK & partial indexes, and `UUIDv7` (PostgreSQL 18 `uuidv7()` or app-generated UUIDv7; use `pg_uuidv7` on PG 15–17) to avoid random UUIDv4 B-tree fragmentation.

```sql
-- ============================================================================
-- 1. TENANCY, STAFF & PHYSICAL CHAMBERS
-- ============================================================================
CREATE TABLE clinics (
  id UUID PRIMARY KEY, -- Generate UUIDv7 in DB (uuidv7()) or application
  name TEXT NOT NULL,
  timezone TEXT NOT NULL DEFAULT 'Asia/Dhaka',
  default_locale TEXT NOT NULL DEFAULT 'bn',
  skip_reinsert_policy TEXT NOT NULL DEFAULT 'AFTER_N'
    CHECK (skip_reinsert_policy IN ('IMMEDIATE', 'AFTER_N', 'END_OF_QUEUE')),
  skip_reinsert_offset INT NOT NULL DEFAULT 2 CHECK (skip_reinsert_offset >= 0),
  tv_name_masking TEXT NOT NULL DEFAULT 'MASKED'
    CHECK (tv_name_masking IN ('SERIAL_ONLY', 'MASKED', 'FIRST_NAME', 'FULL')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  full_name TEXT NOT NULL,
  password_hash TEXT, -- Nullable if using Supabase Auth / external IdP
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE clinic_memberships (
  id UUID PRIMARY KEY,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'DOCTOR', 'STAFF')),
  can_proxy_doctor_controls BOOLEAN NOT NULL DEFAULT FALSE,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (clinic_id, user_id)
);
CREATE INDEX clinic_memberships_user_idx ON clinic_memberships (user_id);

CREATE TABLE chambers (
  id UUID PRIMARY KEY,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  name TEXT NOT NULL,                         -- e.g., 'Room 201 — Dr. Rahman'
  default_doctor_id UUID REFERENCES users(id),
  flow_mode TEXT NOT NULL DEFAULT 'FAST' CHECK (flow_mode IN ('FAST', 'STAGING')),
  default_fee_new NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (default_fee_new >= 0),
  default_fee_followup NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (default_fee_followup >= 0),
  default_fee_report NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (default_fee_report >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX chambers_clinic_idx ON chambers (clinic_id);
CREATE INDEX chambers_default_doctor_idx ON chambers (default_doctor_id);

-- Persistent TV displays bound to a chamber (never expires per shift)
CREATE TABLE displays (
  id UUID PRIMARY KEY,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  chamber_id UUID NOT NULL REFERENCES chambers(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Main Waiting Room TV',
  token_hash TEXT UNIQUE NOT NULL,            -- SHA-256 hash of high-entropy kiosk token
  locale TEXT NOT NULL DEFAULT 'bn',
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  last_seen_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX displays_chamber_idx ON displays (chamber_id);
CREATE INDEX displays_clinic_idx ON displays (clinic_id);

-- ============================================================================
-- 2. PATIENT DIRECTORY (Supports Family Members Sharing One Phone)
-- ============================================================================
CREATE TABLE patients (
  id UUID PRIMARY KEY,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  phone_normalized TEXT NOT NULL,             -- E.164 / canonical digits (NOT UNIQUE!)
  full_name TEXT NOT NULL,
  birth_year SMALLINT CHECK (birth_year BETWEEN 1900 AND 2100),
  date_of_birth DATE,
  gender TEXT CHECK (gender IN ('MALE', 'FEMALE', 'OTHER')),
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- Fast lookup of all household members by phone within a clinic
CREATE INDEX patients_clinic_phone_idx ON patients (clinic_id, phone_normalized);

-- ============================================================================
-- 3. CHAMBER SESSIONS (Shifts)
-- ============================================================================
CREATE TABLE chamber_sessions (
  id UUID PRIMARY KEY,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  chamber_id UUID NOT NULL REFERENCES chambers(id) ON DELETE RESTRICT,
  doctor_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  session_date DATE NOT NULL,
  shift_name TEXT NOT NULL,                   -- e.g., 'Morning', 'Evening'
  scheduled_start_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'SCHEDULED'
    CHECK (status IN ('SCHEDULED', 'OPEN', 'PAUSED', 'CLOSED')),
  pause_reason TEXT,
  pause_resume_at TIMESTAMPTZ,
  last_serial_number INT NOT NULL DEFAULT 0 CHECK (last_serial_number >= 0),
  state_version BIGINT NOT NULL DEFAULT 0,    -- Monotonic version for drift-free TV sync
  announcement_seq BIGINT NOT NULL DEFAULT 0, -- Increments ONLY on Call / Recall
  opened_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX chamber_sessions_clinic_date_idx ON chamber_sessions (clinic_id, session_date DESC);
CREATE INDEX chamber_sessions_doctor_idx ON chamber_sessions (doctor_id);
-- Guarantee at most 1 live session per physical chamber
CREATE UNIQUE INDEX chamber_sessions_one_active_per_chamber_idx
  ON chamber_sessions (chamber_id)
  WHERE status IN ('OPEN', 'PAUSED');

-- ============================================================================
-- 4. QUEUE ENTRIES
-- ============================================================================
CREATE TABLE queue_entries (
  id UUID PRIMARY KEY,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES chamber_sessions(id) ON DELETE CASCADE,
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE RESTRICT,
  serial_number INT NOT NULL CHECK (serial_number > 0),
  queue_rank BIGINT NOT NULL,                 -- Defaults to serial_number * 1000
  visit_type TEXT NOT NULL DEFAULT 'NEW'
    CHECK (visit_type IN ('NEW', 'FOLLOW_UP', 'REPORT')),
  priority SMALLINT NOT NULL DEFAULT 0
    CHECK (priority IN (0, 1, 2)),            -- 0=Normal, 1=Priority, 2=Emergency
  status TEXT NOT NULL DEFAULT 'ARRIVED'
    CHECK (status IN ('BOOKED', 'ARRIVED', 'CALLED', 'IN_ROOM', 'SKIPPED', 'COMPLETED', 'CANCELLED', 'NO_SHOW')),
  payment_status TEXT NOT NULL DEFAULT 'UNPAID'
    CHECK (payment_status IN ('UNPAID', 'PAID', 'WAIVED', 'REFUNDED')),
  payment_method TEXT CHECK (payment_method IN ('CASH', 'MFS', 'CARD', 'OTHER')),
  fee_amount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (fee_amount >= 0),
  paid_at TIMESTAMPTZ,
  collected_by UUID REFERENCES users(id),
  idempotency_key TEXT,                       -- Prevents duplicate serials on Wi-Fi retry
  version INT NOT NULL DEFAULT 1,             -- Optimistic locking for concurrent edits
  recall_count SMALLINT NOT NULL DEFAULT 0 CHECK (recall_count >= 0),
  arrived_at TIMESTAMPTZ,
  called_at TIMESTAMPTZ,
  in_room_at TIMESTAMPTZ,
  skipped_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (session_id, serial_number)
);

-- Idempotent enqueue protection
CREATE UNIQUE INDEX queue_entries_idempotency_idx
  ON queue_entries (session_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

-- Prevent accidental duplicate active entry for the same patient in one shift
CREATE UNIQUE INDEX queue_entries_one_active_patient_idx
  ON queue_entries (session_id, patient_id)
  WHERE status IN ('BOOKED', 'ARRIVED', 'CALLED', 'IN_ROOM', 'SKIPPED');

-- Concurrency invariants: max 1 CALLED and max 1 IN_ROOM per session
CREATE UNIQUE INDEX queue_entries_one_called_idx
  ON queue_entries (session_id)
  WHERE status = 'CALLED';

CREATE UNIQUE INDEX queue_entries_one_in_room_idx
  ON queue_entries (session_id)
  WHERE status = 'IN_ROOM';

-- Hot path index: live waiting list & TV query
CREATE INDEX queue_entries_active_queue_idx
  ON queue_entries (session_id, priority DESC, queue_rank ASC, serial_number ASC)
  WHERE status IN ('ARRIVED', 'CALLED', 'IN_ROOM');

-- FK indexes
CREATE INDEX queue_entries_patient_idx ON queue_entries (patient_id);
CREATE INDEX queue_entries_clinic_idx ON queue_entries (clinic_id);

-- ============================================================================
-- 5. IMMUTABLE QUEUE AUDIT EVENTS (Analytics, EWT, Dispute Trail)
-- ============================================================================
CREATE TABLE queue_events (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  clinic_id UUID NOT NULL REFERENCES clinics(id) ON DELETE CASCADE,
  session_id UUID NOT NULL REFERENCES chamber_sessions(id) ON DELETE CASCADE,
  entry_id UUID NOT NULL REFERENCES queue_entries(id) ON DELETE CASCADE,
  actor_id UUID REFERENCES users(id),
  event_type TEXT NOT NULL CHECK (
    event_type IN ('ENQUEUED', 'ARRIVED', 'CALLED', 'RECALLED', 'IN_ROOM', 'SKIPPED', 'REINSERTED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'UNDONE', 'PRIORITY_CHANGED', 'PAYMENT_UPDATED')
  ),
  from_status TEXT,
  to_status TEXT,
  metadata JSONB NOT NULL DEFAULT '{}',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX queue_events_session_idx ON queue_events (session_id, created_at DESC);
CREATE INDEX queue_events_entry_idx ON queue_events (entry_id, created_at ASC);
```

### Atomic SQL Patterns (Eliminating Race Conditions)

1. **Gapless, Collision-Free Serial Allocation + Idempotency**
   ```sql
   -- Runs inside a single transaction
   -- 1. Check idempotency_key first; if found, return existing row.
   -- 2. Lock & increment session counter atomically:
   UPDATE chamber_sessions
      SET last_serial_number = last_serial_number + 1,
          state_version      = state_version + 1
    WHERE id = $1
      AND clinic_id = $2
      AND status IN ('SCHEDULED', 'OPEN', 'PAUSED')
   RETURNING last_serial_number, state_version;
   -- 3. Insert queue_entries with queue_rank = last_serial_number * 1000
   -- 4. Append queue_events row
   ```

2. **Atomic "Call Next" (Fast Mode)**
   ```sql
   -- Single transaction locking the chamber_sessions row first (prevents concurrent Call Next races)
   -- 1. SELECT id, status FROM chamber_sessions WHERE id = $1 FOR UPDATE; (ensure status = 'OPEN')
   -- 2. Complete any currently CALLED / IN_ROOM entry -> status = 'COMPLETED', completed_at = NOW()
   -- 3. Pick top waiting entry:
   --    SELECT id FROM queue_entries
   --    WHERE session_id = $1 AND status = 'ARRIVED'
   --    ORDER BY priority DESC, queue_rank ASC, serial_number ASC
   --    LIMIT 1 FOR UPDATE;
   -- 4. Update picked entry -> status = 'CALLED', called_at = NOW(), version = version + 1
   -- 5. Increment session state_version += 1 AND announcement_seq += 1
   -- 6. Insert queue_events + publish sanitized snapshot after COMMIT
   ```

---

## 4. API Design (Intent-Driven REST + Real-Time Push)

Use **intent-driven action endpoints** for workflow-critical transitions (so the server owns state invariants and ordering) rather than generic `PATCH` calls from clients.

### Authenticated Endpoints (`STAFF`, `DOCTOR`, `ADMIN`)

| Method | Endpoint | Roles | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/chambers/:chamberId/sessions` | `STAFF`, `DOCTOR` | Create a shift (`SCHEDULED` or `OPEN`). |
| `PATCH` | `/api/sessions/:id/lifecycle` | `STAFF`, `DOCTOR` | `OPEN`, `PAUSE` (with `pause_reason`, `pause_resume_at`), `RESUME`, `CLOSE`. |
| `GET` | `/api/patients?phone=...` | `STAFF`, `DOCTOR` | Returns **array** of matching patients for that normalized phone + last visit summary. |
| `POST` | `/api/patients` | `STAFF` | Create new patient profile (allows shared family phone). |
| `POST` | `/api/sessions/:id/queue` | `STAFF` | Enqueue patient (`Idempotency-Key` header required). Allocates serial atomically. |
| `POST` | `/api/sessions/:id/call-next` | `DOCTOR` *(or proxy `STAFF`)* | Atomic Call Next (supports Fast & Staging modes). |
| `POST` | `/api/queue/:entryId/call` | `DOCTOR` *(or proxy `STAFF`)* | Directly call a specific waiting patient (e.g., report showing / emergency). |
| `POST` | `/api/queue/:entryId/recall` | `DOCTOR` *(or proxy `STAFF`)* | Increments `recall_count` + `announcement_seq` to re-trigger TV chime/voice. |
| `POST` | `/api/queue/:entryId/transition` | `STAFF`, `DOCTOR` | Guarded transition (`CHECK_IN`, `ENTER_ROOM`, `SKIP`, `REINSERT`, `COMPLETE`, `CANCEL`, `UNDO`) with `expected_version`. |
| `PATCH` | `/api/queue/:entryId/billing` | `STAFF`, `ADMIN` | Update `fee_amount`, `payment_status`, `payment_method`. |
| `GET` | `/api/sessions/:id/summary` | `STAFF`, `DOCTOR`, `ADMIN` | Shift analytics: counts by visit type/status, avg consultation duration, revenue breakdown by payment method. |
| `POST` | `/api/chambers/:chamberId/displays` | `ADMIN`, `STAFF` | Provision or rotate a TV kiosk token (or pair via 6-digit code). |

### Public / Kiosk Endpoints (Sanitized Read Model Only)

| Method | Endpoint | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/display/state` | Kiosk Token (`Authorization` / HttpOnly cookie / route token) | Full versioned snapshot (used on initial load & 30s silent fallback poll). |
| `GET` | `/api/display/stream` | Kiosk Token | SSE stream (or Realtime Broadcast subscription auth) pushing versioned snapshots + heartbeats every 20s. |

### Sanitized TV Snapshot DTO (Zero PII / Billing Leakage)

```json
{
  "stateVersion": 142,
  "announcementSeq": 38,
  "serverTime": "2026-12-28T13:45:10Z",
  "chamber": { "name": "Room 201", "doctorName": "Dr. A. Rahman", "locale": "bn" },
  "session": {
    "status": "OPEN",
    "shiftName": "Evening",
    "pauseReason": null,
    "pauseResumeAt": null,
    "estimatedMinutesPerPatient": 8
  },
  "nowServing": {
    "serialNumber": 14,
    "displayName": "Md. R***",
    "visitType": "NEW",
    "priority": 0,
    "status": "CALLED",
    "calledAt": "2026-12-28T13:45:09Z",
    "recallCount": 0
  },
  "inRoom": null,
  "upNext": [
    { "serialNumber": 15, "displayName": "Fatema B***", "visitType": "REPORT", "priority": 0 }
  ],
  "waiting": [
    { "serialNumber": 16, "displayName": "Karim U***", "visitType": "FOLLOW_UP", "priority": 0 }
  ],
  "waitingCount": 14
}
```

**Why full versioned snapshots beat raw row diffs:**
- Total payload for 50 waiting patients is ~4–8 KB (gzipped < 2 KB).
- Client ignores any payload where `incoming.stateVersion <= current.stateVersion`.
- **No duplicate chimes on reconnect/poll:** TV triggers chime + voice **only** when `incoming.announcementSeq > lastAnnouncedSeq` **and** `serverTime - nowServing.calledAt < 60s`.

---

## 5. Security, Privacy & Multi-Tenancy Guardrails

1. **Never connect TV kiosks directly to `queue_entries` or `patients` via Supabase Realtime Postgres Changes.** Opening those tables to `anon` leaks phone numbers, full names, and fees. Always publish sanitized DTOs via **server-side Broadcast** or an **authenticated SSE endpoint**.
2. **Enforce PostgreSQL RLS** on every tenant table (`clinic_id = current_setting('app.clinic_id')::uuid` or Supabase JWT claim), with `ALTER TABLE ... FORCE ROW LEVEL SECURITY`.
3. **Configurable Privacy Masking on TV:** Default to `MASKED` (`S-14 • Md. R***`) or `SERIAL_ONLY` (`S-14`) per clinic preference; never transmit `phone`, `fee_amount`, `payment_status`, or clinical `notes` to the TV layer.
4. **Kiosk Token Rotation:** Store only `SHA-256(token)` in `displays.token_hash`, send `Referrer-Policy: no-referrer`, and allow 1-click revoke/rotate from the admin panel without breaking other chambers.

---

## 6. Real-Time & Smart TV Kiosk Engineering

| Real-World Problem | Architectural Fix |
| :--- | :--- |
| **Serverless SSE timeouts** (Vercel/Lambda kill connections after 10–300s) | Either deploy backend on a persistent container/VPS (Fly.io, Railway, DigitalOcean, or local clinic mini-PC) for native SSE + Postgres `LISTEN/NOTIFY`, **or** if serverless, use managed Realtime (Supabase Realtime Broadcast / Ably / Pusher). |
| **Smart TV / Android Box sleeps after 15 min** | Use Screen Wake Lock API (`navigator.wakeLock.request('screen')`) with visibility re-acquire + lightweight fallback keep-alive loop. |
| **Browser Audio Autoplay Policy** | Full-screen one-time `"Tap / Press OK to Start Display & Audio"` overlay using Web Audio API `AudioContext.resume()`. |
| **Broken Bengali / Local TTS on cheap TVs** | Bundle static MP3/OGG voice fragments locally (`/audio/chime.mp3`, `/audio/bn/serial.mp3`, `/audio/bn/14.mp3`, `/audio/bn/please_enter.mp3`) and play sequentially via an audio queue. Works **100% offline**, zero robotic TTS quirks, crisp pronunciation. |
| **Wi-Fi drop / silent frozen TV** | SSE auto-reconnect with exponential backoff + jitter, 20s server heartbeat, 30s silent HTTP poll fallback, and a subtle status badge (`Live` / `Reconnecting...` / `Offline — last synced 2m ago`). |
| **Long-running TV browser memory leaks** | Automatic soft page reload when `session.status === 'CLOSED'` and display has been running > 6 hours. |
| **TV Overscan & Viewing Distance** | Enforce 4% viewport safe padding, dark high-contrast palette, `font-variant-numeric: tabular-nums`, giant serial typography readable from 6–8 meters. |
| **Thermal Slip Printing Friction** | MVP: 58mm/80mm `@media print` receipt view + Chrome `--kiosk-printing` flag for silent 1-click printing. Pro: optional local print bridge (QZ Tray / ESC-POS WebSerial). |

---

## 7. Bangladesh-Specific Operations & Non-Docker Deployment

### 7.1 Bangladesh Clinic Adaptations
- **BD Phone Normalization:** Strip formatting and normalize `01XXXXXXXXX`, `8801XXXXXXXXX`, and `+8801XXXXXXXXX` to canonical `+8801XXXXXXXXX` (validated against `013`–`019` prefixes); non-unique to support shared family numbers.
- **Bilingual EN / BN (`বাংলা`) Support:** Toggle TV and printable slips between English and Bangla, including localized Bangla numerals (`০১২৩৪৫৬৭৮৯`) on the TV display for fast reading at distance.
- **Prayer Break Presets (`PAUSED`):** 1-click presets for Maghrib (`মাগরিবের নামাজের বিরতি`) and Isha (`এশার নামাজের বিরতি`) with countdown/resume ETA shown on TV.
- **Compounder / Proxy Mode:** `STAFF` can run doctor calling controls on behalf of senior doctors who prefer not to touch a device, alongside a mobile-friendly 1-button Doctor view.
- **Silent Priority ("রেফারেন্স / পরিচিত") vs Emergency:** `priority = 1` advances queue order cleanly without triggering an alarming Emergency badge; `priority = 2` displays the Emergency badge.
- **Nightly Settlement Breakdown:** Separate totals for **Cash (`নগদ`)**, **MFS (`bKash / Nagad / Rocket`)**, **Card**, and **Waived (`ফ্রি / রিপোর্ট`)**.

### 7.2 Non-Docker Deployment Matrix (Bangladesh)

| Deployment Target | Runtime Stack (No Docker) | Est. Monthly Cost | Best For |
| :--- | :--- | :--- | :--- |
| **Local Reception PC (LAN)** | Native Windows **Node.js LTS + PostgreSQL** managed via `pm2` / Windows Service | **৳0 / mo** *(needs ৳1.5k router Mini UPS + PC UPS)* | Single chamber with unreliable ISP; 100% offline LAN operation. |
| **Local BD Linux VPS** | Ubuntu + **Node.js + PostgreSQL + PM2 + Caddy** (free HTTPS) | **৳800 – ৳1,800 / mo** *(bKash/Nagad payable)* | Cloud hosting for 1–20 chambers without needing a USD Dual-Currency Card. |
| **Singapore VPS (`ap-southeast-1`)** | Ubuntu + **Node.js + PostgreSQL + PM2 + Caddy** | **৳550 – ৳750 / mo** *(\$4.50–\$6)* | Lowest fixed cloud cost with 35–55ms latency from BD. |
| **Vercel + Supabase (Singapore)** | Next.js + Supabase Postgres + **Realtime Broadcast** | **৳0** *(pilot)* → **৳3,000 / mo** *(\$25 Pro)* | Multi-clinic SaaS with zero ops and automatic daily backups. |

**Recommended Architecture:** Build a clean TypeScript codebase with an isolated `src/core/` domain engine (DTOs, state machine, queue ranking, BD phone normalizer, snapshot builder) so the exact same UI runs in Phase 1 (`BroadcastChannel` + `localStorage`) and seamlessly switches to Phase 2 (Fastify/Next API + PostgreSQL + SSE, or Supabase) without rewriting screens.

---

## 8. Improved Phased Build Roadmap

- **Phase 0 — Domain Contract & State Machine (1–2 days):**
  - Define shared TypeScript DTOs, pure state-machine transition engine, queue-rank/re-insertion logic, and unit tests covering every edge case (`Fast` vs `Staging` mode, undo, skipped re-insert, duplicate check-in).
- **Phase 1 — Interactive 3-Screen Prototype (3–5 days):**
  - Build Reception, Doctor Console, and TV Monitor synced across browser tabs in real time via **`BroadcastChannel API`** + `localStorage` persistence (using the exact v2 Snapshot DTO).
  - Test bilingual UI (EN/BN), chime + stitched audio queue, keyboard shortcuts, and 58mm/80mm thermal slip layout with an actual doctor/assistant before writing backend code.
- **Phase 2 — Production Backend, DB & Real-Time (1–2 weeks):**
  - PostgreSQL migrations (full v2 schema + partial unique indexes + RLS), auth/RBAC, atomic serial & `call-next` transactions, idempotency keys, persistent TV kiosk pairing, SSE / Broadcast push + 30s poll fallback.
  - Concurrency tests (simultaneous serial booking & simultaneous Call Next) and Wi-Fi drop/reconnect soak tests.
- **Phase 3 — Clinic Operations & Polish (1 week):**
  - Multi-member phone directory + visit history, fee/waiver/MFS reconciliation & daily shift report export, rolling median wait-time estimator, silent thermal printing setup, and automated daily DB backups.
