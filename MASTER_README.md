# KSLU Intercollegiate Sports Management Portal — Master Technical & Research Documentation

> **Comprehensive Technical Reference, Comparative Methodology Analysis, and Feature Inventory**  
> Prepared for Academic / Research Paper Authoring & System Architecture Documentation  
> **Organization:** Karnataka State Law University (KSLU), Navanagar, Hubballi – 580025, Karnataka, India  
> **Scope:** 136+ Affiliated Law Colleges · 13 Sports Disciplines · End-to-End Tournament Lifecycle (Registration → Eligibility → Scheduling → Draws → Rule-Validated Scoring → Verification & Protests → Master Chart & AI Operations)

---

## Table of Contents

1. [Abstract & Problem Context](#1-abstract--problem-context)
2. [Legacy Manual Workflow vs. Implemented Digital System (Comparative Analysis)](#2-legacy-manual-workflow-vs-implemented-digital-system-comparative-analysis)
3. [Quantifiable Impact & How This System Makes a Difference](#3-quantifiable-impact--how-this-system-makes-a-difference)
4. [System Architecture](#4-system-architecture)
5. [Complete Technology Stack](#5-complete-technology-stack)
6. [APIs, External Services & Security Integrations](#6-apis-external-services--security-integrations)
7. [Database Schema & Migrations (PostgreSQL + RLS + Triggers)](#7-database-schema--migrations-postgresql--rls--triggers)
8. [Complete Feature Inventory (Zero Omissions)](#8-complete-feature-inventory-zero-omissions)
   - [8.1 Public Portal](#81-public-portal)
   - [8.2 College Portal (2-Phase Participation & Eligibility Proforma)](#82-college-portal-2-phase-participation--eligibility-proforma)
   - [8.3 Admin Portal (Operations & Governance)](#83-admin-portal-operations--governance)
   - [8.4 Transparent Fixture & Bracket Engine (KSLU §1.6)](#84-transparent-fixture--bracket-engine-kslu-16)
   - [8.5 Deterministic 13-Sport Rules Engine](#85-deterministic-13-sport-rules-engine)
   - [8.6 Score Verification, Protests (§1.5), Sanctions (§1.7) & Auditability](#86-score-verification-protests-15-sanctions-17--auditability)
   - [8.7 Points Ledger & Master Chart](#87-points-ledger--master-chart)
   - [8.8 AI Sports Desk Assistant (Gemini + Human-in-the-Loop + Voice)](#88-ai-sports-desk-assistant-gemini--human-in-the-loop--voice)
   - [8.9 Automated Testing & Verification Suite](#89-automated-testing--verification-suite)
   - [8.10 Developer & Demo Tooling](#810-developer--demo-tooling)
9. [Security, Privacy & Regulatory Compliance](#9-security-privacy--regulatory-compliance)
10. [Repository File Structure](#10-repository-file-structure)
11. [Future Scope & Roadmap](#11-future-scope--roadmap)

---

## 1. Abstract & Problem Context

Karnataka State Law University (KSLU), Hubballi, coordinates annual intercollegiate sports tournaments across **136 affiliated law colleges** spanning multiple zones in Karnataka and covering **13 distinct sports disciplines** (Volleyball, Badminton, Table Tennis, Throwball, Tennikoit, Basketball, Football, Kabaddi, Cricket, Chess, Athletics, Cross Country, and Yoga) across Men's and Women's categories.

Historically, the entire university sports lifecycle—from inviting college participation and collecting student eligibility proformas to conducting draws, recording match scores, resolving protests, and compiling the final **Master Chart** (overall championship points table)—relied on paper forms, postal/email attachments, manual phone coordination, and hand-typed spreadsheets. At scale (136 colleges × ~20–40 events), manual administration suffered from:

1. **Late and fragmented confirmations:** Physical directors had no real-time visibility into which colleges confirmed which events until deadlines passed.
2. **Error-prone Eligibility Proformas:** Handwritten or inconsistently typed 12-column student eligibility sheets led to missing admission/DOB dates, illegible hall-ticket numbers, and last-minute eligibility disputes at venues.
3. **Opaque or non-reproducible tournament draws:** Physical draws of lots lacked an immutable, verifiable seed/draw record.
4. **Unchecked rule violations on paper score sheets:** Paper forms accept mathematically or rule-impossible scores (e.g., a Volleyball set of `26–23`, a Badminton game of `21–20`, a Football knockout match ending in a draw without extra time/penalties, or an Athletics runner not registered in the college's eligibility proforma).
5. **Corrupted Master Chart calculations:** Manual spreadsheet entry produced arithmetic/typing errors (such as garbled cells like `"1450"` or `"-105"` observed in prior printed charts), unrecorded adjustments, and disputes over tie-breaking or dense ranking.
6. **High administrative friction:** Staff had to navigate fragmented records to answer routine operational queries or update schedules across 40+ events.

The **KSLU Intercollegiate Sports Management Portal** solves these problems end-to-end through a full-stack Next.js 16 + Supabase PostgreSQL + deterministic TypeScript rules-and-bracket engine + human-in-the-loop Gemini AI assistant architecture.

---

## 2. Legacy Manual Workflow vs. Implemented Digital System (Comparative Analysis)

The following table provides a direct, research-ready comparison between the traditional manual/paper-based methodology and the implemented digital system across every operational dimension:

| Dimension | Older / Legacy Manual Method | Implemented Digital System | Architectural / Algorithmic Mechanism |
|---|---|---|---|
| **College Onboarding & Auth** | Paper circulars, ad-hoc emails, shared spreadsheets of contacts | Self-service email activation (`POST /api/auth/activate`) with password setup & role-based Supabase Auth | Pre-seeded `college_emails` table linked to `auth.users` via PKCE callback (`/auth/callback`); zero email enumeration |
| **Phase 1: Event Confirmation** | Physical reply slips / phone calls / scattered emails | Online Yes/No matrix per sport × gender with Draft & Final Submit lock | `initial_responses` + `initial_submissions` (versioned JSONB snapshot) + DB trigger `enforce_initial_phase()` |
| **Deadline Enforcement** | Informal grace periods, manual date checking | Automated time-gated `portal_windows` (`auto`, `force_open`, `force_close`) + per-college extensions | `is_phase_open()` PostgreSQL function + `college_window_extensions` + DB triggers |
| **Phase 2: Eligibility Proforma** | Handwritten/typed physical sheets (12 columns × 12 players) mailed or carried to venue | Structured 12-field web matrix (1–12 players) with draft saving, strict Final Submit validation, and official A3/A4 print view | `detailed_forms` + `detailed_players` + `enforce_detailed_phase()` trigger + `/college/detailed-form/[eventId]/print` |
| **Venue & Schedule Distribution** | Printed circulars / WhatsApp forwards; outdated PDFs | Live public searchable & filterable Venue Board (`/venues`) with status badges (`TBA`, `Confirmed`, `Postponed`, `Cancelled`) | `event_venues` table + `PublicVenuesList.tsx` with search, gender filter, and print CSS |
| **Tournament Draws (KSLU §1.6)** | Manual paper chits / spreadsheet brackets; hard to verify seeding or byes | Deterministic seeded knockout draw & round-robin league generator with verifiable `draw_seed` code | `src/lib/fixtures/bracket.ts` (`cyrb53`-style hash + `mulberry32` PRNG), automatic top-4 seeding from prior season, opposite-half placement, automatic byes to top seeds |
| **Sanctions / Debarment (KSLU §1.7)** | Manual memory or paper files; debarred colleges could accidentally be drawn | Automated sanctions register blocking debarred colleges from fixture generation | `sanctions` table (max 3-year check constraint) enforced in Draw Setup UI and server actions |
| **Score Recording & Validation** | Paper score sheets accepting any number; rule violations discovered too late | Sport-specific interactive score sheets checked live against a **deterministic 13-sport rules engine** | `src/lib/scoring/*` (`validateScore()`) + PostgreSQL `CHECK` constraint `match_scores_no_errors` blocking invalid saves |
| **Score Verification & Corrections** | Single-person typing into Excel; silent overwrites without history | Multi-stage workflow (`draft → submitted → verified → published`) + mandatory `correction_reason` + `superseded` history | Versioned `match_scores` table + `rebuildBracket()` staleness detection preventing silent bracket corruption |
| **Protests (KSLU §1.5)** | Paper letters with manual timestamping and ad-hoc holds | Structured protest filing enforcing 30-minute window (`protests_within_30_min` SQL constraint) & ₹5,000 fee receipt tracking | `protests` table; marks match `under_protest` and holds event points until Sports Committee decision |
| **Master Chart & Points** | Hand-typed Excel/Word tables prone to arithmetic/typo errors | **Append-only Points Ledger** (`point_entries`) with SQL `DENSE_RANK()` view (`college_totals`) + CSV/Print export | `college_totals` SQL view + `superseded_at` soft-history + mandatory reason for manual/penalty entries |
| **Season Archiving** | Unprotected files that can be accidentally edited later | Cryptographic/DB-level **Season Lock** (`seasons.status = 'locked'`) | PostgreSQL trigger `enforce_season_unlocked()` rejecting all mutations on locked seasons |
| **Staff Operations & Queries** | Navigating multiple folders/spreadsheets; high training barrier | Natural-language & voice-enabled **AI Sports Desk Assistant** (`/admin/assistant` + floating widget) | Gemini Function Calling + HMAC-SHA256 signed single-use confirmation cards (`15 min` TTL) + `audit_log` |

---

## 3. Quantifiable Impact & How This System Makes a Difference

1. **Zero Rule-Illegal Scores Enter the Official Record:**  
   By encoding KSLU's *Rules & Regulations* and the respective national/international federation rules (FIVB, BWF, ITTF, FIBA, IFAB, AKFI, BCCI/MCC, FIDE/Swiss, World Athletics) into a **pure, deterministic TypeScript rules engine** backed by **145 automated unit tests across 31 test suites**, impossible scores (e.g., `26–23` in Volleyball, `19.7` overs in Cricket, `1–1` knockout draw in Football without extra time/penalties, or unregistered athletes in Athletics) are blocked both in the browser UI and at the PostgreSQL constraint level (`match_scores_no_errors`).
2. **Elimination of Master Chart Arithmetic & Transcription Errors:**  
   Totals and ranks are **never typed by hand**. They are computed dynamically from the `point_entries` ledger via the `college_totals` PostgreSQL view using `DENSE_RANK()`. Equal totals automatically share a rank, penalties require a mandatory reason and negative value constraint, and recalculations supersede rather than delete prior rows.
3. **Transparent, Reproducible, and Tamper-Evident Draws:**  
   Using a deterministic PRNG (`mulberry32`) seeded by a recorded `draw_seed`, any stakeholder can re-run and verify that a knockout draw fairly placed seeds 1–4 from the previous season, assigned byes to top seeds, and shuffled remaining teams without bias. Post-publication fixture edits require a written `change_reason` and `change_approved_by`.
4. **Cascade-Safe Bracket Integrity:**  
   If an earlier round's result is corrected after a later round was already recorded, `rebuildBracket()` detects and flags the downstream match as `stale` and refuses silent auto-overwrites until the later result is revoked—guaranteeing that the tournament bracket can never become silently inconsistent.
5. **DPDP Act 2023-Conscious AI Operations:**  
   Staff can manage schedules, windows, extensions, and announcements in plain English or via voice (`Web Speech API`), while **zero student personal data** (`detailed_players`) is ever exposed to the Gemini API, and **every database write requires an explicit human click** on an HMAC-signed, 15-minute, single-use confirmation card.
6. **End-to-End Auditability & Historical Integrity:**  
   Every AI-assisted change, post-publication fixture/score correction, and point adjustment is logged with before/after values and reasons; locked seasons are protected at the database trigger level (`enforce_season_unlocked()`).

---

## 4. System Architecture

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                         CLIENT LAYER (Browser / Next.js)                     │
│  • Public Pages: Landing (/), Public Venue Board (/venues)                   │
│  • College Portal (/college/*): Dashboard, Phase 1 Matrix, Phase 2 Proforma  │
│    & Official A3/A4 Print View                                               │
│  • Admin Portal (/admin/*): Dashboard, Colleges, Sports, Venues, Windows,    │
│    Participation, Announcements, Scores & Results, Master Chart, AI Widget   │
│  • Client-side live score validation (src/lib/scoring/*) + Web Speech API    │
└───────────────────────────────────┬──────────────────────────────────────────┘
                                    │ HTTPS / Server Actions / REST API
┌───────────────────────────────────▼──────────────────────────────────────────┐
│                     NEXT.JS 16 APP ROUTER (SERVER LAYER)                     │
│  • Middleware (src/middleware.ts): Supabase SSR session refresh & routing    │
│  • Server Actions (results/actions.ts, results/score-actions.ts)             │
│  • API Routes:                                                               │
│    - POST /api/auth/activate   (College account provisioning & reset link)   │
│    - POST /api/agent/chat      (Gemini tool-calling loop, read + proposals)  │
│    - POST /api/agent/confirm   (HMAC verification & atomic DB execution)     │
│  • Deterministic Engines (Pure TS, shared with client):                      │
│    - Scoring Rules Engine (src/lib/scoring/*)                                │
│    - Fixture & Bracket Engine (src/lib/fixtures/bracket.ts)                  │
│    - Results & Standings Engine (src/lib/results/compute.ts)                 │
└──────────┬───────────────────────────────────────────────────┬───────────────┘
           │                                                   │
           ▼                                                   ▼
┌──────────────────────────────┐                   ┌───────────────────────────┐
│   SUPABASE (PostgreSQL +     │                   │   EXTERNAL APIs           │
│   Auth + RLS + Triggers)     │                   │  • Google Gemini API      │
│  • 20 Core Tables (0000)     │                   │    (gemini-3.5-flash-lite │
│  • RLS Policies (0001)       │                   │     / flash-lite-latest)  │
│  • Phase Triggers (0002)     │                   │  • Gmail SMTP (Nodemailer)│
│  • 7 Scoring Tables +        │                   │  • Cloudflare Turnstile   │
│    college_totals View (0003)│                   │    (configured for bot    │
│  • Season Lock Trigger       │                   │     protection)           │
└──────────────────────────────┘                   └───────────────────────────┘
```

---

## 5. Complete Technology Stack

| Layer | Technology | Version | Role in Project |
|---|---|---|---|
| **Framework** | Next.js (App Router) | `16.3.7` | Full-stack React framework, SSR, Server Actions, API Routes, Middleware |
| **UI Library** | React / React DOM | `19.2.8` | Component-based interactive UI |
| **Language** | TypeScript | `^5` | End-to-end static typing across UI, server actions, and engines |
| **Styling** | Tailwind CSS + `@tailwindcss/postcss` | `^4` | Utility-first styling with CSS custom property brand tokens (`--color-kslu-maroon`, `--color-kslu-green`, `--color-kslu-saffron`, `--color-kslu-gold`) |
| **Icons** | Lucide React | `^1.49.0` | Consistent vector iconography across all portals |
| **Database & Auth** | Supabase (`@supabase/supabase-js`, `@supabase/ssr`) | `^2.117.2` / `^0.12.7` | Managed PostgreSQL, JWT Auth, PKCE callback, Row Level Security (RLS) |
| **Forms & Validation** | React Hook Form + `@hookform/resolvers` + Zod | `^7.89.0` / `^5.9.1` / `^4.6.5` | Schema-validated form handling |
| **Email Transport** | Nodemailer | `^10.0.13` | SMTP email delivery (configured for Gmail App Password on port 465 SSL) |
| **AI / LLM** | Google Gemini REST API (`v1beta`) | `gemini-3.5-flash-lite` / `gemini-flash-lite-latest` | Function-calling conversational assistant for Sports Section admins |
| **Voice Input** | Browser Web Speech API (`SpeechRecognition` / `webkitSpeechRecognition`) | Native | Hands-free voice-to-text input in the AI Assistant |
| **Test Runner** | Node.js Native Test Runner (`node --import tsx --test`) | Node LTS + `tsx ^4.23.15` | Runs 145 unit tests across 31 suites (`npm test`) |
| **Utilities** | `clsx` (`^2.1.1`), `tailwind-merge` (`^3.7.0`), `dotenv` (`^18.0.4`) | — | Class merging and CLI script environment loading |
| **Linting** | ESLint + `eslint-config-next` | `^9` / `16.3.7` | Static code quality and Next.js rule enforcement |

---

## 6. APIs, External Services & Security Integrations

### 6.1 Internal REST API Endpoints
1. **`POST /api/auth/activate`** (`src/app/api/auth/activate/route.ts`)
   - Normalizes email, checks `college_emails` via service-role client.
   - Provisions a Supabase Auth user if not yet created and links `auth_user_id`.
   - Calls `supabaseAdmin.auth.resetPasswordForEmail()` redirecting to `/auth/callback?next=/set-password`.
   - Always returns HTTP `200 { success: true }` to prevent email enumeration.
2. **`POST /api/agent/chat`** (`src/app/api/agent/chat/route.ts`)
   - Verifies admin identity via `requireAdmin()` against the `admins` table.
   - Runs a multi-turn Gemini function-calling loop using read-only tools and proposal-drafting tools (`src/lib/agent/tools.ts`).
   - Signs any write proposals with HMAC-SHA256 (`src/lib/agent/proposals.ts`).
3. **`POST /api/agent/confirm`** (`src/app/api/agent/confirm/route.ts`)
   - Re-verifies admin identity, HMAC signature, 15-minute expiration, admin binding, single-use nonce (checked against `audit_log`), and optimistic concurrency timestamps before executing the mutation and writing an `audit_log` record.
4. **`GET /auth/callback`** & **`GET/POST /auth/signout`**
   - Handles Supabase PKCE code exchange and session termination.

### 6.2 External Services
- **Supabase (PostgreSQL + Auth):** Uses 4 distinct client wrappers:
  - `src/lib/supabase/client.ts` (Browser client)
  - `src/lib/supabase/server.ts` (SSR cookie-based client)
  - `src/lib/supabase/admin.ts` (Service-role client bypassing RLS for trusted server operations)
  - `src/lib/supabase/middleware.ts` (Session refresh middleware)
- **Google Gemini API (`generativelanguage.googleapis.com/v1beta/models`):** Server-only REST integration with automatic model fallback (`GEMINI_MODEL` → `gemini-3.5-flash-lite` → `gemini-flash-lite-latest`), 25s timeout, and in-memory working-model caching.
- **Gmail SMTP (Nodemailer):** Configured via `SMTP_USER` and `SMTP_PASS` (Google App Password).
- **Cloudflare Turnstile:** Site/Secret keys configured in `.env.example` / `.env.local` for bot protection (pending UI widget integration).

---

## 7. Database Schema & Migrations (PostgreSQL + RLS + Triggers)

The database schema is defined across **4 idempotent SQL migrations** in `supabase/migrations/`:

### Migration `0000_init_schema.sql` (20 Core Tables)
- **Identity & Directory:** `colleges`, `college_emails`, `admins`
- **Sports & Scheduling:** `sports`, `sport_events`, `event_venues`
- **Window Control:** `portal_windows` (`initial` / `detailed`, `opens_at`, `closes_at`, `manual_override`), `college_window_extensions`
- **Phase 1 & 2 Submissions:** `initial_responses`, `initial_submissions` (versioned JSONB snapshot), `detailed_forms` (`status`, `reference_no`), `detailed_players` (12 eligibility fields per player), `detailed_submission_history`
- **Comms & Governance:** `notifications`, `notification_reads`, `email_outbox`, `reminder_log`, `audit_log`, `app_settings`, `import_issues`

### Migration `0001_rls.sql` (Row Level Security)
- Enforces database-level isolation between public readers, authenticated college users (restricted to their own `college_id`), and admins (`is_admin()`).

### Migration `0002_triggers.sql` (Phase Integrity Triggers)
- `enforce_initial_phase()` (`tr_enforce_initial_phase`): Blocks college edits when Phase 1 is closed and prevents flipping `YES` → `NO` if a `detailed_form` already exists.
- `enforce_detailed_phase()` (`tr_enforce_detailed_phase`): Blocks college edits when Phase 2 is closed and requires `participating = true` in `initial_responses`.

### Migration `0003_scoring.sql` (7 Scoring Tables + View + Season Lock Trigger)
- `seasons` (`active` | `locked`)
- `event_formats` (`sport_kind`, `format`: `knockout` | `league` | `league_knockout` | `swiss` | `ranked`, `sub_competition` for Throwball/Tennikoit, `rule_overrides` JSONB, `settings` JSONB)
- `fixtures` (linked bracket tree via `next_fixture_id`, `next_slot`, `loser_next_fixture_id`, `loser_next_slot`, `seed_a`, `seed_b`, `draw_seed`, `published`, `change_reason`, `change_approved_by`)
- `match_scores` (versioned `draft` → `submitted` → `verified` → `published` | `rejected` | `superseded`, stores `sheet` JSONB, `rule_profile` snapshot, `validation` JSONB, `outcome` JSONB, `under_protest`, `rejection_reason`, `correction_reason`; SQL `CHECK` constraint `match_scores_no_errors` forbids non-draft/rejected/superseded saves if `validation.errors` is non-empty)
- `protests` (KSLU §1.5: SQL `CHECK` constraint `protests_within_30_min` enforces filing within 30 minutes of `match_ended_at`, default ₹5,000 fee + receipt number, Sports Committee decision)
- `sanctions` (KSLU §1.7: SQL `CHECK` constraint `sanctions_dates` enforces debarment ≤ 3 years)
- `event_standings` (final places 1–4, `auto` or `manual` with mandatory note)
- `point_entries` (append-only ledger; `auto` | `manual` | `penalty`; `superseded_at` for history; `point_entries_penalty_negative` constraint)
- **View `college_totals`:** Computes `SUM(points)` and `DENSE_RANK()` per season where `superseded_at IS NULL`.
- **Trigger `enforce_season_unlocked()`:** Blocks `INSERT`/`UPDATE`/`DELETE` on `event_formats`, `fixtures`, `match_scores`, `event_standings`, and `point_entries` whenever the parent season is `locked`.

---

## 8. Complete Feature Inventory (Zero Omissions)

### 8.1 Public Portal
- **Landing Page (`/`):** Dynamic server-read hero carousel (`HeroCarousel.tsx` reading `/public/gallery/`), KSLU 2025-26/2026-27 hero CTA, 4-card Quick Links grid (Venues, College Login, Admin Login, Help), and a 3-step "How to Participate" guide.
- **Public Venue & Schedule Board (`/venues`):** Live view of all active sports and events with text search (sport, venue, city), category filter (`All` / `Men` / `Women`), Expand/Collapse All, status badges (`Confirmed`, `Postponed`, `Cancelled`, `TBA`), organizer contact details, and print-friendly CSS.

### 8.2 College Portal (2-Phase Participation & Eligibility Proforma)
- **Account Activation (`/activate`):** First-time email verification triggering Supabase password setup.
- **Login (`/login`), Forgot Password (`/forgot-password`), Set Password (`/set-password`).**
- **College Dashboard (`/college/dashboard`):** Displays recent admin announcements (`notifications`) and live status cards for Phase 1 (Pending/Submitted with timestamp) and Phase 2 (progress `X/Y` finalized, locked until Phase 1 is submitted).
- **Phase 1 — Initial Confirmation (`/college/initial-form`):** Yes/No radio matrix for all active sport × gender events, unanswered event counter, **Save Draft**, **Final Submit** (creates immutable `initial_submissions` snapshot and locks form), and window-based locking.
- **Phase 2 — Detailed Eligibility Proforma (`/college/detailed-form` & `/[eventId]`):** Lists only events confirmed `YES` in Phase 1; provides a 12-row spreadsheet-style player entry matrix with 12 official KSLU fields (SSLC Full Name, Father's Name, DOB, Qualifying Exam Name, Exam Date & Year, Hall Ticket/Fee Receipt No., Present Class, Present Course, Course Duration, First Admission to Law University, First Admission to Present Course, Remarks), Add/Remove row (1–12), Save Draft, strict Final Submit validation, and per-college deadline extension support.
- **Official Printable Eligibility Proforma (`/college/detailed-form/[eventId]/print`):** A3/A4 print-ready layout with KSLU Hubballi header, branding logos, pre-filled college/sport/player data, guaranteed 12-row table, `DD/MM/YYYY` date formatting, official certification statement, signature blocks (Date, College Seal, Physical Education Director, Director), and auto-triggered `window.print()` via `PrintTrigger.tsx`.

### 8.3 Admin Portal (Operations & Governance)
- **Admin Login (`/admin/login`) & Protected Layout (`/admin/(protected)/layout.tsx`):** Sidebar navigation across all 9 admin sections plus the persistent floating AI Assistant widget.
- **Admin Dashboard (`/admin/dashboard`):** Summary tiles (Total Colleges, Initial Confirmations Received, Detailed Forms Submitted) and Phase 1/2 window status cards.
- **Colleges Directory (`/admin/colleges`):** View all 136+ colleges, add new colleges with primary email, and delete colleges.
- **Sports Setup (`/admin/sports`):** View configured sports, types (Team/Individual), and gender events.
- **Venue & Schedule Manager (`/admin/venues`):** Per-event editor for venue text, city/location, start/end dates, contact name/phone, status, and remarks.
- **Portal Windows Controller (`/admin/windows`):** Configure `opens_at`, `closes_at`, and `manual_override` (`Auto`, `Force Open Now`, `Force Close Now`) for both phases.
- **Participation Tracker (`/admin/participation`):** Real-time matrix of every active college's Phase 1 status and Phase 2 completion ratio (`X / Y Finalized`).
- **Announcements (`/admin/announcements`):** Publish and delete broadcast notifications pushed to college dashboards.
- **System Settings (`/admin/settings`):** Placeholder page for future global toggles (e.g., maintenance mode).

### 8.4 Transparent Fixture & Bracket Engine (KSLU §1.6)
Implemented in `src/lib/fixtures/bracket.ts` and `src/app/admin/(protected)/results/[formatId]/DrawSetup.tsx` + `FixturesView.tsx`:
- **Knockout Draw:** Supports any number of teams, calculates power-of-2 bracket size, assigns byes in the preliminary round with preference to top seeds, places Seeds 1 & 2 in opposite halves and Seeds 3 & 4 in separate quarters, and shuffles remaining teams using a deterministic PRNG (`mulberry32`) seeded by a recorded `draw_seed`.
- **Auto-Seeding:** Automatically pulls Seeds 1–4 from the previous season's `event_standings`.
- **Sanctions Check (KSLU §1.7):** Highlights debarred colleges in red and blocks them from entering the draw.
- **Manual Physical Draw Override:** Allows moving unseeded teams to match a physical draw of lots while keeping seeds locked.
- **League (Round-Robin) Draw:** Generates all unique pairings across rounds.
- **Draft vs. Published Fixtures:** Draft draws can be re-drawn freely; once published, editing any fixture requires a written `change_reason` and `change_approved_by`.
- **Optional Third-Place Match:** Automatically routes losing semi-finalists to a 3rd/4th-place playoff when enabled.

### 8.5 Deterministic 13-Sport Rules Engine
Implemented in `src/lib/scoring/` (`profiles.ts`, `rally.ts`, `timed.ts`, `cricket.ts`, `chess.ts`, `athletics.ts`, `yoga.ts`, `types.ts`, `index.ts`). Every check produces **Hard Errors** (blocking save) or **Warnings** (flagged for reviewer):

| Sport | Rule Profile & Key Validations Implemented |
|---|---|
| **Volleyball (M/W)** | KSLU 2.5 + FIVB: Best of 3 sets to 25 (win by 2), 3rd set to 15; blocks invalid deuce/3rd-set scores (e.g. `26–23`, 3rd set after `2–0`); warns on lopsided `25–0` to `25–5` without default. |
| **Badminton (M/W Team Tie)** | KSLU 2.2 + BWF: Men 5 rubbers (S1, S2, D1, RS, RD; first to 3), Women 3 rubbers (S1, D1, RS; first to 2); 21-pt (cap 30) or 15-pt (cap 21) games; blocks rubbers after tie decided, squad limits, and repeat singles. |
| **Table Tennis (M/W Team Tie)** | KSLU 2.6 + ITTF: Men best of 5 games (A–X, B–Y, C–Z, A–Y, B–X; first to 3), Women best of 3 games (first to 2); 11 pts win by 2; enforces KSLU player letter order. |
| **Throwball (W)** & **Tennikoit (W)** | Scored as two separate sub-competitions under one event (`sub_competition`). Throwball: best of 3 sets to 15 or 21, squad 9–12. Tennikoit: best of 3 sets to 11 (cap 12), 3-rubber tie, squad 2–4. **Cross-check (`findOverlaps`)** blocks/flags same player in both on the same day & venue. |
| **Basketball (M/W)** | KSLU 2.7 + FIBA: 4 quarters + overtime(s) until a winner; blocks tied finals, OT when not level, quarter sum mismatches, negative scores; supports `20–0` forfeit. |
| **Football (M)** | KSLU 2.9 + IFAB Law 10: 2 halves, max 5 substitutions; knockout ties require Extra Time + Penalty Shoot-out; **replays IFAB shoot-out math** to block impossible shoot-out scores (e.g., `5–1`, `6–4`); allows draws in league format. |
| **Kabaddi (M/W)** | KSLU 2.4 + AKFI: Raid/bonus/all-out/super-tackle breakdown must sum to total; all-out & super-tackle points must be multiples of 2; knockout tie-break sequence (`Extra Time → 5 Raids → Golden Raid`). |
| **Cricket (M)** | KSLU + BCCI/MCC: 12 or 20 overs, max 4 overs/bowler; validates `x.y` overs (`y` in `0–5`), wickets `≤ 10`, bowler limits, chase/target logic, Super Over / run-rate tie-break. |
| **Chess (M/W)** | KSLU Swiss (team 4+1 or individual): Win `1`, Draw `½`, Loss `0`; blocks repeat pairings, multiple byes, player on two boards; computes standings via **Buchholz Cut 1 → Sonneborn-Berger → Direct Encounter**. |
| **Athletics (M/W)** | KSLU Zonal & Inter-Zonal events (`100m`–`5000m`, `4×100`, `4×400`, `LJ`, `HJ`, `TJ`, `Discus`, `Javelin`, `Shot Put`): Enforces event limits per athlete, relay 4-athlete college check, time/mark vs. place order, World/National record sanity checks, and **proforma eligibility verification** (athlete must exist in submitted `detailed_players`). |
| **Cross Country (M/W)** | KSLU 10 km: Team score = sum of top 5 finishers (lowest wins); teams with `< 5` finishers are unranked; tie-break by last scorer's position. |
| **Yoga (M/W)** | Individual & Team (3–5): Judge marks `0–10`, automatically drops highest and lowest judge marks (`asanaScore`), flags judge spread `> 3`. |

- **Pending KSLU Confirmations (`PENDING_KSLU`):** Unconfirmed policy items (e.g., exact point values, 3rd-place match rule, Throwball/Tennikoit combined vs. separate points) are surfaced as non-blocking badges and configurable in Event Settings without code changes.

### 8.6 Score Verification, Protests (§1.5), Sanctions (§1.7) & Auditability
Implemented in `src/app/admin/(protected)/results/[formatId]/` (`ResultsPanel.tsx`, `ScoreForms.tsx`, `StandingsPanel.tsx`) and `src/lib/results/compute.ts`:
- **Two-Step Review Queue:** `draft → submitted → verified → published` (or `rejected` with mandatory reason).
- **Walkover / Forfeit / Abandoned:** Supported with mandatory reason.
- **Post-Publish Corrections:** Require a written `correction_reason`; prior score versions are preserved as `superseded`.
- **Cascade Staleness Guard (`rebuildBracket`):** Automatically advances verified/published winners (and semi-final losers to 3rd place), and flags downstream matches as `stale` if an earlier round is modified.
- **Protest Management (KSLU §1.5):** Records protests within 30 minutes of match end with ₹5,000 fee receipt; holds event points (`under_protest`) until the Sports Committee records `upheld` or `rejected` with a decision note.

### 8.7 Points Ledger & Master Chart
Implemented in `src/app/admin/(protected)/results/master-chart/` (`page.tsx`, `MasterChartClient.tsx`):
- **Automatic Points Awarding:** Computes places 1–4 when an event completes and writes `point_entries` (superseding prior auto entries on recalculation).
- **Manual Adjustments & Penalties:** Admins can add positive adjustments or negative penalties (both require a mandatory `reason`).
- **Master Chart View:** Displays Top 10 summary, full college-by-event matrix, adjustments column, computed totals, and `DENSE_RANK()` rankings.
- **Exports & Season Lock:** One-click **Excel / CSV download**, **Print** view, **Recalculate All Events**, and **Super Admin Season Lock / Unlock**.

### 8.8 AI Sports Desk Assistant (Gemini + Human-in-the-Loop + Voice)
Implemented in `src/lib/agent/` (`agent.ts`, `auth.ts`, `gemini.ts`, `proposals.ts`, `tools.ts`) and `src/app/admin/(protected)/assistant/` (`page.tsx`, `AssistantChat.tsx`, `AssistantWidget.tsx`):
- **Accessible Everywhere in Admin:** Full-page chat at `/admin/assistant` AND a persistent floating ✨ widget across all admin pages (state preserved across navigation, `Esc` to minimize).
- **Voice Input:** Built-in microphone button using browser `SpeechRecognition` / `webkitSpeechRecognition`.
- **10 Read-Only Operational Queries:** Event schedules/venues, TBA events, participation counts, participating colleges list, pending Phase 1 colleges, pending Phase 2 colleges, portal window status, college status lookup, daily dashboard summary, and recent announcements.
- **4 Write Proposal Tools (Human-in-the-Loop):**
  1. `schedule_event` (`event_venues`)
  2. `update_portal_window` (`portal_windows`)
  3. `extend_college_deadline` (`college_window_extensions`)
  4. `post_announcement` (`notifications`)
- **Tamper-Proof Confirmation Cards:** Every write returns a diff card (`old → new`) signed with HMAC-SHA256 (`AGENT_SIGNING_SECRET`), bound to the requesting admin's ID, valid for **15 minutes**, single-use (nonce checked in `audit_log`), and guarded by optimistic concurrency checks.

### 8.9 Automated Testing & Verification Suite
Run via `npm test` (`node --import tsx --test "src/**/*.test.ts"`):
- **145 passing unit tests across 31 test suites** (0 failures), covering:
  - `src/lib/fixtures/__tests__/bracket.test.ts` (seeding, byes, deterministic draw codes, manual placement, league pairings)
  - `src/lib/results/__tests__/compute.test.ts` (bracket advancement, 3rd place, staleness detection, league tables, dense ranking)
  - `src/lib/scoring/__tests__/profiles.test.ts`, `rally.test.ts`, `timed.test.ts`, `cricket.test.ts`, `chess.test.ts`, `athletics-yoga.test.ts`

### 8.10 Developer & Demo Tooling
- **Demo Seeder (`scripts/demo-seed.ts`):** Seeds 8 demo colleges (`DEMO01–DEMO08`), locked 2024-25 season, active season, debarment sanction on `DEMO08`, pending protest in Kabaddi, upset penalty shootout in Football, overtime Basketball, Swiss Chess rounds, Cross Country, Athletics 100m, and a `-10` Master Chart penalty—plus `--reset` to cleanly wipe all demo data without touching real colleges.
- **Admin & Data Scripts:** `create-super-admin.ts`, `import-colleges.ts` (imports 136 colleges from `law_colleges_136.md`), `create-dummy-college.ts`, `add-test-email.ts`, `test-activation.ts`, `sync-admin.ts`, `force-reset-admin.ts`, `server-only-stub.mjs`.
- **Reference Documentation (`docs/`):** `SCORING_PRD.md`, `AI_AGENT_PRD.md`, `SPORT_RULES_REFERENCE.md`, `RULES & REGULATIONS.md`, `FIVB-Volleyball_Rules2025_2028-EN-v05.md`, `DEMO_GUIDE.md`.

---

## 9. Security, Privacy & Regulatory Compliance

1. **DPDP Act 2023 Data Minimization (AI Boundary):** No agent tool reads or transmits `detailed_players` (student names, father's names, DOBs, hall ticket numbers) to the Gemini API. Only aggregate counts, college names, and event metadata are shared.
2. **Database-Enforced Access Control:** Row Level Security (`0001_rls.sql`), phase/deadline triggers (`0002_triggers.sql`), score validity constraints (`match_scores_no_errors`), protest time-window constraints (`protests_within_30_min`), and season lock triggers (`enforce_season_unlocked()`).
3. **Zero Client-Side Secret Exposure:** `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, `AGENT_SIGNING_SECRET`, `SMTP_PASS`, and `TURNSTILE_SECRET_KEY` remain strictly server-only (`import 'server-only'`).
4. **Anti-Enumeration Auth:** `/api/auth/activate` always returns `200 { success: true }` regardless of whether an email exists.

---

## 10. Repository File Structure

```
kslu-intercollegiate-website/
├── docs/                            # PRDs, KSLU rules, sport rules reference, demo guide
├── public/                          # Branding logos & gallery carousel images
├── scripts/                         # Demo seed/reset, college import, admin/test CLI scripts
├── supabase/
│   ├── migrations/                  # 0000_init_schema.sql, 0001_rls.sql, 0002_triggers.sql, 0003_scoring.sql
│   └── seed.sql                     # Initial seed data
├── src/
│   ├── middleware.ts                # Session refresh & route protection
│   ├── components/HeroCarousel.tsx  # Landing page gallery carousel
│   ├── lib/
│   │   ├── agent/                   # Gemini client, tools, HMAC proposals, admin auth
│   │   ├── fixtures/                # Deterministic bracket/league generator + tests
│   │   ├── results/                 # Bracket rebuild, standings, dense rank + tests
│   │   ├── scoring/                 # 13-sport rules engine + tests (145 total tests)
│   │   └── supabase/                # client, server, admin, middleware helpers
│   └── app/
│       ├── page.tsx, venues/        # Public landing & venue board
│       ├── login/, activate/, forgot-password/, set-password/, auth/
│       ├── api/                     # /api/auth/activate, /api/agent/chat, /api/agent/confirm
│       ├── college/                 # Dashboard, initial-form, detailed-form, print proforma
│       └── admin/(protected)/       # Dashboard, colleges, sports, venues, windows,
│                                    # participation, announcements, assistant, results, master-chart
├── .env.example                     # Environment variable template
├── law_colleges_136.md              # Master list of 136 KSLU-affiliated law colleges
├── SETUP_ENVIRONMENT.md             # Non-technical environment setup guide
├── PROJECT_DETAILS.md               # Earlier project summary
└── MASTER_README.md                 # This master research & technical document
```

---

## 11. Future Scope & Roadmap

As documented in `docs/SCORING_PRD.md`, `docs/AI_AGENT_PRD.md`, and the codebase placeholders:
1. **Scoring Phase 5 — Analysis Dashboard:** Interactive charts and year-over-year / zone-wise / sport-wise performance analytics powered by the verified ledger, with Gemini-generated narrative insights.
2. **Scoring Phase 6 — Host College Scorer Role & Signed Chart Upload:** Delegated scorer accounts restricted to assigned events, plus uploading the Principal-signed physical Point System Chart alongside digital verification.
3. **AI-Assisted Natural-Language Score Entry:** Typing or speaking match results in `/admin/assistant` (e.g., *"SDM beat JSS in volleyball men 25-20, 23-25, 25-18"*) validated by the deterministic rules engine and surfaced as an HMAC-signed confirmation card.
4. **Cloudflare Turnstile UI Integration:** Embedding the Turnstile CAPTCHA widget into `/login` and `/activate` with server-side verification.
5. **Automated Email Receipts & Server-Side PDF Generation:** Using `email_outbox`, `reminder_log`, and Nodemailer (with headless PDF rendering) to email confirmation receipts, deadline reminders, and PDF proformas automatically.
6. **Admin Enhancements:** Edit college modal, CRUD UI for `/admin/sports`, UI for granting `college_window_extensions`, `/help` FAQ route, and global settings (`/admin/settings` maintenance mode & dynamic academic year).
