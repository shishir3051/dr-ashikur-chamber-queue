# ডা. আশিকুর রহমান — চেম্বার সিরিয়াল ও কিউ ব্যবস্থাপনা

Real-time 3-screen Doctor Chamber Queue Management preview built with Next.js 15, TypeScript, and Tailwind CSS — designed for **Dr. Ashikur Rahman** (*Registrar, Dept. of Medicine, Comilla Medical College Hospital, Cumilla*).

## 3 Synchronized Screens
- **Overview Hub (`/`):** Live chamber preview, KPI summary, and live chamber policy switches.
- **Reception Desk (`/reception`):** BD phone lookup (supports shared family phones — try `০১৭১১` / `01711`), walk-in & phone bookings, Cash/bKash/Free billing, nightly collection report, prayer break presets, and 58mm/80mm thermal slip printing.
- **Doctor Console (`/doctor`):** 1-click **Complete & Call Next**, Recall chime, Skip absent, 5-second Undo, keyboard shortcuts (`Space` / `R` / `S`), and direct Report calling.
- **Waiting Room TV (`/display`):** Royal-navy high-contrast kiosk with Bangla/English numerals, audio chime + voice callout queue, autoplay unlock gate, Wake Lock anti-sleep, and privacy-masked patient names.

## Local Development (No Docker)
```bash
npm install
npm run dev
```
Open `http://localhost:3000`. Open `/reception`, `/doctor`, and `/display` in separate tabs to test instant `< 5ms` cross-tab sync via `BroadcastChannel`.

## Deploy Preview on Vercel (Zero Config)
1. Push this repository to GitHub.
2. Go to [vercel.com/new](https://vercel.com/new) and import the repository.
3. Keep the default Next.js settings (no environment variables required for the Phase 1 preview) and click **Deploy**.

*Or deploy directly from your terminal:*
```bash
npx vercel
```

## Architecture Blueprint (Phase 2 Backend)
See [`BLUEPRINT_V2.md`](./BLUEPRINT_V2.md) for the full production PostgreSQL schema, RLS policies, atomic serial allocation SQL, and non-Docker deployment options (Local PC LAN, BD/Singapore VPS, or Vercel + Supabase).
