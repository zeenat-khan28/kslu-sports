# PRD: KSLU Sports AI Assistant ("Sports Desk Agent")

**Status:** Approved and implemented (see `src/lib/agent/`, `/admin/assistant`)
**Owner:** KSLU Sports Portal team
**AI provider:** Google Gemini API (free tier)

---

## 1. The problem in one paragraph

Sports Section staff manage about 40 events and about 136 colleges through several admin screens: Venues, Windows, Participation, Colleges and Announcements. Simple jobs take many clicks. "Schedule Kabaddi Women at JSS Dharwad, 12 to 14 December" means finding the right row and typing four fields. "Which colleges haven't confirmed yet?" means scanning a table of 136 rows by eye. Staff are not technical, and they often know exactly what they want but not where it lives in the portal.

## 2. The idea

An **AI assistant page inside the admin portal**. The admin types (or speaks) a normal sentence. The agent understands it, looks up live data, and then does one of two things:

- **Answers a question** from the database, immediately.
- **Prepares a change**, such as a schedule, a deadline or an announcement, and shows it as a card with **Confirm** and **Cancel** buttons. **Nothing changes until a human clicks Confirm.**

The AI does not touch the database directly. It can only call a small, fixed set of functions ("tools") that we write and control.

## 3. Who uses it

| User | Access |
|---|---|
| Admin / Sports Section staff | Full use of the assistant |
| College users | **No access** (blocked, same as other admin pages) |
| Public | No access |

## 4. What the agent will do (task catalogue)

### A. Answer questions (read-only, instant)

| # | Task | Example the admin might type |
|---|---|---|
| A1 | Show schedule and venue of one event or all events | "When and where is Chess Men?" / "Show the full schedule" |
| A2 | List events that are not scheduled yet | "Which events are still TBA?" |
| A3 | Participation count per event | "How many colleges are playing Kabaddi Women?" |
| A4 | List colleges participating in an event | "Which colleges confirmed Volleyball Men?" |
| A5 | Colleges that have **not** submitted the initial confirmation | "Who hasn't submitted the initial form?" |
| A6 | Colleges that said Yes but have **not** submitted the detailed proforma | "Pending detailed forms for Cricket?" |
| A7 | Portal window status | "Is the detailed window open? When does it close?" |
| A8 | Find a college and its status | "Show me SDM Law College's status" |
| A9 | Overall dashboard summary | "Give me today's summary" |
| A10 | Recent announcements | "What did we announce last?" |

### B. Make changes (always need a human Confirm)

| # | Task | Example | What changes in the database |
|---|---|---|---|
| B1 | Schedule or update an event | "Kabaddi women at JSS Law College Dharwad, 12 to 14 Dec, contact Ravi 98450xxxxx" | `event_venues` row for that event |
| B2 | Change event status | "Postpone Football Men" / "Mark Chess Women confirmed" | `event_venues.status` |
| B3 | Open, close or move a portal window | "Extend the detailed window to Friday 6 pm" / "Force close initial phase" | `portal_windows` |
| B4 | Give one college extra time | "Give KLE Law College Hubballi 2 more days for detailed forms" | `college_window_extensions` (new row) |
| B5 | Post an announcement | "Announce that Chess is moved to 20 Dec" | `notifications` (new row) |

A single sentence may produce **several** cards. For example, "Schedule Chess Men and Chess Women at KLE Hubballi on 5 Jan and announce it" produces three cards, and the admin can confirm each one separately.

### C. Smart behaviour
- **Understands loose wording:** "kabaddi girls", "TT men", "chess (W)", "next Friday", "Hubli" vs "Hubballi".
- **Asks back when something is missing or unclear:** "Which Kabaddi: Men or Women?" / "I found 2 colleges named KLE. Which one?"
- **Uses Indian time (IST)** and today's date for words like "tomorrow" and "next Monday".
- **Remembers the conversation** within the page session: "Now do the same for Women."

### D. Out of scope (will NOT do)
- Delete colleges, events, forms or announcements.
- Read or reveal **player personal data** (names, father's names, dates of birth, hall tickets).
- Edit a college's submitted forms.
- Send emails (the portal has no email sending yet).
- Anything for college users.

## 5. How a request flows

```
Admin types: "Schedule kabaddi women at JSS Dharwad 12-14 Dec"
        |
        v
[Assistant page]  --POST /api/agent/chat-->  [Server: checks the user is an admin]
                                                    |
                                                    v
                                     [Gemini] gets: the sentence + list of events +
                                              the tool definitions + today's date (IST)
                                                    |
                         Gemini decides: call find_college("JSS Dharwad")
                                                    |
                                     [Server runs the tool -> returns the match]
                                                    |
                   Gemini decides: call schedule_event(KABADDI-W, 2026-12-12, 2026-12-14, ...)
                                                    |
                    [Server VALIDATES, does NOT save; builds a "proposed change" card
                     showing old value -> new value, signed so it can't be tampered with]
                                                    |
                                                    v
        Admin sees:  "Schedule Kabaddi - Women"
                     Dates:  TBA -> 12 Dec - 14 Dec 2026
                     Host:   (none) -> JSS Law College, Dharwad
                     [Confirm]  [Cancel]
                                                    |
                          Admin clicks Confirm -> POST /api/agent/confirm
                                                    |
                     [Server re-checks admin + signature + expiry, saves it,
                      writes an audit_log entry: "via AI assistant", before/after]
                                                    |
                                                    v
                                 "Done. Kabaddi - Women is scheduled."
```

## 6. Safety and privacy rules (non-negotiable)

1. **Human in the loop:** every write is a proposal that needs a Confirm click.
2. **No raw SQL from AI:** Gemini can only call our fixed tools, and the server validates every argument (valid event code, valid dates, end on or after start, close after open).
3. **Tamper-proof proposals:** each card is signed with a server secret, expires after 15 minutes, can only be used once, and only works for the same admin who requested it.
4. **No student personal data sent to Gemini:** no tool returns player data. Only event names, college names and counts are sent. (Google's free tier may use prompts to improve its models, so this matters under India's DPDP Act 2023.)
5. **API key stays on the server:** `GEMINI_API_KEY` is used only in server code and never reaches the browser.
6. **Full audit trail:** every confirmed action is written to `audit_log` with the admin, before/after values and the original sentence.
7. **Admins only:** the API checks the `admins` table on every request.
8. **Fails gracefully:** if Gemini is down or rate-limited, the assistant shows a clear message and the rest of the portal is unaffected.

## 7. Agent tools (what Gemini is allowed to call)

| Tool | Type | Purpose |
|---|---|---|
| `get_event_schedule(event_code?)` | Read | Schedule, venue, host, status of one or all events |
| `get_participation(event_code?)` | Read | Counts and participating colleges per event |
| `list_pending_colleges(phase, event_code?)` | Read | Who has not submitted the initial form, or has not submitted the detailed form |
| `get_portal_windows()` | Read | Open and close times, override, open-now status |
| `find_college(query)` | Read | Match a college by name or code |
| `get_dashboard_summary()` | Read | Totals at a glance |
| `list_announcements(limit)` | Read | Recent announcements |
| `schedule_event(...)` | **Proposal** | B1, B2 |
| `update_portal_window(...)` | **Proposal** | B3 |
| `extend_college_deadline(...)` | **Proposal** | B4 |
| `post_announcement(...)` | **Proposal** | B5 |

## 8. User interface

New sidebar item **"AI Assistant"** in the admin portal, opening `/admin/assistant`:

- **A chat area** with the admin's messages on the right and the assistant's on the left.
- **Starter chips** to click, such as "Today's summary", "Unscheduled events" and "Who hasn't submitted?".
- **Action cards** with a title, a table of what changes (old to new), Confirm and Cancel, and a status (Pending / Done / Cancelled / Failed).
- **Mic button (optional):** speak instead of typing, using the browser's free speech recognition in Chrome or Edge.
- Matches the existing KSLU maroon and saffron theme.

## 9. Technical design (files)

| File | What it does |
|---|---|
| `src/lib/agent/gemini.ts` | Calls the Gemini REST API with function calling (no new npm package) |
| `src/lib/agent/tools.ts` | Tool definitions, read-tool queries, proposal builders, validation |
| `src/lib/agent/proposals.ts` | Signs and verifies proposal cards; runs a confirmed change and writes the audit entry |
| `src/lib/agent/auth.ts` | `requireAdmin()`: logged-in user must be in `admins` |
| `src/app/api/agent/chat/route.ts` | Chat endpoint: runs the Gemini loop with at most 6 tool steps per message |
| `src/app/api/agent/confirm/route.ts` | Confirm endpoint: executes a signed proposal |
| `src/app/admin/(protected)/assistant/page.tsx` + `AssistantChat.tsx` | The UI |
| `src/app/admin/(protected)/layout.tsx` | Add the sidebar link |

**No database migration needed.** It uses existing tables only.

**New environment variables** (in `.env.local`):
```
GEMINI_API_KEY=            # your key
GEMINI_MODEL=gemini-3.5-flash-lite,gemini-flash-lite-latest   # tried in order; changeable without code edits
```

## 10. Build plan (phases)

| Phase | Deliverable | Done when |
|---|---|---|
| 1 | Gemini client, admin check, read tools, chat API | "Show the full schedule" returns correct data |
| 2 | Assistant UI page, sidebar link, starter chips | The admin can chat in the browser |
| 3 | Proposal tools, signed cards, Confirm/Cancel, audit log | "Schedule X..." shows a card, and Confirm saves and audits it |
| 4 | Polish: multi-card requests, clarification questions, error messages, optional mic | All acceptance tests in section 11 pass |
| 5 | Verify: type check, build, manual test with your Supabase and Gemini keys | Tested end to end |

## 11. Acceptance tests

1. "Show the full schedule" lists all events with correct dates and venues.
2. "Schedule kabaddi girls at JSS Dharwad 12 to 14 Dec" shows a card for **Kabaddi - Women**, and the DB is unchanged before Confirm.
3. After Confirm, the Venues page shows the new data and `audit_log` has the entry.
4. "Schedule kabaddi on 12 Dec" makes the agent ask "Men or Women?"
5. End date before start date: the server rejects it and the agent explains.
6. A college user calling `/api/agent/chat` gets **403**.
7. Re-using a confirmed card, editing it, or confirming after 15 minutes is rejected.
8. With `GEMINI_API_KEY` removed, the assistant shows a clear setup message and the rest of the portal still works.
9. No tool output contains player personal data.

## 12. Risks and limits

| Risk | Mitigation |
|---|---|
| Free-tier rate limits (requests per minute or day) | Short prompts, a clear "try again in a minute" message, model switchable via env |
| AI misunderstands | Human Confirm, card shows old to new values, server validation |
| Wrong college picked when names are similar | Agent must ask when there is more than one match; the card shows the full college name |
| Free-tier data used for training | No personal data is ever sent |
| Gemini model names change | `GEMINI_MODEL` env variable |

## 13. Later (not in this build)
- Deadline reminder drafts once email sending exists.
- Eligibility checker for player proformas (SQL checks, AI-written explanations).
- Points ledger, Master Chart import with Gemini Vision, and ranking analysis.
- Weekly storage and health report (ISM tie-in).

## 14. Decisions needed from you
1. Approve the task list in section 4. Add or remove anything?
2. Should the assistant be a **separate page** (planned) or a **floating chat button on every admin page**?
3. Include the **mic / voice input**? (Yes or no.)
4. Should **staff** admins have the same rights as **super_admin**, or should only super_admin confirm changes?
