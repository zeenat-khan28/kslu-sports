# 📋 KSLU Intercollegiate Sports Portal — Project Details

> **Full-stack web application** for managing Karnataka State Law University's annual Intercollegiate Sports Tournament — including college registration, eligibility proforma submission, venue management, and admin oversight.

---

## 📌 Table of Contents

1. [Project Overview](#-project-overview)
2. [Tech Stack](#-tech-stack)
3. [APIs & External Services](#-apis--external-services)
4. [Database Schema](#-database-schema)
5. [Application Architecture](#-application-architecture)
6. [Pages & Features Built So Far](#-pages--features-built-so-far)
   - [Public Pages](#public-pages)
   - [College Portal](#college-portal)
   - [Admin Portal](#admin-portal)
7. [Authentication System](#-authentication-system)
8. [API Routes](#-api-routes)
9. [Utility Scripts](#-utility-scripts)
10. [Environment Variables](#-environment-variables)
11. [Project File Structure](#-project-file-structure)
12. [What Is Done](#-what-is-done)
13. [What Is Yet to Be Done](#-what-is-yet-to-be-done)

---

## 🏫 Project Overview

The **KSLU Intercollegiate Sports Portal** is a digital management system built for the **Karnataka State Law University (KSLU), Hubballi** to run its annual intercollegiate sports tournament for 136 affiliated law colleges across Karnataka.

### The Problem It Solves

Previously, the university relied on physical forms (Eligibility Proformas) sent via post or collected manually from colleges. This was slow, error-prone, and hard to track. This portal digitizes the entire process — from account activation to final PDF form generation.

### The Two-Phase Participation Workflow

```
Phase 1: Initial Confirmation
  → Each college logs in and says YES or NO for each sport event
  → This is a quick survey-style form
  → Once submitted, the form is locked

Phase 2: Detailed Eligibility Proforma (per sport)
  → For each sport the college said YES to in Phase 1,
    they fill in the full player list (up to 12 players)
  → 12 fields per player (name, DOB, exam details, course details, etc.)
  → Can save as draft and submit when ready
  → Once submitted → locked and printable
```

Both phases are **time-gated** — the admin controls when each phase opens and closes. The admin can also manually force-open or force-close any phase at any time.

---

## 🛠 Tech Stack

### Core Framework

| Technology | Version | Purpose |
|---|---|---|
| **Next.js** | 16.3.7 | Full-stack React framework (App Router) |
| **React** | 19.2.8 | UI library |
| **TypeScript** | ^5 | Static typing |
| **Node.js** | LTS | Runtime environment |

### Styling

| Technology | Version | Purpose |
|---|---|---|
| **Tailwind CSS** | ^4 | Utility-first CSS framework |
| **@tailwindcss/postcss** | ^4 | PostCSS integration for Tailwind v4 |
| **CSS Variables** | — | KSLU brand color tokens (maroon, green, saffron) |
| **Lucide React** | ^1.49.0 | Icon library |

### Database & Backend

| Technology | Version | Purpose |
|---|---|---|
| **Supabase** | — | Backend-as-a-Service (PostgreSQL + Auth + RLS) |
| **@supabase/supabase-js** | ^2.117.2 | JavaScript SDK for Supabase |
| **@supabase/ssr** | ^0.12.7 | Server-side rendering helpers for Supabase auth |
| **PostgreSQL** | Managed by Supabase | Relational database |

### Forms & Validation

| Technology | Version | Purpose |
|---|---|---|
| **React Hook Form** | ^7.89.0 | Performant form management |
| **@hookform/resolvers** | ^5.9.1 | Zod integration for RHF |
| **Zod** | ^4.6.5 | Schema-based validation |

### Email

| Technology | Version | Purpose |
|---|---|---|
| **Nodemailer** | ^10.0.13 | Node.js email sending library |
| **Gmail SMTP** | — | Email delivery via Google App Password (port 465, SSL) |

### Utilities

| Technology | Version | Purpose |
|---|---|---|
| **clsx** | ^2.1.1 | Conditional class name utility |
| **tailwind-merge** | ^3.7.0 | Merge Tailwind class names safely |
| **dotenv** | ^18.0.4 | Load environment variables in scripts |
| **tsx** | ^4.23.15 | TypeScript script runner (for utility scripts) |

### Dev Tools

| Technology | Version | Purpose |
|---|---|---|
| **ESLint** | ^9 | Code linting |
| **eslint-config-next** | 16.3.7 | Next.js-specific ESLint rules |

---

## 🔌 APIs & External Services

### 1. Supabase (Primary Backend)

- **Service:** [Supabase](https://supabase.com/) — Free tier (50K MAU)
- **Region:** South Asia (Mumbai)

**What it provides:**
- **PostgreSQL database** — all application data
- **Row Level Security (RLS)** — database-enforced access control per row
- **Supabase Auth** — JWT-based authentication; password reset flows; session management
- **Admin API** — service-role key for bypassing RLS in trusted server contexts

**Environment Variables Used:**
```env
NEXT_PUBLIC_SUPABASE_URL          → Project URL (public)
NEXT_PUBLIC_SUPABASE_ANON_KEY     → Anonymous key (public, RLS enforced)
SUPABASE_SERVICE_ROLE_KEY         → Service role key (private, bypasses RLS)
```

**Client Types Used:**
| Client | File | Used For |
|---|---|---|
| Browser client | `src/lib/supabase/client.ts` | Client components (React state mutations) |
| Server client | `src/lib/supabase/server.ts` | Server components (reading auth session) |
| Admin client | `src/lib/supabase/admin.ts` | Trusted server ops (bypasses RLS) |
| Middleware client | `src/lib/supabase/middleware.ts` | Session refresh in Next.js middleware |

---

### 2. Gmail SMTP (Email Delivery)

- **Service:** Google Gmail via App Password
- **Library:** Nodemailer
- **Account:** `kslu.physicaldirector@gmail.com`
- **Port:** 465 (SSL)

**Used For:**
- Sending activation/password-reset emails to colleges (via Supabase's built-in `resetPasswordForEmail()` — this is handled by Supabase internally using its own SMTP or the custom SMTP when configured)
- Future: sending confirmation receipts, PDF proforma emails to colleges

**Environment Variables Used:**
```env
SMTP_HOST      → smtp.gmail.com
SMTP_PORT      → 465
SMTP_USER      → kslu.physicaldirector@gmail.com
SMTP_PASS      → 16-character Google App Password
MAIL_FROM      → "KSLU Sports Section <kslu.physicaldirector@gmail.com>"
```

---

### 3. Cloudflare Turnstile (Bot Protection / CAPTCHA)

- **Service:** [Cloudflare Turnstile](https://developers.cloudflare.com/turnstile/) — Free tier
- **Purpose:** Bot protection on login and activation forms — prevents automated account abuse

> ⚠️ **Status:** Keys are configured in `.env.local` but Turnstile widget is **not yet integrated** into the UI forms. This is a pending task.

**Environment Variables Used:**
```env
NEXT_PUBLIC_TURNSTILE_SITE_KEY    → Public site key (embedded in HTML)
TURNSTILE_SECRET_KEY              → Private key (server-side verification)
```

---

### 4. Supabase Auth (Password Reset / Activation Flow)

The activation flow uses Supabase's built-in `auth.resetPasswordForEmail()` which triggers a secure email link. The redirect goes to `/auth/callback?next=/set-password`.

**Flow:**
```
College enters email → POST /api/auth/activate
  → If email not in DB: silently return success (security: no enumeration)
  → If email in DB but no auth user: create auth user with random password
  → Update college_emails.auth_user_id
  → Call supabase.auth.resetPasswordForEmail()
  → Supabase sends magic link to their email
  → College clicks link → /auth/callback → /set-password
  → College sets their real password → redirected to /college/dashboard
```

---

## 🗄 Database Schema

The following tables exist in Supabase PostgreSQL:

### `colleges`
Stores all affiliated law colleges.
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | Auto-generated |
| `code` | TEXT | College code (e.g., "101") |
| `name` | TEXT | Full college name |
| `status` | TEXT | `'active'`, `'inactive'` |
| `is_active` | BOOLEAN | Whether college can participate |
| `created_at` | TIMESTAMPTZ | — |

### `college_emails`
Maps auth users to colleges. A college can have multiple emails.
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | — |
| `college_id` | UUID (FK → colleges) | — |
| `email` | TEXT | Registered email |
| `is_primary` | BOOLEAN | Whether this is the main login email |
| `is_active` | BOOLEAN | — |
| `auth_user_id` | UUID (FK → auth.users) | Supabase auth user ID, set after activation |

### `sports`
Master list of sports offered.
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | — |
| `name` | TEXT | Sport name (e.g., "Cricket", "Kabaddi") |
| `is_team_sport` | BOOLEAN | Team vs. individual |
| `is_active` | BOOLEAN | Whether shown to colleges |
| `display_order` | INTEGER | Sort order |

### `sport_events`
Each sport × gender combination is a "sport event".
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | — |
| `sport_id` | UUID (FK → sports) | Parent sport |
| `gender` | TEXT | `'Men'` or `'Women'` |
| `display_name` | TEXT | Optional override display name |
| `is_active` | BOOLEAN | — |
| `display_order` | INTEGER | — |

### `event_venues`
Venue/schedule info assigned per sport event.
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | — |
| `sport_event_id` | UUID (FK → sport_events) | — |
| `venue_text` | TEXT | Venue name/address |
| `location` | TEXT | City/area |
| `start_date` | DATE | Tournament start |
| `end_date` | DATE | Tournament end |
| `contact_name` | TEXT | Organizer contact |
| `contact_phone` | TEXT | — |
| `status` | TEXT | `'tba'`, `'confirmed'`, `'postponed'`, `'cancelled'` |
| `remarks` | TEXT | Additional notes |

### `portal_windows`
Controls when each phase is open for submissions.
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | — |
| `phase` | TEXT | `'initial'` or `'detailed'` (UNIQUE) |
| `opens_at` | TIMESTAMPTZ | Scheduled open time |
| `closes_at` | TIMESTAMPTZ | Scheduled close time |
| `manual_override` | TEXT | `'auto'`, `'force_open'`, `'force_close'` |

### `college_window_extensions`
Grants individual colleges extended deadlines.
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | — |
| `college_id` | UUID (FK → colleges) | — |
| `phase` | TEXT | `'initial'` or `'detailed'` |
| `extended_until` | TIMESTAMPTZ | New deadline for this college |

### `initial_responses`
Per-college, per-event YES/NO answers for Phase 1.
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | — |
| `college_id` | UUID (FK → colleges) | — |
| `sport_event_id` | UUID (FK → sport_events) | — |
| `participating` | BOOLEAN | YES (true) or NO (false) |
| **UNIQUE** | — | `(college_id, sport_event_id)` |

### `initial_submissions`
Tracks when a college locked in their Phase 1 form.
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | — |
| `college_id` | UUID (FK → colleges) | — |
| `submitted_at` | TIMESTAMPTZ | Submission timestamp |
| `version` | INTEGER | Version number |
| `snapshot` | JSONB | Snapshot of responses at time of submission |

### `detailed_forms`
One record per college per sport event for Phase 2.
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | — |
| `college_id` | UUID (FK → colleges) | — |
| `sport_event_id` | UUID (FK → sport_events) | — |
| `status` | TEXT | `'draft'` or `'submitted'` |
| `reference_no` | TEXT | Auto-generated reference |
| `submitted_at` | TIMESTAMPTZ | When finalized |

### `detailed_players`
Individual player rows within a detailed form.
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | — |
| `detailed_form_id` | UUID (FK → detailed_forms) | — |
| `serial_no` | INTEGER | Row number (1–12) |
| `full_name` | TEXT | As per SSLC |
| `father_name` | TEXT | — |
| `date_of_birth` | DATE | — |
| `qualifying_exam_name` | TEXT | Exam name for first admission |
| `qualifying_exam_date_year` | TEXT | Month & year of exam |
| `hall_ticket_or_fees_receipt_no` | TEXT | — |
| `present_class` | TEXT | e.g., "1st Year" |
| `present_course` | TEXT | e.g., "LLB 3 Year" |
| `course_duration` | TEXT | e.g., "3 Years" |
| `first_admission_law_university` | DATE | Date of first admission to law university |
| `first_admission_present_course` | DATE | Date of admission to present course |
| `remarks` | TEXT | Optional |

### `notifications`
Admin-broadcast announcements displayed on college dashboards.
| Column | Type | Description |
|---|---|---|
| `id` | UUID (PK) | — |
| `title` | TEXT | Announcement title |
| `body` | TEXT | Announcement body |
| `type` | TEXT | `'manual'`, `'system'` |
| `audience` | TEXT | `'public'`, `'all_colleges'`, `'specific'` |
| `created_at` | TIMESTAMPTZ | — |

---

## 🏗 Application Architecture

```
Next.js App Router (src/app/)
│
├── Public Routes (no auth)
│   ├── /                    → Landing page with hero carousel & quick links
│   ├── /venues              → Public venue/schedule board
│   ├── /login               → College login
│   ├── /activate            → Account activation (first-time setup)
│   ├── /forgot-password     → Password reset request
│   └── /set-password        → Set/change password (after email link)
│
├── College Portal (/college, auth required)
│   ├── /college/dashboard   → Phase status overview + announcements
│   ├── /college/initial-form → Phase 1: Yes/No sport selection
│   ├── /college/detailed-form → Phase 2: Event list (which to fill)
│   └── /college/detailed-form/[eventId] → Phase 2: Player form
│       └── /print           → Print-ready eligibility proforma (A3/A4)
│
├── Admin Portal (/admin, auth required)
│   ├── /admin/login         → Admin login
│   ├── /admin/dashboard     → Stats overview + window status
│   ├── /admin/colleges      → Add/delete colleges
│   ├── /admin/sports        → View sports configuration
│   ├── /admin/venues        → Set venue/date per sport event
│   ├── /admin/windows       → Control Phase 1 & Phase 2 open/close times
│   ├── /admin/participation → Real-time tracker of which colleges submitted
│   ├── /admin/announcements → Broadcast messages to all colleges
│   └── /admin/settings      → Global settings (placeholder)
│
├── Auth Routes
│   ├── /auth/callback       → Supabase OAuth/magic link callback handler
│   └── /auth/signout        → Clears session and redirects to /login
│
└── API Routes
    └── /api/auth/activate   → POST: College account activation endpoint
```

### Middleware

`src/middleware.ts` runs on every request (except static assets) and calls `updateSession()` from `@supabase/ssr`. This:
- Refreshes the Supabase session cookie on every request
- Ensures the session is never stale on server components
- Handles protected route access for both college and admin portals

---

## 📄 Pages & Features Built So Far

### Public Pages

#### `/` — Landing Page
- Dynamic **hero image carousel** (auto-reads `/public/gallery/` folder for images)
- Floating card overlay with CTA to college login
- **Quick links grid**: Venues, College Login, Admin Login, Help
- **"How to Participate in 3 Steps"** section explaining the workflow
- Brand colors: KSLU Maroon (`#6B1E1E`), Green (`#1A5C34`), Saffron

#### `/venues` — Public Venue & Schedule Board
- Fully searchable list of all sports and their venues/dates
- **Search bar** (by sport name, venue name, city)
- **Gender filter** dropdown (All / Men / Women)
- **Expand/Collapse All** controls
- Per-event status badges: Confirmed, Postponed, Cancelled, TBA
- Contact name, phone number per event
- **Print-friendly** layout (browser print dialog)

---

### College Portal

All college pages are under `/college` and require the user to be logged in as a registered college.

#### `/login` — College Login
- Email + password form using Supabase `signInWithPassword()`
- Error display for invalid credentials
- Link to account activation

#### `/activate` — First-Time Account Activation
- College enters their registered email
- Calls `POST /api/auth/activate` which:
  - Checks email exists in `college_emails`
  - Creates auth user if not already created
  - Sends password-reset/activation link via Supabase
- Shows generic success message regardless (security: no email enumeration)

#### `/set-password` — Set New Password
- Reached after clicking the activation email link
- Uses Supabase's `updateUser({ password })` to set the new password

#### `/forgot-password` — Forgot Password
- Self-service password reset flow for existing accounts

#### `/college/dashboard` — College Dashboard
- Welcome header with college name
- **Announcements section** (pulled from `notifications` table, public + all_colleges)
- **Phase 1 card**: Shows status (Pending / Submitted with timestamp), CTA button
- **Phase 2 card**: Shows progress (X/Y submitted), blocked until Phase 1 is done

#### `/college/initial-form` — Phase 1: Initial Confirmation Form
- Table showing all active sports × gender combinations
- Radio buttons (Yes / No) per row
- **Save Draft** button — saves without locking
- **Final Submit** button — only enabled when all rows are answered; locks the form
- Form is **read-only** after final submit (or if window is closed)
- Real-time unanswered count warning

#### `/college/detailed-form` — Phase 2: Event Selection
- Lists only the events where the college said YES in Phase 1
- Shows form status (Draft / Submitted) per event
- Link to fill each event's proforma

#### `/college/detailed-form/[eventId]` — Phase 2: Player Eligibility Form
- Spreadsheet-style table (up to 12 player rows)
- **12 fields per player:**
  1. Full Name (as per SSLC)
  2. Father's Name
  3. Date of Birth
  4. Qualifying Exam Name
  5. Qualifying Exam Date & Year
  6. Hall Ticket / Fees Receipt No.
  7. Present Class
  8. Present Course Name
  9. Course Duration
  10. First Admission Date to Law University
  11. First Admission Date to Present Course
  12. Remarks
- **Add Row** / **Delete Row** buttons (1–12 rows maximum)
- **Save Draft** — saves current state without locking
- **Final Submit** — validates required fields, locks form
- Form is **read-only** after final submit (or if window is closed)
- **Print Button** → navigates to `/college/detailed-form/[eventId]/print`
- Per-college window extension support (can keep form open past general deadline)

#### `/college/detailed-form/[eventId]/print` — Print View
- **Official KSLU Eligibility Proforma** formatted for A3/A4 printing
- Displays KSLU header with logos, university details, sports section contact
- Pre-fills: sport name, college name, player rows
- Exactly 12 rows always shown (empty rows for unused slots)
- Dates formatted as DD/MM/YYYY
- Certification text at the bottom
- Signature lines for Date, College Seal, Physical Education Director, Director
- `window.print()` auto-triggered via `PrintTrigger` client component

---

### Admin Portal

All admin pages are under `/admin/(protected)` and require the admin to be logged in. Protected by layout-level auth check.

#### `/admin/login` — Admin Login
- Separate login for KSLU staff
- Supabase auth (same system, different role identification)

#### `/admin/dashboard` — Admin Dashboard
- **Summary tiles:**
  - Total Colleges count
  - Initial Confirmations Received count
  - Detailed Forms Submitted count
- **Portal Windows Status** cards:
  - Shows open/close time for Phase 1 and Phase 2
  - Shows manual override status
  - Quick links to manage windows

#### `/admin/colleges` — Colleges Directory
- Full list of all colleges with code, name, email, active status
- **Add New College** form (code + name + email)
- **Delete College** button per row
- Scrollable table (600px max height)
- Sticky table header
- 136 colleges pre-loaded via import script

#### `/admin/sports` — Sports Setup Viewer
- Read-only view of configured sports
- Table shows sport name, type (Team/Individual), and configured gender events

#### `/admin/venues` — Venue & Schedule Manager
- For each sport event, admin can set:
  - Venue name/address
  - City/location
  - Start date & end date
  - Contact name & phone
  - Status (TBA / Confirmed / Postponed / Cancelled)
  - Remarks/notes
- Changes saved via Supabase upsert
- Grouped by sport, expandable per sport

#### `/admin/windows` — Portal Window Controller
- **Two phase cards** (Initial & Detailed)
- Per phase: Opens At (datetime picker), Closes At (datetime picker), Manual Override (dropdown)
- Manual Override options: Auto (follow schedule) | Force Open Now | Force Close Now
- **Save Window Settings** button with live save state feedback

#### `/admin/participation` — Participation Tracker
- Real-time table showing every active college
- **Initial Confirmation** column: Submitted ✓ or Pending ⏱
- **Detailed Proforma** column: X/Y Finalized (progress)
- Phase 2 column only shown if Phase 1 is submitted

#### `/admin/announcements` — Announcements
- **Create Announcement** form (title + message body)
- Publish immediately
- List of all announcements with timestamp
- Delete individual announcements
- Announcements appear on all college dashboards instantly

#### `/admin/settings` — System Settings *(placeholder)*
- Displays "Coming Soon" placeholder
- Will contain maintenance mode toggle and other global settings

---

## 🔐 Authentication System

### Two User Roles

| Role | How Identified | Portal Access |
|---|---|---|
| **College User** | Has a row in `college_emails` with matching `auth_user_id` | `/college/*` |
| **Admin User** | Identified by email matching `ADMIN_SEED_EMAIL` or admin table | `/admin/(protected)/*` |

### Session Management

- Supabase Auth handles all JWT token management
- `src/middleware.ts` refreshes sessions on every request via `updateSession()`
- Server Components use `createClient()` from `src/lib/supabase/server.ts`
- Client Components use `createClient()` from `src/lib/supabase/client.ts`
- Admin server operations use `createAdminClient()` from `src/lib/supabase/admin.ts` (service role, bypasses RLS)

### Auth Routes

| Route | Method | Purpose |
|---|---|---|
| `/auth/callback` | GET | Handles Supabase OAuth/magic-link token exchange; sets session cookie |
| `/auth/signout` | GET/POST | Clears Supabase session; redirects to `/login` |

---

## 🔗 API Routes

### `POST /api/auth/activate`

**Purpose:** Account activation for first-time college logins.

**Request body:** `{ email: string }`

**Logic:**
1. Normalize email (lowercase, trim)
2. Check `college_emails` table — if email not found, return `{ success: true }` silently (prevents email enumeration)
3. If `auth_user_id` is null: create Supabase auth user with random temp password, update `college_emails.auth_user_id`
4. Call `supabase.auth.resetPasswordForEmail()` → Supabase sends magic link
5. Always return `{ success: true }` regardless of internal result

**Always returns `200 OK`** for security reasons.

---

## 📜 Utility Scripts

Located in `/scripts/`, run with `npx tsx scripts/<filename>.ts`.

| Script | Purpose |
|---|---|
| `create-super-admin.ts` | Creates the admin user in Supabase Auth and marks them as admin |
| `import-colleges.ts` | Bulk imports all 136 law colleges from `law_colleges_136.md` into the `colleges` table |
| `create-dummy-college.ts` | Creates a test college for development/testing |
| `add-test-email.ts` | Adds a test email to `college_emails` for a college |
| `test-activation.ts` | Tests the activation email flow end-to-end |
| `sync-admin.ts` | Syncs admin user data between Supabase Auth and the application |
| `force-reset-admin.ts` | Force-resets the admin account if locked out |

---

## ⚙ Environment Variables

Stored in `.env.local` at the project root. **Never commit this file to Git.**

```env
# Supabase
NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
NEXT_PUBLIC_SUPABASE_ANON_KEY="eyJ..."        # Public, used in browser
SUPABASE_SERVICE_ROLE_KEY="eyJ..."            # Private, server-only

# Gmail SMTP (for email sending)
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="465"
SMTP_USER="kslu.physicaldirector@gmail.com"
SMTP_PASS="xxxx xxxx xxxx xxxx"              # 16-char Google App Password
MAIL_FROM="KSLU Sports Section <kslu.physicaldirector@gmail.com>"

# Cloudflare Turnstile (bot protection)
NEXT_PUBLIC_TURNSTILE_SITE_KEY="0x4AAAA..."  # Public, embedded in HTML
TURNSTILE_SECRET_KEY="0x4AAAA..."            # Private, server-only

# Portal Settings
ADMIN_SEED_EMAIL="kslu.physicaldirector@gmail.com"
NEXT_PUBLIC_SITE_URL="http://localhost:3000"  # Change to real URL in production
CRON_SECRET="your_random_secret_here"         # For protecting cron job endpoints
TZ="Asia/Kolkata"
```

---

## 📁 Project File Structure

```
kslu-intercollegiate-website/
│
├── public/                          # Static assets
│   ├── gallery/                     # Hero carousel images (drop images here)
│   ├── kslu-logo.png                # KSLU logo for print proforma
│   └── sports-logo.png              # Sports section logo for print
│
├── scripts/                         # One-time utility scripts
│   ├── create-super-admin.ts
│   ├── import-colleges.ts
│   ├── create-dummy-college.ts
│   ├── add-test-email.ts
│   ├── test-activation.ts
│   ├── sync-admin.ts
│   └── force-reset-admin.ts
│
├── src/
│   ├── app/                         # Next.js App Router pages
│   │   ├── layout.tsx               # Root layout (fonts, global styles, nav)
│   │   ├── page.tsx                 # Landing page
│   │   ├── globals.css              # Global CSS + CSS variable tokens
│   │   │
│   │   ├── activate/page.tsx        # Account activation page
│   │   ├── login/page.tsx           # College login
│   │   ├── forgot-password/page.tsx # Forgot password
│   │   ├── set-password/page.tsx    # Set new password
│   │   ├── venues/
│   │   │   ├── page.tsx             # Public venues server component
│   │   │   └── PublicVenuesList.tsx # Interactive venues list (client)
│   │   │
│   │   ├── auth/
│   │   │   ├── callback/route.ts    # Supabase auth callback handler
│   │   │   └── signout/route.ts     # Sign-out handler
│   │   │
│   │   ├── api/
│   │   │   └── auth/
│   │   │       └── activate/route.ts # POST: Account activation API
│   │   │
│   │   ├── college/
│   │   │   ├── layout.tsx           # College portal layout (sidebar nav)
│   │   │   ├── dashboard/page.tsx   # College dashboard
│   │   │   ├── initial-form/
│   │   │   │   ├── page.tsx         # Phase 1 server component
│   │   │   │   └── InitialFormClient.tsx # Phase 1 interactive form
│   │   │   └── detailed-form/
│   │   │       ├── page.tsx         # Phase 2 event list
│   │   │       ├── DetailedFormClient.tsx
│   │   │       └── [eventId]/
│   │   │           ├── page.tsx     # Phase 2 player form server component
│   │   │           ├── PlayerFormClient.tsx # Spreadsheet-style player form
│   │   │           └── print/
│   │   │               ├── page.tsx # Print proforma server component
│   │   │               └── PrintTrigger.tsx # Auto-triggers window.print()
│   │   │
│   │   └── admin/
│   │       ├── login/page.tsx       # Admin login
│   │       └── (protected)/
│   │           ├── layout.tsx       # Admin layout (sidebar nav, auth guard)
│   │           ├── dashboard/page.tsx
│   │           ├── colleges/page.tsx
│   │           ├── sports/page.tsx
│   │           ├── venues/
│   │           │   ├── page.tsx
│   │           │   └── VenueManager.tsx # Interactive venue editor
│   │           ├── windows/
│   │           │   ├── page.tsx
│   │           │   └── WindowManager.tsx # Phase window controller
│   │           ├── participation/page.tsx
│   │           ├── announcements/page.tsx
│   │           └── settings/page.tsx
│   │
│   ├── components/
│   │   └── HeroCarousel.tsx         # Auto-sliding image carousel
│   │
│   ├── lib/
│   │   └── supabase/
│   │       ├── client.ts            # Browser Supabase client
│   │       ├── server.ts            # Server-side Supabase client (with cookies)
│   │       ├── admin.ts             # Service-role Supabase client (bypasses RLS)
│   │       └── middleware.ts        # Session refresh for Next.js middleware
│   │
│   └── middleware.ts                # Next.js middleware (session management)
│
├── .env.local                       # Environment variables (never commit)
├── law_colleges_136.md              # List of all 136 KSLU-affiliated law colleges
├── next.config.ts                   # Next.js configuration
├── tsconfig.json                    # TypeScript configuration
├── package.json                     # Dependencies
├── SETUP_ENVIRONMENT.md             # Step-by-step setup guide for non-technical staff
├── PROJECT_DETAILS.md               # This file
└── README.md                        # Basic readme
```

---

## ✅ What Is Done

### Infrastructure & Authentication
- [x] Next.js 16 App Router project scaffolded with TypeScript
- [x] Tailwind CSS v4 configured with KSLU brand color tokens
- [x] Supabase project created and connected (all 3 client types)
- [x] Session management via Next.js middleware (`updateSession`)
- [x] Account activation flow (email → magic link → set password → login)
- [x] College login/logout with Supabase Auth
- [x] Admin login with separate admin detection
- [x] Auth callback route handler
- [x] Forgot password flow
- [x] 136 law colleges imported into database

### Public Features
- [x] Landing page with dynamic hero image carousel
- [x] 3-step "How to Participate" guide on landing page
- [x] Quick links grid (Venues, Login, Admin, Help)
- [x] Public venues board with search, gender filter, expand/collapse, print support
- [x] Status badges (TBA, Confirmed, Postponed, Cancelled)

### College Portal
- [x] College dashboard with phase status overview
- [x] Admin announcements displayed on dashboard
- [x] Phase 1: Initial confirmation form (Yes/No per sport event)
- [x] Phase 1: Save Draft and Final Submit functionality
- [x] Phase 1: Window-based locking (auto-closes when window expires)
- [x] Phase 1: Unanswered event counter
- [x] Phase 2: Event list (filtered to only YES events from Phase 1)
- [x] Phase 2: Per-event player form (up to 12 rows)
- [x] Phase 2: 12-field player data entry per row
- [x] Phase 2: Save Draft and Final Submit with field validation
- [x] Phase 2: Per-college window extension support
- [x] Phase 2: Form locking after final submit
- [x] Print-ready Eligibility Proforma (official KSLU format, A4/A3)
- [x] Auto-trigger browser print dialog on print page load
- [x] 12 rows always shown in print (empty rows for unused slots)
- [x] Date formatting (DD/MM/YYYY) in print view

### Admin Portal
- [x] Admin dashboard with summary stats tiles
- [x] Portal window status display
- [x] Colleges directory with add/delete
- [x] Sports configuration viewer
- [x] Venue & date manager (per sport event, with upsert)
- [x] Portal window controller (open/close times + manual override)
- [x] Participation tracker (real-time college submission status)
- [x] Announcements broadcaster (create + delete)
- [x] Settings page placeholder

### Developer Tools
- [x] 7 utility scripts (admin setup, college import, testing)
- [x] SETUP_ENVIRONMENT.md guide for non-technical staff
- [x] `.env.local` structure with all required keys

---

## 🔮 What Is Yet to Be Done

### High Priority (Core Features)

#### 1. Cloudflare Turnstile Integration
- Integrate the CAPTCHA widget into the login form (`/login`)
- Integrate into the activation form (`/activate`)
- Add server-side token verification in the activate API route
- Prevents bot-based email enumeration / brute force

#### 2. Email Confirmation Receipts
- After a college finalizes Phase 1: send them an email confirmation with a summary
- After a college finalizes Phase 2 (each event): send confirmation email with the PDF
- Uses Nodemailer + Gmail SMTP (already configured)
- May require generating PDF server-side (see #4)

#### 3. Admin: Edit College
- Currently only Add and Delete exist
- Need: Edit college name, code, and primary email
- Possibly: Activate/deactivate individual colleges

#### 4. PDF Generation (Server-Side)
- Currently, the print view opens the browser's print dialog
- **Future:** Generate a true PDF server-side using a library like:
  - `Puppeteer` (headless Chrome — renders HTML to PDF)
  - `jsPDF` or `react-pdf` (programmatic PDF)
- This would allow emailing PDFs directly to colleges and storing them

#### 5. Admin: Detailed Form Viewer
- Admin should be able to view any college's submitted Phase 2 player data
- Filter by sport, college, submission status
- Export to Excel/CSV

#### 6. Admin: Grant Individual Extensions
- UI to grant specific colleges an extended deadline for Phase 1 or Phase 2
- Backend table `college_window_extensions` already exists
- Needs admin UI to add/remove extensions

### Medium Priority

#### 7. Settings Page
- Maintenance mode toggle (shows "Portal Under Maintenance" to colleges)
- Academic year label configuration (currently hardcoded "2025-26")
- Global sport event enable/disable without deleting data

#### 8. Help / FAQ Page
- Static page with instructions for colleges
- Currently linked from landing page but route doesn't exist (`/help`)
- Should cover: activation, Phase 1, Phase 2, print instructions

#### 9. Admin: Sports & Events Management
- Currently sports and events are seeded manually or via scripts
- Need UI to: Add sports, add gender events per sport, deactivate sports
- Right now `/admin/sports` is read-only

#### 10. Admin: Venue Bulk Operations
- Ability to mark all events as confirmed/TBA at once
- Import venue data from spreadsheet

#### 11. Responsive Mobile UI Improvements
- The player form table is designed for desktop (wide columns, horizontal scroll)
- Mobile-optimized version of the player entry form would improve usability

#### 12. Cron Jobs / Scheduled Tasks
- Auto-email reminders to colleges who haven't submitted
  - "Phase 1 closes in 2 days" reminder
  - "Phase 2 deadline approaching" reminder
- Needs: a cron endpoint (`/api/cron/remind`) protected by `CRON_SECRET`
- Can be triggered by Supabase Edge Functions or an external cron service

#### 13. Notifications System (Real-Time)
- Currently announcements are fetched on each page load
- Could upgrade to Supabase Realtime for instant push notifications without page refresh

### Lower Priority / Polish

#### 14. Audit Log
- Track all admin actions: who changed a window, who deleted a college, etc.
- Stored in a `audit_logs` table

#### 15. College Portal: Dashboard Stats
- Show college's own stats: how many sports confirmed, how many proformas submitted
- Currently only phase status shown

#### 16. Admin: Export Participation Data
- Export all Phase 1 responses as Excel
- Export all Phase 2 player lists as Excel
- Needed for tournament organizing committee

#### 17. Admin: College Account Reset
- Trigger a password reset email for a specific college from the admin panel
- Currently colleges must self-service via `/activate`

#### 18. Dark Mode
- CSS variables are already set up — adding dark mode is a configuration task
- Would improve usability on low-light environments

#### 19. Production Deployment
- Deploy to Vercel (recommended, Next.js native)
- Update `NEXT_PUBLIC_SITE_URL` to production URL
- Add production domain to Cloudflare Turnstile
- Configure custom SMTP with Supabase if needed
- SSL certificate (handled by Vercel/domain provider)

#### 20. Multi-year Support
- Currently hardcoded to "2025-26"
- Future: Academic year selection, archived data from previous years

---

## 🚀 Getting Started (Local Development)

```bash
# 1. Install dependencies
npm install

# 2. Set up environment variables
# Copy .env.local template and fill in your keys
# (See SETUP_ENVIRONMENT.md for step-by-step guide)

# 3. Run the development server
npm run dev

# 4. Set up the admin account (first time only)
npx tsx scripts/create-super-admin.ts

# 5. Import colleges (first time only)
npx tsx scripts/import-colleges.ts
```

Open [http://localhost:3000](http://localhost:3000) to view the portal.

---

## 📞 Contact & Support

**Organization:** Karnataka State Law University, Hubballi  
**Sports Section Email:** kslu.physicaldirector@gmail.com  
**Phone:** 0836-2220024  
**Address:** Navanagar, Hubballi – 580025  

---

*Last updated: November 2026*
