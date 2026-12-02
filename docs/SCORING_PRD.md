# PRD: Score Marking, Rules Engine, Points and Analysis

**Status:** Phases 1–4 implemented (rules engine, fixtures, score marking, points & Master Chart). Phase 5 (analysis dashboard) and 6 (extras) not started.
**Builds on:** the existing portal (events, colleges, venues, participation) and the AI Assistant (`docs/AI_AGENT_PRD.md`)

---

## 1. Problem

Results of KSLU intercollegiate tournaments are recorded on paper score sheets and typed into a **Master Chart** spreadsheet by hand. This causes:

- **Rule violations go unnoticed.** A volleyball set recorded as 26–23, a badminton game as 21–20, or a football knockout match ending in a draw are all impossible under the sport's rules, but paper accepts them.
- **Typing errors in the Master Chart.** The printed 2024-25 chart has garbled cells such as "1450" and "-105".
- **Points and ranks are calculated by hand.** Mistakes are hard to find and hard to defend in disputes.
- **No review step.** Nobody checks a score before it counts.
- **No analysis.** Nobody can quickly answer "which colleges are strongest in team sports?" or "how did we do compared to last year?".

## 2. Goal

A **Score Marking Window** where every match result is entered on a form built for that sport. A **rules engine** checks every number against the official rules of that game and blocks anything impossible. After **review and verification**, the system automatically decides winners, advances teams, awards points, updates the rankings and refreshes an **analysis dashboard with charts**. Gemini adds written insights and lets admins enter results by typing or speaking.

## 3. Who uses it

| Role | What they do |
|---|---|
| **Admin** (Sports Section) | Create fixtures, enter scores, verify, publish, correct, set point rules, view analysis |
| **Scorer** (optional, phase 6) | Enter scores only for the events assigned to them (e.g. the host college's official) |
| **College users** | View published results, standings and their own college's performance |
| **Public** | View published results and the points table |

## 4. How it works end to end

```
 Fixtures created (manual, or auto knockout/league from confirmed teams)
        │
        ▼
 SCORE MARKING WINDOW — sport-specific form (sets / halves / innings / boards / times)
        │   live rule checks as you type ("Set 2: 26–23 is impossible; must end at 25–23")
        ▼
 Save draft ──► Submit ──► REVIEW: a second admin verifies (or the same admin re-confirms with a summary)
        │                                    │
        │                         rejected ◄─┘ (with reason, goes back to draft)
        ▼
 VERIFIED → automatically:
   • decides winner, result type ("won 2–1 on sets", "won on penalties 4–3", "won by 23 runs")
   • advances winner to the next round (knockout) or updates the league table
   • when the event is complete → final positions (1st, 2nd, 3rd, 4th)
   • positions → points ledger using the event's point rules
   • totals + dense rank recalculated (Master Chart)
   • analysis dashboard and charts refresh
        ▼
 PUBLISHED → visible to colleges and public. Every change after this needs a reason and is audit-logged.
```

## 5. Rules engine: how each sport is checked

The rules engine is **plain code, not AI**. Gemini never decides whether a score is valid. Each sport has a **rule profile** with default values from the official federation rules. Admins can adjust a profile per event, for example best-of-3 instead of best-of-5 sets, because university meets often shorten formats. The defaults below **must be confirmed by the KSLU Sports Section** (see section 14).

> **Rule precedence: KSLU Rules & Regulations first, then the federation KSLU names.** Full rules, exact check logic, tournament-list check and sources: [`SPORT_RULES_REFERENCE.md`](SPORT_RULES_REFERENCE.md). The table below is a summary.

Each check gives either a **hard error** (blocks saving, because the score is impossible under the rules) or a **warning** (allowed, but unusual, so the reviewer sees it).

| Sport (events) | Default format (configurable) | Hard errors (blocked) | Warnings |
|---|---|---|---|
| **Volleyball** (M/W) | **KSLU: best of 3**; sets to 25, win by 2; 3rd set to 15 (FIVB 6.2–6.3). Default = 0–2, sets 0–25 (FIVB 6.4) | 26–23, 25–24, 3rd set after 2–0, 3rd set played to 25 | Set won 25–0 to 25–5 without a default |
| **Badminton** (M/W, team tie) | **KSLU:** Men S1, S2, D1, Reverse Singles, Reverse Doubles (first to 3); Women S1, D1, Reverse Singles (first to 2); games best of 3 to **21 (cap 30) or 15** per event (BWF) | 21–20, 31–29, 3rd game after 2–0, rubber after tie decided, squad over the limit, player in two singles rubbers (except reverse singles) | Very long deuce games |
| **Table Tennis** (M/W, team tie) | **KSLU:** Men best of 5 games, rubbers A–X, B–Y, C–Z, A–Y, B–X; Women best of 3 games, A–X, B–Y, (A/B/C)–(X/Y/Z); 11 points, win by 2 (ITTF) | 11–10, 13–10, extra games, player letters out of KSLU order, rubber after tie decided | — |
| **Throwball** (W) | **KSLU:** best of 3 sets to **15 or 21** (per event); squad 9–12; formation 3+3+3 | Set rule violations, squad outside 9–12, **same player in Throwball and Tennikoit on the same day and venue** | — |
| **Tennikoit** (W) | **KSLU:** best of 3 sets to **11**; tie: Singles, Doubles, Reverse Singles (first to 2); squad 2–4 | Set rule violations, squad outside 2–4, Throwball overlap | — |
| **Basketball** (M/W) | **KSLU: 4 quarters of 7 min**; tied → 5-min overtimes, no draws; forfeit 20–0 (FIBA) | Quarters don't sum to the total, tied final, overtime when not tied, negative scores | Quarter over 30 or total over 100 |
| **Football** (M) | **KSLU: 2 × 30 min**, up to 5 substitutions; knockout tie → **extra time + penalties** (IFAB Law 10) | Level knockout without ET + penalties, ET/penalties when not level, level shoot-out, HT > FT, **impossible shoot-out score** (engine replays IFAB: 5–1, 6–4 impossible), more than 5 substitutions | More than 10 goals by one team |
| **Kabaddi** (M/W) | **KSLU: Men 2 × 10 min, Women 2 × 7 min**; raid 1, bonus 1, all-out 2, super tackle 2; knockout tie → extra time → 5 raids → golden raid (AKFI) | Breakdown not adding up to the total, all-out / super-tackle points not multiples of 2, level knockout without tie-break, HT > FT | Margin over 40 |
| **Cricket** (M) | **KSLU: 12 or 20 overs**, max **4 overs per bowler**; **tie → Super Over or higher run rate**; BCCI / MCC Laws | Wickets over 10, overs like 12.7, overs over the limit, bowler over the limit, wrong winner, unfinished chase marked finished | Chase passing the target by more than 7 runs; reduced-overs matches |
| **Chess** (M/W) | **KSLU: Swiss** (team 4 + 1 reserve, or individual), Rapid 25 + 10; **Win 1, Draw ½, Loss 0**; tie-breaks **Buchholz Cut 1 → Sonneborn-Berger → Direct encounter**; 2 illegal moves = loss | Invalid game result, team boards not summing to 4, the same pairing twice, more than one bye, a player on two boards | — |
| **Athletics** (zonal trials + inter-zonal, M/W) | **KSLU events:** 100, 200, 400, 800, 1500, 5000 m, 4×100, 4×400, LJ, HJ, TJ, discus, javelin, shot put; limited events per athlete; World Athletics timing and tie rules | Faster time or better mark placed lower, places out of sequence (1, 2, 2, 3), athlete over the event limit, relay without 4 athletes of one college, **athlete not in the submitted proforma**, faster than the world record | Faster than the national record |
| **Cross Country** (M/W) | **KSLU: 10 km**, mass start; **team = top 5 finishers, lowest total wins**; tie → last scorer closer to first (World Athletics) | Same as athletics; a team with fewer than 5 finishers is not ranked | 10 km under 27 min |
| **Yoga** (M/W) | **KSLU:** individual and group; team 3–5; criteria flexibility, balance, posture, presentation; judges mark out of 10, highest and lowest dropped (inter-university practice) | Mark outside 0–10, wrong number of judges, missing asana, team outside 3–5 | Judge gap over 3 marks |

**Unit tests:** every rule gets automated tests with valid and invalid scores, e.g. "26–24 valid, 26–23 invalid, 30–29 valid in badminton, 31–29 invalid".

## 5a. KSLU general rules built in (Rules & Regulations, section 1)

| KSLU rule | Feature |
|---|---|
| Knockout by default; Preliminary → QF → SF → Final; byes in the preliminary round | Knockout fixture generator with automatic byes |
| **Seeding:** last year's 1st–4th; 1st and 2nd in opposite halves; 3rd and 4th kept away from the top seeds early | Seeds taken automatically from last season's final places |
| Remaining teams by **transparent draw of lots** | Recorded random draw (re-checkable) or manual entry of the physical draw |
| Fixture changes after announcement only with approval | Change needs a reason and an approver; audit-logged |
| **Walkover if a team doesn't report within 30 min** of match time | "Walkover – did not report" result type |
| **Protest within 30 min of the match, Rs. 5,000 fee**; Sports Committee decides | Protest record; the result is "Under protest" until upheld or rejected; points wait |
| **Awards for 1st–4th** | Every event produces places 1–4 (third-place match in knockouts, ⚠ confirm) |
| Ineligible player ⇒ college **debarred up to 3 years** | Eligibility check against submitted proformas + a sanctions register that blocks debarred colleges from fixtures |
| Host submits results and a **Point System Chart signed by the Principal** | Host-college scorer login (phase 6) + upload of the signed chart; KSLU verifies |
| **Throwball and Tennikoit are separate competitions** in one portal event | Scored as two sub-competitions under THROWBALL-W |

## 6. Score Marking Window (UI)

New admin menu item **"Scores & Results"**.

1. **Event list:** every event with its progress (fixtures made, matches pending, completed, verified, published).
2. **Event page:**
   - The **bracket** (knockout) or **league table** (league), updating live.
   - **Fixtures list** with "Enter score" on each match.
   - Buttons to **Generate fixtures** (knockout / league / league + knockout) from colleges that confirmed "Yes" for the event, or to add matches by hand.
3. **Score sheet** (pop-up), built for the sport:
   - Volleyball / badminton / table tennis / throwball: a row per set or game, with fields that appear only when needed (the 3rd game shows only if it's 1–1).
   - Football / kabaddi: half-time, full-time, extra-time and shoot-out fields.
   - Basketball: Q1–Q4 plus overtime.
   - Cricket: runs / wickets / overs per innings, plus toss and who batted first.
   - Chess: a result per board.
   - Athletics / cross country / yoga: a results table of position, athlete (from the submitted proforma), college, and time/mark/score.
   - **Live validation:** red messages for hard errors, amber for warnings, and an auto-calculated result line ("SDM Law College won 3–1 on sets").
   - Walkover, forfeit and abandoned options, each with a required reason.
4. **Review queue:** submitted scores waiting for verification, with every warning highlighted. Each one gets **Verify** or **Send back** (with a reason).
5. **Corrections:** a published result can only be changed with a written reason. The old version stays in the history, and points and ranks are recalculated.

**AI entry (uses the existing assistant):** an admin can type or say "SDM beat JSS in volleyball men 25–20, 23–25, 25–18". The assistant fills the score sheet, the **rules engine** checks it, and it appears as a confirmation card. Invalid scores are rejected with the reason.

## 7. Points system and Master Chart

- **Point rules per event**, set by the admin and never hard-coded. For example: Winner 25, Runner-up 15, 3rd place 10, 4th 5, participation 0. Team events and individual events can differ.
- **Ledger:** every point is a separate row (college, event, points, reason, source: auto from results / manual adjustment / penalty). Penalties can be negative (e.g. −10 for misconduct or walkover), and **a reason is required** for every manual row.
- **Totals and ranks are always calculated, never typed in.** Dense ranking, so equal totals share a rank, exactly like the official chart.
- **Master Chart view:** colleges × events grid with totals and ranks, printable as a PDF in the KSLU format, plus a Top 10 list.
- **Seasons:** results belong to an academic year (e.g. 2025-26). A finished season is **locked**, so nothing can change without a super-admin unlocking it.
- **Regression check:** if you provide the 2024-25 Master Chart data, we load it and confirm the system reproduces the official totals and ranks (SDM Law College 2005 points, rank 1).

## 8. Analysis dashboard (charts)

New admin page **"Analysis"**, plus a simplified public version on the results page.

| Chart / view | Shows |
|---|---|
| **Points table** | Horizontal bar chart of total points by college, top 20, with ranks |
| **Medal tally** | Gold / silver / bronze counts per college |
| **Sport strength heatmap** | Colleges × sports, coloured by points earned, showing who is strong where |
| **Men vs Women** | Points split by category per college |
| **Season comparison** | Rank and points change from last season (climbers and fallers) |
| **Event progress** | How many events are finished, ongoing or not started |
| **Match insights** | Closest matches, biggest wins, upsets (a lower-ranked college beating a higher one), deciding-set and penalty-shoot-out counts |
| **College profile** | One college's results, points by sport, wins/losses, trend over seasons |

**AI insights (Gemini):** an "Insights" box with a short written summary of what changed, e.g. "SDM leads by 120 points; KLE climbed 5 places after winning Kabaddi Women; 3 of 4 volleyball finals went to a deciding set." Gemini receives **only totals and results by college**, never player names or other personal data. The charts work without Gemini.

**New assistant tools:** `get_standings`, `get_event_results`, `get_college_performance` (read-only), and `record_match_result` (makes a confirmation card), so the assistant can answer "who is leading?" or "how did SDM do in team sports?".

## 9. Data model (new tables)

| Table | Purpose |
|---|---|
| `seasons` | Academic year, status (active / locked) |
| `sport_rule_profiles` | Default format and limits per sport (JSON: sets, points per set, win-by, cap, halves, etc.) |
| `event_formats` | Per-event override: knockout / league / league + knockout / individual; rule profile; point rules |
| `fixtures` | Match: event, season, round, team A, team B, date, venue, status (scheduled / in progress / completed / walkover / abandoned), next-match link for brackets |
| `match_scores` | Score sheet (JSON shaped for the sport), entered by, version, status (draft / submitted / verified / published), validation result |
| `individual_results` | Athletics / cross country / yoga: position, player reference, college, time/mark/score |
| `event_standings` | Final positions per event (1st, 2nd, 3rd, 4th…) |
| `point_entries` | The points ledger (positive and negative, with reason and source) |
| `college_totals` (view) | Total points and dense rank per season |

Everything goes through Row Level Security: admins write, colleges and the public only read **published** rows. Every change is written to the existing `audit_log`.

## 10. Safety and integrity rules

1. **The rules engine runs on the server, not only in the browser**, so an invalid score can never be saved even if someone bypasses the form.
2. **AI never decides validity, winners or points.** It only drafts text and fills forms that the rules engine then checks.
3. **No points until a score is verified.** Only verified results count.
4. **Published results need a reason to change**, and the history is kept.
5. **Locked seasons cannot change** without a super-admin unlock.
6. **No player personal data goes to Gemini.**
7. **Totals are always computed** from the ledger, never stored by hand.

## 11. Build plan

| Phase | Deliverable | Done when |
|---|---|---|
| **1. Foundation** | Database tables, seasons, rule profiles, the **rules engine with unit tests for every sport** | All rule tests pass (valid and invalid examples per sport) |
| **2. Fixtures** | Manual fixtures + auto knockout / league generation from confirmed teams, bracket and league-table views | A knockout bracket for 8 teams generates and displays correctly |
| **3. Score Marking Window** | Sport-specific score sheets, live validation, draft → submit → verify → publish, corrections with reason, audit | Every sport can be scored end to end; impossible scores are blocked |
| **4. Points and Master Chart** | Point rules per event, auto points from final positions, penalties, totals, dense rank, Master Chart and Top-10 PDF | Points and ranks update automatically after verification |
| **5. Analysis** | Admin analysis dashboard with charts, public results page, Gemini insights, new assistant tools | All charts in section 8 work with real data |
| **6. Optional extras** | Scorer role for host-college officials, photo of paper score sheet → filled form (Gemini Vision), 2024-25 data import | Agreed after phase 5 |

## 12. Acceptance tests

1. Volleyball (KSLU best of 3) 25–23, 23–25, 15–12 is accepted: SDM wins 2–1 on sets. A 3rd set of 25–20 is **blocked** (the deciding set ends at 15; 25–23 after a long deuce is legal).
2. Volleyball set 26–23 is **blocked**, with the message "a set to 25 ends as soon as a team leads by 2".
3. Badminton 30–29 is accepted; 31–29 is **blocked**.
4. A football knockout ending 1–1 without a shoot-out is **blocked**; 1–1 with a 4–3 shoot-out is accepted.
5. A basketball game tied 70–70 with no overtime is **blocked**.
6. Cricket overs "19.7" are **blocked**, and so are 11 wickets.
7. Chess board results that don't add up to 4 points are **blocked**.
8. Athletics: a faster time ranked below a slower time is **blocked**.
9. An unverified score gives no points. After verification, points and rank update automatically.
10. Two colleges with equal totals share a rank (dense ranking).
11. Changing a published score without a reason is **blocked**; with a reason, the history shows both versions.
12. A college user cannot enter or change scores (403).
13. Assistant: "SDM beat JSS 25–20 25–18 in volleyball women" shows a correct card, and an invalid score typed this way is rejected with the reason.
14. No player names or dates of birth appear in anything sent to Gemini.

## 13. Risks

| Risk | Mitigation |
|---|---|
| KSLU uses modified rules (shorter sets, different team formats) | Every format value is configurable per event; the defaults are only starting points |
| The official point rules are unknown | Point rules are entered per event by the admin; nothing is hard-coded |
| Wrong score entered but still valid (e.g. 25–20 instead of 25–22) | Review / verify step by a second person, and correction history |
| Chart library adds weight | Use one small library (Recharts, free and open source) only on analysis pages |
| Large build | Six phases, each usable on its own; we start with phases 1–3 |

## 14. Decisions needed from you

Most format questions are answered by the **KSLU Rules & Regulations**. Still open (full list in `SPORT_RULES_REFERENCE.md` §5):

1. **Point values** for 1st / 2nd / 3rd / 4th in each event (the Master Chart), which KSLU's document does not state.
2. **3rd/4th place:** a third-place match, or another method?
3. **Throwball & Tennikoit:** separate places and points, or one combined result?
4. **Athletics Selection Trials:** do zonal trials earn points; how many are selected per event; the per-athlete event limit?
5. **Chess team Swiss:** rank by game points (as written) or match points?
6. **Reverse Singles / Reverse Doubles** pairing (badminton, tennikoit); the women's TT 3rd rubber (singles or doubles)?
7. **Throwball / Tennikoit deuce rule**, the **cricket** bowler limit for 12 overs, **yoga** judging details.
8. **Who enters scores:** admins only, or host-college scorers too (phase 6)?
9. **Review:** a second admin verifies, or self-verify after a summary?
10. **Public results:** public, or logged-in colleges only?
11. **Chart library:** OK to add Recharts (free, open source)?
