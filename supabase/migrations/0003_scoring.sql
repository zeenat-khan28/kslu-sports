-- =============================================================================
-- 0003_scoring.sql: Score marking, rules engine storage, points ledger
-- See docs/SCORING_PRD.md and docs/SPORT_RULES_REFERENCE.md
--
-- Design notes
-- * The rules themselves live in code (src/lib/scoring/profiles.ts) as KSLU
--   defaults. event_formats.rule_overrides / settings hold per-event changes
--   ("may be reduced", "as fixed by organizers") and the items KSLU has not
--   confirmed yet (points, third-place match, etc.). Confirming them later is a
--   data change, never a code change.
-- * Every saved score keeps a snapshot of the rule profile it was checked
--   against (match_scores.rule_profile), so later rule changes never break old
--   results.
-- * Points are a ledger: totals and ranks are always computed (college_totals).
-- * A locked season rejects any change to its fixtures, scores, standings and
--   points (trigger at the bottom).
-- Idempotent: safe to run more than once.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Seasons
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS seasons (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name TEXT UNIQUE NOT NULL,                       -- e.g. '2026-27'
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'locked')),
    starts_on DATE,
    ends_on DATE,
    locked_at TIMESTAMPTZ,
    locked_by UUID,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ---------------------------------------------------------------------------
-- Event formats: one row per event (and sub-competition) per season
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS event_formats (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
    sport_event_id UUID NOT NULL REFERENCES sport_events(id) ON DELETE CASCADE,
    -- Throwball & Tennikoit share one portal event but are scored separately.
    sub_competition TEXT CHECK (sub_competition IN ('throwball', 'tennikoit')),
    sport_kind TEXT NOT NULL CHECK (sport_kind IN (
        'volleyball', 'badminton', 'table_tennis', 'throwball', 'tennikoit', 'basketball',
        'football', 'kabaddi', 'cricket', 'chess', 'athletics', 'cross_country', 'yoga')),
    format TEXT NOT NULL DEFAULT 'knockout' CHECK (format IN ('knockout', 'league', 'league_knockout', 'swiss', 'ranked')),
    -- Deep-merged onto the KSLU default profile in code. '{}' = KSLU defaults.
    rule_overrides JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- third_place_match, earns_points, points {first,second,third,fourth,participation},
    -- sub_competition_points. Missing keys = KSLU defaults / pending confirmation.
    settings JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by UUID,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS event_formats_unique
    ON event_formats (season_id, sport_event_id, COALESCE(sub_competition, ''));

-- ---------------------------------------------------------------------------
-- Fixtures (matches). Knockout brackets link winners to the next match.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS fixtures (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
    event_format_id UUID NOT NULL REFERENCES event_formats(id) ON DELETE CASCADE,
    round_no INT NOT NULL CHECK (round_no >= 1),
    round_name TEXT,                                 -- Preliminary / Quarter-Final / Semi-Final / Final / 3rd place
    match_no INT NOT NULL CHECK (match_no >= 1),
    side_a_college_id UUID REFERENCES colleges(id) ON DELETE SET NULL,
    side_b_college_id UUID REFERENCES colleges(id) ON DELETE SET NULL,
    seed_a INT,
    seed_b INT,
    scheduled_at TIMESTAMPTZ,
    venue TEXT,
    status TEXT NOT NULL DEFAULT 'scheduled'
        CHECK (status IN ('scheduled', 'in_progress', 'completed', 'walkover', 'abandoned', 'bye')),
    winner_side CHAR(1) CHECK (winner_side IN ('A', 'B')),
    next_fixture_id UUID REFERENCES fixtures(id) ON DELETE SET NULL,
    next_slot CHAR(1) CHECK (next_slot IN ('A', 'B')),
    -- Loser goes to the third-place match (semi-finals), when enabled.
    loser_next_fixture_id UUID REFERENCES fixtures(id) ON DELETE SET NULL,
    loser_next_slot CHAR(1) CHECK (loser_next_slot IN ('A', 'B')),
    is_third_place BOOLEAN NOT NULL DEFAULT false,
    published BOOLEAN NOT NULL DEFAULT false,
    -- KSLU 1.6(a)(d): changes after announcement need a reason and approval.
    change_reason TEXT,
    change_approved_by TEXT,
    -- Recorded draw (KSLU 1.6(e): transparent draw of lots) for re-checking.
    draw_seed TEXT,
    created_by UUID,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT fixtures_different_sides CHECK (side_a_college_id IS NULL OR side_b_college_id IS NULL OR side_a_college_id <> side_b_college_id),
    CONSTRAINT fixtures_unique_slot UNIQUE (event_format_id, round_no, match_no)
);
CREATE INDEX IF NOT EXISTS fixtures_event_idx ON fixtures (event_format_id, round_no);

-- ---------------------------------------------------------------------------
-- Score sheets: versioned; draft → submitted → verified → published
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS match_scores (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_format_id UUID NOT NULL REFERENCES event_formats(id) ON DELETE CASCADE,
    -- NULL for ranked events (athletics, cross country, yoga) and chess rounds.
    fixture_id UUID REFERENCES fixtures(id) ON DELETE CASCADE,
    -- Athletics sub-event (e.g. '100m') or chess round number, when relevant.
    sub_event TEXT,
    version INT NOT NULL DEFAULT 1 CHECK (version >= 1),
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'submitted', 'verified', 'published', 'rejected', 'superseded')),
    sheet JSONB NOT NULL,                            -- sport-specific score sheet
    rule_profile JSONB NOT NULL,                     -- snapshot of the rules it was checked with
    validation JSONB NOT NULL DEFAULT '{}'::jsonb,   -- { errors: [], warnings: [] } from the engine
    outcome JSONB,                                   -- engine outcome (winner, summary, detail)
    under_protest BOOLEAN NOT NULL DEFAULT false,
    entered_by UUID,
    submitted_at TIMESTAMPTZ,
    verified_by UUID,
    verified_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ,
    rejection_reason TEXT,
    -- Required when correcting a published result (KSLU: changes need a reason).
    correction_reason TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),
    -- A score with engine errors can never be submitted/verified/published.
    CONSTRAINT match_scores_no_errors CHECK (
        status IN ('draft', 'rejected', 'superseded')
        OR COALESCE(jsonb_array_length(validation -> 'errors'), 0) = 0
    ),
    CONSTRAINT match_scores_rejection_reason CHECK (status <> 'rejected' OR (rejection_reason IS NOT NULL AND btrim(rejection_reason) <> ''))
);
CREATE UNIQUE INDEX IF NOT EXISTS match_scores_version_unique
    ON match_scores (event_format_id, COALESCE(fixture_id::text, ''), COALESCE(sub_event, ''), version);
CREATE INDEX IF NOT EXISTS match_scores_status_idx ON match_scores (status);

-- ---------------------------------------------------------------------------
-- Protests (KSLU 1.5: in writing within 30 minutes, Rs. 5,000 fee)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS protests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    fixture_id UUID REFERENCES fixtures(id) ON DELETE CASCADE,
    match_score_id UUID REFERENCES match_scores(id) ON DELETE SET NULL,
    filed_by_college_id UUID NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
    match_ended_at TIMESTAMPTZ NOT NULL,
    filed_at TIMESTAMPTZ NOT NULL,
    fee_amount NUMERIC(10, 2) NOT NULL DEFAULT 5000,
    fee_receipt_no TEXT NOT NULL,
    grounds TEXT NOT NULL CHECK (btrim(grounds) <> ''),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'upheld', 'rejected')),
    decision TEXT,
    decided_by TEXT,                                 -- KSLU Sports Committee
    decided_at TIMESTAMPTZ,
    created_by UUID,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT protests_within_30_min CHECK (filed_at >= match_ended_at AND filed_at <= match_ended_at + INTERVAL '30 minutes'),
    CONSTRAINT protests_decision CHECK (status = 'pending' OR (decision IS NOT NULL AND btrim(decision) <> ''))
);

-- ---------------------------------------------------------------------------
-- Sanctions (KSLU 1.7: debarment up to 3 years)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS sanctions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    college_id UUID NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
    reason TEXT NOT NULL CHECK (btrim(reason) <> ''),
    from_date DATE NOT NULL,
    to_date DATE NOT NULL,
    decided_by TEXT NOT NULL,                        -- Competent Authority
    created_by UUID,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT sanctions_dates CHECK (to_date >= from_date AND to_date <= from_date + INTERVAL '3 years')
);

-- ---------------------------------------------------------------------------
-- Final places per event (KSLU awards 1st–4th)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS event_standings (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    event_format_id UUID NOT NULL REFERENCES event_formats(id) ON DELETE CASCADE,
    college_id UUID NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
    place INT NOT NULL CHECK (place >= 1),
    source TEXT NOT NULL DEFAULT 'auto' CHECK (source IN ('auto', 'manual')),
    note TEXT,
    published BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT event_standings_unique UNIQUE (event_format_id, college_id),
    CONSTRAINT event_standings_manual_note CHECK (source = 'auto' OR (note IS NOT NULL AND btrim(note) <> ''))
);

-- ---------------------------------------------------------------------------
-- Points ledger (Master Chart). Negative rows = penalties.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS point_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    season_id UUID NOT NULL REFERENCES seasons(id) ON DELETE CASCADE,
    event_format_id UUID REFERENCES event_formats(id) ON DELETE SET NULL,
    college_id UUID NOT NULL REFERENCES colleges(id) ON DELETE CASCADE,
    points NUMERIC(8, 2) NOT NULL,
    place INT,
    source TEXT NOT NULL CHECK (source IN ('auto', 'manual', 'penalty')),
    reason TEXT,
    -- Recalculation keeps history: old rows are superseded, not deleted.
    superseded_at TIMESTAMPTZ,
    created_by UUID,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    CONSTRAINT point_entries_reason CHECK (source = 'auto' OR (reason IS NOT NULL AND btrim(reason) <> '')),
    CONSTRAINT point_entries_penalty_negative CHECK (source <> 'penalty' OR points < 0)
);
CREATE INDEX IF NOT EXISTS point_entries_season_college_idx ON point_entries (season_id, college_id) WHERE superseded_at IS NULL;

-- Master Chart totals: computed, never typed. Dense rank (equal totals share a rank).
CREATE OR REPLACE VIEW college_totals AS
SELECT
    pe.season_id,
    pe.college_id,
    SUM(pe.points) AS total,
    DENSE_RANK() OVER (PARTITION BY pe.season_id ORDER BY SUM(pe.points) DESC) AS rank
FROM point_entries pe
WHERE pe.superseded_at IS NULL
GROUP BY pe.season_id, pe.college_id;

-- ---------------------------------------------------------------------------
-- updated_at triggers (function from 0000_init_schema.sql)
-- ---------------------------------------------------------------------------
DROP TRIGGER IF EXISTS update_event_formats_modtime ON event_formats;
CREATE TRIGGER update_event_formats_modtime BEFORE UPDATE ON event_formats FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();
DROP TRIGGER IF EXISTS update_fixtures_modtime ON fixtures;
CREATE TRIGGER update_fixtures_modtime BEFORE UPDATE ON fixtures FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();
DROP TRIGGER IF EXISTS update_match_scores_modtime ON match_scores;
CREATE TRIGGER update_match_scores_modtime BEFORE UPDATE ON match_scores FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

-- ---------------------------------------------------------------------------
-- Locked seasons: no changes to fixtures, scores, standings or points
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION enforce_season_unlocked() RETURNS TRIGGER AS $$
DECLARE
    v_row RECORD;
    v_season UUID;
    v_status TEXT;
BEGIN
    IF TG_OP = 'DELETE' THEN
        v_row := OLD;
    ELSE
        v_row := NEW;
    END IF;
    IF TG_TABLE_NAME IN ('fixtures', 'point_entries') THEN
        v_season := v_row.season_id;
    ELSIF TG_TABLE_NAME = 'event_formats' THEN
        v_season := v_row.season_id;
    ELSE
        SELECT ef.season_id INTO v_season FROM event_formats ef WHERE ef.id = v_row.event_format_id;
    END IF;

    SELECT status INTO v_status FROM seasons WHERE id = v_season;
    IF v_status = 'locked' THEN
        RAISE EXCEPTION 'Season is locked: % on % is not allowed. A super admin must unlock the season first.', TG_OP, TG_TABLE_NAME
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN v_row;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE t TEXT;
BEGIN
    FOREACH t IN ARRAY ARRAY['event_formats', 'fixtures', 'match_scores', 'event_standings', 'point_entries'] LOOP
        EXECUTE format('DROP TRIGGER IF EXISTS tr_season_unlocked ON %I', t);
        EXECUTE format('CREATE TRIGGER tr_season_unlocked BEFORE INSERT OR UPDATE OR DELETE ON %I FOR EACH ROW EXECUTE FUNCTION enforce_season_unlocked()', t);
    END LOOP;
END $$;

-- ---------------------------------------------------------------------------
-- Row Level Security
-- Admins: everything. Logged-in users: published results only.
-- (Public/anonymous access to results is pending a KSLU decision; add a policy
--  for the anon role when approved.)
-- ---------------------------------------------------------------------------
ALTER TABLE seasons ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_formats ENABLE ROW LEVEL SECURITY;
ALTER TABLE fixtures ENABLE ROW LEVEL SECURITY;
ALTER TABLE match_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE protests ENABLE ROW LEVEL SECURITY;
ALTER TABLE sanctions ENABLE ROW LEVEL SECURITY;
ALTER TABLE event_standings ENABLE ROW LEVEL SECURITY;
ALTER TABLE point_entries ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS admin_all_seasons ON seasons;
CREATE POLICY admin_all_seasons ON seasons FOR ALL USING (is_admin());
DROP POLICY IF EXISTS admin_all_event_formats ON event_formats;
CREATE POLICY admin_all_event_formats ON event_formats FOR ALL USING (is_admin());
DROP POLICY IF EXISTS admin_all_fixtures ON fixtures;
CREATE POLICY admin_all_fixtures ON fixtures FOR ALL USING (is_admin());
DROP POLICY IF EXISTS admin_all_match_scores ON match_scores;
CREATE POLICY admin_all_match_scores ON match_scores FOR ALL USING (is_admin());
DROP POLICY IF EXISTS admin_all_protests ON protests;
CREATE POLICY admin_all_protests ON protests FOR ALL USING (is_admin());
DROP POLICY IF EXISTS admin_all_sanctions ON sanctions;
CREATE POLICY admin_all_sanctions ON sanctions FOR ALL USING (is_admin());
DROP POLICY IF EXISTS admin_all_event_standings ON event_standings;
CREATE POLICY admin_all_event_standings ON event_standings FOR ALL USING (is_admin());
DROP POLICY IF EXISTS admin_all_point_entries ON point_entries;
CREATE POLICY admin_all_point_entries ON point_entries FOR ALL USING (is_admin());

DROP POLICY IF EXISTS auth_read_seasons ON seasons;
CREATE POLICY auth_read_seasons ON seasons FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS auth_read_event_formats ON event_formats;
CREATE POLICY auth_read_event_formats ON event_formats FOR SELECT USING (auth.uid() IS NOT NULL);
DROP POLICY IF EXISTS auth_read_fixtures ON fixtures;
CREATE POLICY auth_read_fixtures ON fixtures FOR SELECT USING (auth.uid() IS NOT NULL AND published);
DROP POLICY IF EXISTS auth_read_match_scores ON match_scores;
CREATE POLICY auth_read_match_scores ON match_scores FOR SELECT USING (auth.uid() IS NOT NULL AND status = 'published');
DROP POLICY IF EXISTS auth_read_event_standings ON event_standings;
CREATE POLICY auth_read_event_standings ON event_standings FOR SELECT USING (auth.uid() IS NOT NULL AND published);
DROP POLICY IF EXISTS college_read_own_protests ON protests;
CREATE POLICY college_read_own_protests ON protests FOR SELECT USING (belongs_to_college(filed_by_college_id));
DROP POLICY IF EXISTS college_read_own_sanctions ON sanctions;
CREATE POLICY college_read_own_sanctions ON sanctions FOR SELECT USING (belongs_to_college(college_id));
-- point_entries: admins only until the Master Chart is published (pending KSLU points).

-- ---------------------------------------------------------------------------
-- Seed: current season from app_settings.academic_year, and one event_format
-- per active event (two for Throwball & Tennikoit). Defaults come from code.
-- ---------------------------------------------------------------------------
INSERT INTO seasons (name, status)
SELECT COALESCE((SELECT value #>> '{}' FROM app_settings WHERE key = 'academic_year'), '2026-27'), 'active'
ON CONFLICT (name) DO NOTHING;

INSERT INTO event_formats (season_id, sport_event_id, sub_competition, sport_kind, format)
SELECT s.id, e.id, sub.sub, sub.kind,
       CASE
           WHEN sub.kind = 'chess' THEN 'swiss'
           WHEN sub.kind IN ('athletics', 'cross_country', 'yoga') THEN 'ranked'
           ELSE 'knockout'
       END
FROM seasons s
CROSS JOIN sport_events e
CROSS JOIN LATERAL (
    SELECT * FROM (VALUES
        ('VOLLEYBALL-', NULL::text, 'volleyball'),
        ('BADMINTON-', NULL, 'badminton'),
        ('TT-', NULL, 'table_tennis'),
        ('BASKETBALL-', NULL, 'basketball'),
        ('FOOTBALL-', NULL, 'football'),
        ('KABADDI-', NULL, 'kabaddi'),
        ('CRICKET-', NULL, 'cricket'),
        ('CHESS-', NULL, 'chess'),
        ('CC-', NULL, 'cross_country'),
        ('YOGA-', NULL, 'yoga'),
        ('ATH-', NULL, 'athletics'),
        ('THROWBALL-', 'throwball', 'throwball'),
        ('THROWBALL-', 'tennikoit', 'tennikoit')
    ) AS m(prefix, sub, kind)
    WHERE e.code LIKE m.prefix || '%'
) AS sub
WHERE s.name = COALESCE((SELECT value #>> '{}' FROM app_settings WHERE key = 'academic_year'), '2026-27')
  AND e.is_active = true
ON CONFLICT DO NOTHING;
