# Sport Rules Reference for the Rules Engine

**Purpose:** the exact scoring rules for every KSLU intercollegiate tournament, turned into checks the rules engine will run. This is the input for phase 1 of `docs/SCORING_PRD.md`.
**Updated:** 29 Nov 2026, using the official **KSLU Intercollegiate Sports Tournaments: Rules & Regulations** (`docs/RULES & REGULATIONS.md`, ref. KSLU/Reg./Sports/2026-27) and the **FIVB Official Volleyball Rules 2025–2028** (`docs/FIVB-Volleyball_Rules2025_2028-EN-v05.md`).

## Rule precedence (from the KSLU document)

1. **KSLU Rules & Regulations** come first. Where a KSLU rule exists, it wins.
2. **The federation named by KSLU** for that sport (FIVB, BWF, ITTF, FIBA, FIFA/IFAB, BCCI, AKFI, AICF/FIDE, AFI/World Athletics, Yoga Federation of India, Throwball Federation of India, Tennikoit Federation of India), using its latest rules ("Any rule not specified shall follow the latest rules of respective federations").
3. **Formats may be reduced** for weather or schedule ("may be reduced", "or as fixed by organizers"). So every value is a setting the admin can change per event. The rules engine checks consistency (sets, totals, tie-breaks); it does not enforce durations.
4. **Disputes:** the KSLU Sports Committee decides. The Director of Physical Education frames any rule not covered. The system records decisions; it never overrides them.

## How to read this

- **Rule profile:** the settings for each sport, stored as data and changeable per event.
- **Hard error:** impossible under the rules, so the score **cannot be saved**.
- **Warning:** possible but unusual, so it is saved but **highlighted for the reviewer**.
- **⚠ Confirm:** KSLU's document doesn't settle it. The default is our best reading and should be confirmed by the KSLU Director of Physical Education.
- **Version snapshot:** each saved score keeps a copy of the rule profile it was checked with, so changing a rule later never breaks old results.

---

## 0. Tournament list check (KSLU allotment list vs. portal)

All **20 tournaments** in the KSLU allotment list exist in the portal as active events (33 events after splitting into Men and Women).

| # | KSLU allotment list | Portal event code(s) | Status |
|---|---|---|---|
| 1 | Chess (M & W) | CHESS-M, CHESS-W | ✅ |
| 2 | Badminton (M & W) | BADMINTON-M, BADMINTON-W | ✅ |
| 3 | Cross Country (M & W) | CC-M, CC-W | ✅ |
| 4 | Kabaddi (Men) | KABADDI-M | ✅ |
| 5 | Volleyball (Men) | VOLLEYBALL-M | ✅ |
| 6 | Table Tennis (M & W) | TT-M, TT-W | ✅ |
| 7 | Volleyball (Women) | VOLLEYBALL-W | ✅ |
| 8 | Basketball (M & W) | BASKETBALL-M, BASKETBALL-W | ✅ |
| 9 | Cricket (Men) | CRICKET-M | ✅ |
| 10 | Football (Men) | FOOTBALL-M | ✅ |
| 11 | Yoga (M & W) | YOGA-M, YOGA-W | ✅ |
| 12 | Throwball & Teniquite (Women) | THROWBALL-W | ⚠ One portal event, but **two separate competitions** (see 2.11 / 2.12) |
| 13 | Kabaddi (Women) | KABADDI-W | ✅ |
| 14–19 | Athletics Selection Trials: Hubballi, Mangalore, Bangalore North, Bangalore South, Kalburgi, Mysore zones (M & W) | ATH-HUB/MAN/BN/BS/KAL/MYS-M/W | ✅ |
| 20 | Inter Zonal Athletics (M & W) | ATH-INT-M, ATH-INT-W | ✅ |

**Findings:**
- **Throwball & Tennikoit** is stored as **one** event, but KSLU rules give them different team sizes, formats and scoring, and forbid the same player in both on the same day and venue. **Recommendation:** keep the one entry event (colleges confirm once) but score it as **two sub-competitions** (Throwball and Tennikoit), each with its own fixtures, results and final places. ⚠ Confirm whether the Master Chart gives points to each sub-competition separately.
- **Athletics zonal events are "Selection Trials".** Their results select the KSLU university team. ⚠ Confirm whether zonal trials also earn Master Chart points, or only Inter Zonal Athletics.
- The KSLU list says "Teniquite", the portal says "Tennikoit". Same sport; the label can be aligned if you want.

---

## 1. General rules (all sports) from KSLU section 1

| KSLU rule | What the system does |
|---|---|
| **Eligibility:** bona fide students of KSLU-affiliated law colleges; Eligibility Pro-forma certified by the Principal | ❌ A player who is not in the college's **submitted** proforma for that event cannot be entered in a result |
| **Ineligible / outside student** found: college may be **debarred up to 3 years** | A **Sanction** record (college, reason, from/to dates). ❌ A debarred college cannot be entered in fixtures during the debarment |
| **Reporting:** at least 30 min before match time. **Walkover if a team does not report within 30 minutes of match time** | Result type **Walkover (did not report)**: needs the scheduled time and the reason; the opponent advances |
| Walkovers, boycotts or unauthorised protests **by teams** are prohibited (discipline) | A walkover *given by choice* is recorded separately from *did not report* and flagged for disciplinary review |
| **Protest:** in writing **within 30 minutes of the match**, fee **Rs. 5,000** | A **Protest** record on a match (time filed, fee receipt no., grounds). ❌ Filed more than 30 min after the match end time. The result shows **"Under protest"** until the Sports Committee decides (upheld / rejected). Points for that event wait for the decision |
| **Decisions of referees/umpires are final** | Entered scores are the official record; the system checks only rules consistency |
| **Awards: Winner, Runner-up, Third and Fourth place** | Every event must produce **places 1–4** (needed for the Master Chart). Knockout: 3rd/4th come from a **third-place match** between the losing semi-finalists (⚠ confirm: playoff match or shared 3rd) |
| **Host college submits results + Point System Chart signed by the Principal** | Results can be entered by the host college's scorer login (optional) and are **verified by KSLU** before counting; the signed chart can be uploaded as a PDF |

### 1.1 Fixtures (KSLU section 1.6)

| KSLU rule | What the system does |
|---|---|
| **Generally knockout**; rounds: Preliminary → Quarter-Final → Semi-Final → Final | The default format is **knockout**; round names are generated automatically from the number of teams |
| **Byes** in the preliminary round when teams aren't a power of 2 (8, 16, 32); **preference to seeded teams**; no team has a right to a bye | Byes = next power of 2 − teams; given to seeds 1, 2, 3, 4 first, then by draw |
| **Seeding:** 1st–4th of the **previous year's** KSLU tournament in that event. **1st and 2nd in opposite halves** (they can only meet in the final); **3rd and 4th** placed to avoid the top seeds early | Seeds come from last season's final places (stored in the system). Seed 1 top of the draw, seed 2 bottom, seeds 3 and 4 in the other quarters |
| A college new this year, or absent last year, is **not seeded**; an absent seed's place is filled by the approved procedure | Seeds come only from colleges that **confirmed this year**; empty seed slots move to the next-placed college from last year (⚠ confirm) |
| **Remaining teams by draw of lots**, transparently, with team representatives present | A **random draw** with a recorded seed/number, so the draw can be shown and re-checked; or the admin enters the physical draw by hand |
| **Changes after announcement** only in unavoidable cases with the Organising Committee's approval | After publishing, fixture changes need a **reason and approver name**, and are audit-logged |
| **Withdrawal after fixtures:** adjust without disturbing the structure | The withdrawn team's match becomes a **walkover**; the bracket stays the same |
| Fixture shows **date, time, venue, teams**; displayed and kept on record | Fixture page + printable PDF; a copy is kept with the season's records |

---

## 2. Shared rule: "rally sets" (volleyball, badminton, table tennis, throwball, tennikoit)

One checker for all five sports, with different settings: `target`, `win_by` (2), `cap` (maximum, or none), `best_of`, `deciding_set_target`.

**Checking one set (A vs B):** W = higher score, L = lower score.

| Case | Valid when | Examples (target 25, win by 2) |
|---|---|---|
| Scores equal | Never | 25–25 ❌ |
| W below target | Never (set unfinished) | 24–20 ❌ |
| W = target | L ≤ target − 2 | 25–23 ✅, 25–24 ❌ |
| W above target (below cap, or no cap) | W − L = exactly 2 | 26–24 ✅, 27–25 ✅, 26–23 ❌, 28–24 ❌ |
| W = cap | L is cap − 2 or cap − 1 | Badminton cap 30: 30–29 ✅, 30–28 ✅, 30–27 ❌, 31–29 ❌ |

**Checking the match:** sets needed = (best_of + 1) / 2.
- ❌ A set entered after one side already won the match.
- ❌ The match ending without a side reaching the sets needed (unless *retired / walkover / incomplete*).
- ❌ More sets than `best_of`.
- The deciding set uses `deciding_set_target`.
- ✅ The result is worked out automatically, e.g. "won 2–1 (25–20, 23–25, 15–12)".

**Team ties** (badminton, table tennis, tennikoit) use the same idea one level up: a tie is a fixed list of **rubbers** (individual matches); the first team to win the majority wins. ❌ Rubbers played after the tie was decided (unless the event setting is "play all rubbers").

---

## 3. Sport by sport (KSLU rule first, then federation fallback)

### 3.1 Chess (Men, Women): KSLU 2.1 + AICF / FIDE
**KSLU:**
- Team event (**4 players + 1 reserve**) **or** individual **Swiss league**, depending on entries.
- Rapid **25 min + 10 s** (or as fixed).
- **Swiss pairing with FIDE-approved software.**
- **Win 1, Draw ½, Loss 0.**
- Tie-breaks **Buchholz Cut 1 → Sonneborn-Berger → Direct encounter**.
- **2 illegal moves = loss of the game.**

| Setting | Value |
|---|---|
| `format` | `swiss_team` (4 boards + 1 reserve) or `swiss_individual` |
| `game_points` | win 1, draw ½, loss 0 |
| `boards` | 4 (team) |
| `tiebreaks` | `buchholz_cut1`, `sonneborn_berger`, `direct_encounter` |
| `rounds` | set per event (⚠ number of Swiss rounds) |

**How it works:**
- Pairings are made in the FIDE-approved software (e.g. Swiss-Manager), as KSLU requires. The portal **records each round's results**, round by round, or **imports** the software's export file.
- The portal then **calculates standings and all three tie-breaks itself** and cross-checks them against the software.

**Checks:**
- ❌ A game result not in {1–0, ½–½, 0–1, +/− forfeit, 0–0 double forfeit}.
- ❌ (Team) board results that don't add up to 4.
- ❌ (Team) the same player on two boards in a round.
- ❌ (Team) more than 5 registered players.
- ❌ A pair of players/teams meeting twice in a Swiss event.
- ❌ A player getting more than one bye.
- ❌ A player with no result in a completed round.
- ⚠️ "Loss by illegal moves" is recorded as a result reason (2 illegal moves = loss).

**Places 1–4** come from the final standings after tie-breaks.
⚠ **Confirm:** team Swiss standings use **total game points (board points)** as the KSLU scoring says, or match points (2/1/0)?

### 3.2 Badminton (Men, Women): KSLU 2.2 + BWF Laws (in force 29 May 2023)
**KSLU:**
- **Men:** team of 3–5 players; order **1st Singles, 2nd Singles, 1st Doubles, Reverse Singles, Reverse Doubles** (5 rubbers, first to 3).
- **Women:** team of 2–3; order **1st Singles, 1st Doubles, Reverse Singles** (3 rubbers, first to 2).
- Each match **best of 3 games, 15 or 21 points rally system** (or as fixed).

| Setting | Men | Women |
|---|---|---|
| `tie_rubbers` | S1, S2, D1, RS, RD | S1, D1, RS |
| `tie_win` | 3 of 5 | 2 of 3 |
| `squad_size` | 3–5 | 2–3 |
| game | `best_of 3`, **`target 21, win_by 2, cap 30`** (BWF), or **`target 15, win_by 2, cap 21`** (BWF 3×15 system) per event | same |

**Checks:**
- The shared set rules: 21–20, 22–19, 31–29, a 3rd game after 2–0 are all ❌.
- ❌ More players than the squad limit.
- ❌ A player not in the team's list.
- ❌ A rubber after the tie is decided.
- ❌ A player in **two singles rubbers** unless one is the **reverse singles**.
- ❌ The reverse singles being a repeat of the same pairing as the 1st singles.

⚠ **Confirm:** the exact pairing for "Reverse Singles" and "Reverse Doubles" (e.g. 1st-singles player vs the opponent's 2nd-singles player?), and whether one player may play both singles and doubles.

### 3.3 Cross Country (Men, Women): KSLU 2.3 + AFI / World Athletics
**KSLU:**
- Distance **10 km for men and women**.
- **Mass start**; finishing positions decide individual winners.
- **Team scoring: top 5 finishers count, lowest total wins.**

| Setting | Value |
|---|---|
| `distance_km` | 10 |
| `team_scorers` | 5 |
| `team_tiebreak` | World Athletics: the team whose **last (5th) scorer finished closer to first** wins |

**Checks:**
- ❌ Duplicate positions with different times.
- ❌ A faster time placed lower.
- ❌ An athlete not in the college's proforma.
- ❌ The same athlete twice.
- A team with fewer than 5 finishers is **not ranked** as a team (its runners still count individually).
- ⚠️ A 10 km time under 27 minutes (faster than the world record).

**Places 1–4:** team places by lowest total (⚠ confirm whether individual places also earn points).

### 3.4 Kabaddi (Men, Women): KSLU 2.4 + AKFI
**KSLU:**
- 7 players + substitutes.
- **Raid point 1, Bonus 1, All-out 2, Super tackle 2** (when 3 or fewer defenders).
- One player revived per point scored.
- No weight category.
- **Men: 2 halves of 10 min; Women: 2 halves of 7 min** (may be reduced).

| Setting | Men | Women |
|---|---|---|
| `half_minutes` | 10 | 7 |
| `points` | raid 1, bonus 1, tackle 1, all-out 2, super tackle 2, technical 1 | same |
| `knockout_tiebreak` | AKFI: **extra time → 5 raids each → golden raid** (KSLU doesn't specify, so the federation rule applies) | same |

**Score sheet:** final points per team (required). Optionally a **breakdown** (raid, bonus, tackle, super tackle, all-out, technical points).

**Checks:**
- ❌ When a breakdown is given, the parts don't add up to the total.
- ❌ All-out points not a multiple of 2.
- ❌ Super-tackle points not a multiple of 2.
- ❌ Half-time points greater than full-time.
- ❌ Negative points.
- ❌ A knockout match still tied with no tie-break.
- ❌ Each tie-break stage used only when the previous one ended level.
- ❌ More than 5 raids per side in the 5-raid stage.
- ⚠️ A winning margin over 40 (the halves are short).

### 3.5 Volleyball (Men, Women): KSLU 2.5 + FIVB Official Volleyball Rules 2025–2028
**KSLU:**
- 6 players + substitutes.
- **Best of 3 sets: 25 points per set, 3rd set to 15 points.**

**FIVB:**
- Rule 6.2: a set is won by the first team to 25 with a **minimum lead of two**; at 24–24 play continues until a two-point lead (26–24, 27–25).
- Rule 6.3.2: the deciding set goes to 15 with a two-point lead.
- Rule 6.4: **Default** (refused to play / did not appear on time) means the match is lost **0–2 (KSLU best of 3), each set 0–25**. An **incomplete team** loses the set or match; the opponent gets the points/sets needed, and the incomplete team keeps what it had scored.

| Setting | Value |
|---|---|
| `best_of` | **3** (KSLU) |
| `target` / `win_by` / `cap` | 25 / 2 / none |
| `deciding_set_target` | **15** |

**Checks:**
- Shared set rules: 26–23, 25–24, a 3rd set after 2–0, a 3rd set to 25 are all ❌.
- Default/walkover is recorded as 2–0 with sets of 25–0.
- An incomplete team: the opponent's points are filled up to the winning score, and the incomplete team keeps its points.
- ⚠️ A set won 25–0 to 25–5 that isn't a default.

### 3.6 Table Tennis (Men, Women): KSLU 2.6 + ITTF Laws
**KSLU:**
- **Men: best of 5 games; Women: best of 3 games; 11 points each.**
- **Men's team** (3–5 players): **A v X, B v Y, C v Z, A v Y, B v X** (5 singles rubbers, first to 3).
- **Women's team** (3–4 players): **A v X, B v Y, then A/B/C v Y/X/Z** (3 rubbers, first to 2).

**ITTF:** a game is won at 11 unless 10–all; then the first to lead by 2 wins (no cap).

| Setting | Men | Women |
|---|---|---|
| game | `target 11, win_by 2, cap none`, `best_of 5` | `best_of 3` |
| `tie_rubbers` | A–X, B–Y, C–Z, A–Y, B–X | A–X, B–Y, (A/B/C)–(X/Y/Z) |
| `tie_win` | 3 of 5 | 2 of 3 |
| `squad_size` | 3–5 | 3–4 |

**Checks:**
- Shared set rules: 11–10, 13–10, 12–9 are ❌.
- ❌ (Men) a 6th game.
- ❌ (Women) a 4th game.
- ❌ The player letters don't follow the KSLU order (e.g. A playing in rubbers 1, 3 and 4).
- ❌ A rubber after the tie is decided.
- ❌ More players than the squad limit.

⚠ **Confirm (women's 3rd rubber):** is "A/B/C v Y/X/Z" a singles match by any nominated player, or a doubles match?

### 3.7 Basketball (Men, Women): KSLU 2.7 + FIBA Official Basketball Rules 2024
**KSLU:** 5 players + substitutes. **4 quarters of 7 minutes** (may be reduced).
**FIBA:** if tied after Q4, **5-minute overtimes until a winner**; **no draws**. A team that doesn't appear loses by **forfeit 20–0**.

| Setting | Value |
|---|---|
| `periods` | 4 × 7 min |
| `overtime` | true (5 min each; ⚠ may be reduced) |
| `allow_draw` | false |
| `forfeit_score` | 20–0 |

**Checks:**
- ❌ Quarter scores don't add up to the final.
- ❌ A tied final score.
- ❌ Overtime entered when the score wasn't tied after Q4.
- ❌ Another overtime after one already produced a winner.
- ❌ Negative points.
- ⚠️ A single 7-minute quarter over 30 points, or a total over 100 (adjusted to the shorter quarters).

### 3.8 Cricket (Men): KSLU 2.8 + BCCI / MCC Laws
**KSLU:**
- **Limited overs, 12 or 20 overs** depending on schedule.
- Power play the first 6 overs.
- **Max 4 overs per bowler.**
- **Tie: Super Over or higher run rate.**
- T20 fielding restrictions.

**MCC Laws 16–17:**
- 6 legal balls per over (wides and no-balls don't count).
- Chasing side wins **by wickets remaining**; side batting first wins **by runs**.
- Equal scores is a **tie**.

| Setting | Value |
|---|---|
| `max_overs` | **20 or 12** (per match/event) |
| `balls_per_over` | 6 |
| `max_wickets` | 10 |
| `max_overs_per_bowler` | **4** (20 overs). ⚠ For 12 overs, 3 is the usual T20 proportion (one-fifth); confirm |
| `tie_breaker` | `super_over` or `run_rate` (KSLU allows either; chosen per event) |

**Score sheet:** per innings runs, wickets and overs (x.y). Optional bowling figures (bowler, overs).

**Checks:**
- ❌ Wickets over 10.
- ❌ Overs like 12.7.
- ❌ Overs above the limit.
- ❌ An unfinished 1st innings without a reason.
- ❌ A "won" chase that didn't pass the target.
- ❌ A chase still in progress marked as finished.
- ❌ Super Over beyond 1.0 overs or 2 wickets.
- ❌ (With bowling figures) a bowler over the limit.
- ❌ (With bowling figures) bowlers' overs not adding up to the innings overs.
- **Tie by run rate:** run rate = runs ÷ overs faced (using balls). The higher run rate wins. ⚠ Confirm how an all-out side's overs are counted (actual overs faced, or the full quota as in net run rate).
- ⚠️ A chase passing the target by more than 7 runs.
- ⚠️ A reduced-overs match (DLS / revised target) is flagged for review.

### 3.9 Football (Men): KSLU 2.9 + FIFA / IFAB Laws of the Game 2025/26
**KSLU:**
- 11 players + substitutes, **up to 5 substitutions**, offside applied.
- **2 halves of 30 minutes** (may be reduced).
- **Tie-breaking: extra time + penalty shoot-out** (knockout).

**IFAB Law 10:**
- Extra time is two equal periods.
- Penalties: 5 kicks each, alternating, stopping early once one team can't catch up; then sudden death until one team leads after the same number of kicks.

| Setting | Value |
|---|---|
| `halves` | 2 × 30 min |
| `max_substitutions` | 5 |
| `knockout_tiebreak` | `extra_time` → `penalties` |

**Checks:**
- ❌ Half-time goals greater than full-time.
- ❌ A knockout match left level without extra time + penalties.
- ❌ Extra time when not level at full time.
- ❌ Penalties when not level after extra time.
- ❌ A level shoot-out.
- ❌ An **impossible shoot-out score**: the engine replays the IFAB procedure (3–0, 4–2, 5–4, 7–6 ✅; 5–1, 6–4 ❌).
- ❌ More than 5 substitutions (if recorded).
- ⚠️ More than 10 goals by one team.
- Walkover: recorded as a walkover (displayed 3–0 by convention, ⚠ confirm).

### 3.10 Yoga (Men, Women): KSLU 2.10 + Yoga Federation of India (inter-university)
**KSLU:**
- **Individual and group** events.
- Team of **3–5 per college**.
- **Judging criteria: flexibility, balance, posture, presentation.**

**Federation / inter-university practice:**
- Judges mark each asana **out of 10**.
- **The highest and lowest marks are dropped**; the rest are averaged.
- Ties are broken by the optional asanas.

| Setting | Value |
|---|---|
| `judges` | 5 (⚠ confirm) |
| `criteria` | flexibility, balance, posture, presentation (marked inside each asana's 10, or as separate criteria; ⚠ confirm) |
| `max_mark` | 10 per asana |
| `drop_high_low` | true |
| `team_size` | 3–5 |
| `team_score` | sum of the team's members' scores (⚠ confirm: all members, or best N) |
| `tiebreak` | optional-asana marks |

**Checks:**
- ❌ A mark outside 0–10.
- ❌ The wrong number of judges.
- ❌ A missing asana.
- ❌ A team smaller than 3 or larger than 5.
- ❌ An athlete not in the proforma.
- ❌ Places that don't match the totals.
- ⚠️ A judge gap over 3 marks on one asana.

### 3.11 Throwball (Women): KSLU 2.11 + Throwball Federation of India
**KSLU:**
- Team of **9–12 players**, formation **3 + 3 + 3**.
- **Game point 15 or 21, best of 3 sets.**
- **Throwball players can't play Tennikoit on the same day and venue.**

| Setting | Value |
|---|---|
| `best_of` | 3 |
| `target` | **21 or 15** (per event; default 21) |
| `win_by` / `cap` | 2 / none (federation practice; ⚠ confirm the deuce rule) |
| `deciding_set_target` | same as `target` (KSLU doesn't specify a shorter 3rd set) |
| `squad_size` | 9–12 |

**Checks:**
- Shared set rules.
- ❌ A squad outside 9–12.
- ❌ **A player listed in both Throwball and Tennikoit squads when both are on the same date and venue.**

### 3.12 Tennikoit / Teniquite (Women): KSLU 2.12 + Tennikoit Federation of India
**KSLU:**
- Team of **2–4 players**.
- **Game point 11, best of 3 sets.**
- Tie: **One Singles, One Doubles, Reverse Singles** (3 rubbers, first to 2).
- Same no-overlap rule with Throwball.

| Setting | Value |
|---|---|
| set | `target 11, best_of 3` |
| deuce | ⚠ Confirm. The federation rule found for 21-point sets: at 20–20 the next-but-one point wins (cap at target + 1). For 11 points that means **at 10–10 the 12th point wins (cap 12)**. Alternative: win by 2 with no cap |
| `tie_rubbers` | S, D, RS |
| `tie_win` | 2 of 3 |
| `squad_size` | 2–4 |

**Checks:** shared set rules, squad size, the Throwball overlap rule, and reverse singles not repeating the first singles pairing.

### 3.13 Athletics (Zonal Selection Trials + Inter Zonal, Men, Women): KSLU 2.13 + World Athletics
**KSLU events:**
- Track: **100 m, 200 m, 400 m, 800 m, 1500 m, 5000 m, 4 × 100 m relay, 4 × 400 m relay**.
- Field: **long jump, high jump, triple jump, discus, javelin, shot put**.
- **Each athlete may take part in a limited number of events, as prescribed.**

**World Athletics:**
- Automatic times are rounded **up** to 1/100 s; hand times up to 1/10 s.
- Track ties share a place (1, 2, 2, 4).
- Horizontal field ties are broken by the **next-best mark**.
- Vertical jumps: fewest attempts at the tied height, then fewest failures.

| Setting | Value |
|---|---|
| `events` | the 14 KSLU events above (each a sub-event of the zone event) |
| `max_events_per_athlete` | ⚠ Confirm ("as prescribed"; AIU practice is often 2 individual events + relays) |
| `relay_team_size` | 4 (same college) |
| `time_precision` | 0.01 s (automatic) / 0.1 s (hand) |

**Checks:**
- ❌ A faster time or better mark placed lower.
- ❌ A shared place without equal marks or a tie-break note.
- ❌ Places out of sequence (1, 2, 2, 3).
- ❌ The same athlete twice in an event.
- ❌ An athlete over the event limit.
- ❌ A relay team without 4 athletes from one college.
- ❌ An athlete not in the college's proforma.
- ❌ A time faster than the world record.
- ⚠️ Faster than the national record.
- **Selection Trials:** the result also produces a **selection list** (top performers per event) for the KSLU team. ⚠ Confirm how many are selected per event.

---

## 4. Points system (Master Chart)
- KSLU awards trophies, medals and certificates to **1st, 2nd, 3rd and 4th** in each event.
- The host college submits a **Point System Chart signed by the Principal**.
- **The KSLU document does not give the point values.** ⚠ **Required:** points for 1st / 2nd / 3rd / 4th (and participation, if any) for each event. They will be entered as settings, never hard-coded.

## 5. Questions for the KSLU Director of Physical Education (remaining)
Most format questions are now answered by the KSLU rules. Still open:

1. **Points** for 1st–4th places in each event (Master Chart).
2. **3rd/4th place:** a third-place match between the losing semi-finalists, or another method?
3. **Throwball & Tennikoit:** separate places and points for each, or one combined result?
4. **Athletics Selection Trials:** do zonal trials earn Master Chart points? How many athletes are selected per event? The per-athlete event limit?
5. **Chess team Swiss:** rank by total game points (as written), or by match points?
6. **Badminton / Tennikoit:** exact pairing for *Reverse Singles* and *Reverse Doubles*.
7. **Table Tennis women:** is the 3rd rubber singles or doubles?
8. **Throwball and Tennikoit deuce:** win by 2 with no cap, or a cap (e.g. 12 for 11-point games)?
9. **Cricket:** bowler limit for 12-over matches; how overs are counted for an all-out side in a run-rate tie.
10. **Yoga:** number of judges; how the four criteria are marked; how the team score is formed.
11. **Seeding:** how an absent seed's position is filled ("approved seeding procedure").
12. **Football:** length of extra time (halves are 30 minutes).

## Sources
- **KSLU Intercollegiate Sports Tournaments: Rules & Regulations** (KSLU/Reg./Sports/2026-27), `docs/RULES & REGULATIONS.md`
- **KSLU allotment of intercollegiate tournaments**, [kslu.karnataka.gov.in/sports](https://kslu.karnataka.gov.in/sports) (screenshot provided)
- **FIVB Official Volleyball Rules 2025–2028**, `docs/FIVB-Volleyball_Rules2025_2028-EN-v05.md` (Rules 6.2, 6.3, 6.4)
- Badminton: [BWF Laws (29 May 2023, v2.1)](https://cob.org/wp-content/uploads/Section-4.1-Laws-of-Badminton-29-May-2023-V2.1.pdf), [BWF Laws PDF](https://system.bwfbadminton.com/documents/folder_1_81/Regulations/Laws/Part%20II%20Section%201A%20-%20Laws%20of%20Badminton%20-%20June%202016%20Revised.pdf), [3×15 system](https://en.wikipedia.org/wiki/Scoring_system_development_of_badminton)
- Table tennis: [Table Tennis England Laws 2023–24 (ITTF Laws)](https://tabletennisengland.co.uk/content/uploads/2024/07/Laws-2023-24-July-24.pdf), [USATT rules](https://usatt.org/rules-of-table-tennis)
- Basketball: [FIBA Official Basketball Rules 2024](https://assets.fiba.basketball/image/upload/documents-corporate-fiba-official-rules-2024-v10.pdf)
- Football: [IFAB Law 10 (2025/26)](https://www.theifab.com/laws/2025-26/determining-the-outcome-of-a-match), [The FA Law 10](https://www.thefa.com/-/media/files/thefaportal/governance-docs/laws-of-the-game/2025-26/law-10---determining-the-outcome-of-a-match.ashx)
- Kabaddi: [NCERT Team Games II](https://sathee.iitk.ac.in/ncert-books/class-10/health-and-physical-education/chapter-07-team-games-and-sports-ii), [WKF rules](https://dsyw.assam.gov.in/sites/default/files/swf_utility_folder/departments/dsyw_medhassu_in_oid_4/menu/document/rulesofkabaddi.pdf), [IKF rules](https://www.kabaddiikf.com/images/new-IKF_Rules.pdf)
- Cricket: [MCC Laws 2017 Code](https://www.lords.org/assets/Uploads/MCC-Laws-of-Cricket-2017-Code-Final-8-May2.pdf), [MCC Law 16](https://www.lords.org/mcc/the-laws/the-result), [ICC Super Over](https://www.icc-cricket.com/news/mens-t20i-match-appendix-f-procedure-for-the-super-over)
- Chess: [FIDE tie-break regulations 2024](https://handbook.fide.com/chapter/TieBreakRegulations082024)
- Throwball: [USA Throwball (TFI standards)](https://media.hometeamsonline.com/photos/htosports/USATHROWBALL/USTA_Rules__09152023.pdf), [SGFI throwball](https://www.sgfi.org.in/Content/FileUpload/PDF/Rules_Throw_New.pdf)
- Tennikoit: [Tennikoit (Wikipedia)](https://en.wikipedia.org/wiki/Tennikoit)
- Athletics: [World Athletics technical information](https://worldathletics.org/about-iaaf/documents/technical-information)
- Yoga: [All India Inter-University yoga rules](https://osgu.ac.in/wp-content/uploads/2021/04/Rules-of-Yoga-Competition-converted.pdf), [SGFI Yogasana](https://sgfi.org.in/documents/SGFI%20Yogasana%20R&%20R.pdf)
