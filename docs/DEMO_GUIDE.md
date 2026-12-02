# KSLU Sports Portal: Demo Guide (about 20 minutes)

## Before the demo (5 minutes)

1. **Load the demo data** (once):
   ```powershell
   npx tsx scripts/demo-seed.ts
   ```
   This adds 8 clearly marked colleges (**DEMO01–DEMO08**, "Demo Law College, …") with confirmations, proformas, draws and results. Real colleges are not touched.
2. Start the portal with `npm run dev` and open http://localhost:3000.
3. Sign in as admin at **/admin/login**.
4. For the AI part, `GEMINI_API_KEY` must be set in `.env.local`.

**After the demo**, remove everything and restore the event settings:
```powershell
npx tsx scripts/demo-seed.ts --reset
```

### What the demo data contains

| Event | State | What it shows |
|---|---|---|
| **Volleyball – Men** | Not drawn yet | The **live draw**: seeds from last year, debarred college, byes, draw code |
| **Kabaddi – Men** | Quarter-finals done, SF 1 verified, **SF 2 waiting for verification**, a **pending protest** | Verification, the bracket moving, protests, tie-breaks |
| **Football – Men** | Complete. Extra-time win; **final won on penalties 4–3** (an upset) | A finished bracket, places 1–4, points |
| **Basketball – Men** | Complete. Final won after **overtime** | A finished bracket |
| **Cricket – Men** | Draw published, no scores | Cricket rule checks live |
| **Chess – Men** | Swiss rounds 1–2 verified | Adding round 3 and final standings |
| **Cross Country – Men** | Race verified; team scoring (DEMO07 has only 4 finishers and is not ranked) | Ranked events, team scoring |
| **Athletics Inter-Zonal – Men** | 100 m verified | Athletes come from proformas; places set by hand |
| **Master Chart** | Points from Football, Basketball, Cross Country + a **−10 penalty** | Totals, dense rank, CSV, lock |
| Season **2024-25** | Locked, with last year's places | Seeding + locked seasons |
| DEMO08 | **Debarred** for 1 year | KSLU §1.7 sanctions |

Demo points for places are **25 / 15 / 10 / 5**. They are demo values (KSLU has not confirmed the real ones) and `--reset` puts back "pending".

---

## The demo, step by step

### 1. The problem and the portal (1 min)
- **Admin → Dashboard / Participation Tracker:** the 7 demo colleges have submitted their initial confirmation.
- Say it in one line: *"Colleges confirm online, KSLU makes the draws, scores are checked against the official rules, and the Master Chart builds itself."*

### 2. Scores & Results overview (1 min)
- Sidebar → **Scores & Results**. Every event of the season, with confirmed colleges and the draw status.
- Point out the **"pending"** badges: decisions KSLU still has to confirm (e.g. points for places). They never block the work.

### 3. Live knockout draw, KSLU §1.6 (3 min): Volleyball – Men
1. Open **Volleyball – Men**.
2. **Participants:** 7 colleges are ticked. **DEMO08 is shown in red as debarred** and can't be added (§1.7).
3. **Seeds:** prefilled from last season's 1st–4th (2024-25): DEMO03, DEMO01, DEMO05, DEMO02.
4. **Preview:** seed 1 is at the top and seed 2 in the opposite half. The single **bye goes to seed 1**.
5. Click **Re-draw**: the unseeded teams move but the seeds stay. *"Anyone can recreate this draw from the draw code: it's transparent."*
6. Optional: change an unseeded line by hand to follow a physical draw of lots.
7. **Save draw as draft** → **Publish fixtures**. Then click a match's ✏️ edit button: after publishing, a change needs a **reason and an approver**.

### 4. The rules engine (3 min): still in Volleyball
1. Scroll to **Score marking** and open a quarter-final.
2. Type set 1 as **26–23**. A red message says it's impossible: *"Above 25 the set ends as soon as one side leads by 2."*
3. Change it to **25–20**, then set 2 **23–25**, then set 3 **15–12**. ✓ *"won 2–1"*. Now try a 3rd set of **25–20**: blocked, because the deciding set ends at 15.
4. **Submit for verification** → **Verify**. The winner moves into the semi-final straight away (scroll up to the bracket).

### 5. Verification, protests and tie-breaks (4 min): Kabaddi – Men
1. **Semi-Final 2 (DEMO04 vs DEMO01)** shows *Awaiting verification*. Open it → **Verify**. The **Final (DEMO02 vs DEMO01) and the Third-place match (DEMO03 vs DEMO04) fill in automatically**.
2. **Quarter-Final 3 (DEMO04 vs DEMO07)** shows *Under protest*. Open it and scroll to **Protests**: DEMO07 filed 20 minutes after the match, with a fee receipt (KSLU §1.5: within 30 minutes, Rs. 5,000). Click **Record committee decision** → *Rejected* → save. Points for the event were on hold until this decision.
3. Open the **Final** and enter full time **30–30**. The engine says a knockout tie needs **extra time → 5 raids → golden raid** (AKFI). Add extra time **4–2** → ✓. Submit → Verify.
4. Enter the **Third-place match** the same way and verify it. **Final places 1–4 and points appear** at the bottom.

### 6. Corrections can't silently break the bracket (1 min): Football – Men
1. The bracket is complete. **DEMO02 beat top seed DEMO01 in the final on penalties (1–1, 4–3)**, an upset. Final places: DEMO02, DEMO01, DEMO03, DEMO04.
2. Open **Quarter-Final 2 (DEMO03 vs DEMO06)** → **Correct result** → make DEMO06 the winner, type a reason → Submit → **Verify**. It's **refused**, because the semi-final already has a result with the old winner. *"You revoke the later result first; the chart can never be silently wrong."* (Cancel with Send back.)

### 7. Cricket rules (2 min): Cricket – Men
Open **Quarter-Final 2 (DEMO04 vs DEMO06)** and try:
- Overs **19.7** → *"not valid, y must be 0–5"*.
- **11 wickets** → blocked.
- Both teams on the same score → **Super Over required** (KSLU: tie → Super Over or higher run rate).

### 8. Chess Swiss (2 min): Chess – Men
1. Rounds 1–2 are verified. Click **+ Add round 3** and enter these pairings (none repeats an earlier round):
   - DEMO01 vs DEMO04 · DEMO02 vs DEMO07 · DEMO03 vs DEMO05 · DEMO06 **BYE**
2. Try pairing **DEMO01 vs DEMO05** (they met in round 1): the live check says *already played each other*. Change it back.
3. Submit → Verify. In **Event settings** tick **"Results are final"** → Save. Final places come from **Buchholz Cut 1 → Sonneborn-Berger → Direct encounter**, and points follow.

### 9. Ranked events (1 min): Cross Country / Athletics
- **Cross Country – Men:** 35 runners, team score = **top 5 finishers, lowest total wins**. DEMO07 had a runner DNF, so it isn't ranked as a team.
- **Athletics Inter-Zonal – Men → 100 m:** athletes come **only from the colleges' submitted eligibility proformas**, so an unregistered athlete can't be entered. KSLU's method for athletics places is still pending, so set them by hand under **Final places → Set places by hand** (a note is required).

### 10. Master Chart (2 min)
1. **Scores & Results → Master Chart & points.**
2. Totals are **calculated from a ledger, never typed**. Equal totals share a rank (dense rank, like the official chart): **DEMO04 and DEMO07 are both #5**.
3. The **−10 penalty** for DEMO06, with its reason. Add another penalty to show a reason is mandatory.
4. **Excel / CSV** download and **Print**.
5. **Lock season** (super admin): nothing can change. Try editing any score → *"Season is locked"*. **Unlock** again.

### 11. AI assistant (2 min)
Click the ✨ button (bottom right) on any admin page:
- *"Give me today's summary"*
- *"Which events are still not scheduled?"*
- *"Schedule volleyball men at Demo Law College Hubballi from 20 to 22 December"* → a **confirmation card**. Nothing is saved until you click **Confirm**.
- Tap the 🎤 mic and speak; it sends when you stop talking.

---

## Closing line
*"Every number is checked against the KSLU rules, every change is audited, and the Master Chart is always the sum of verified results."*

## If something looks wrong
- **No events / setup message:** `supabase/migrations/0003_scoring.sql` hasn't been run.
- **"Demo data is already loaded":** run `--reset`, then seed again.
- **`--reset` says a season is locked:** unlock it on the Master Chart page first.
- **AI errors:** check `GEMINI_API_KEY`. The free tier allows about 10 requests a minute.
