-- Display campaign counters (src/lib/campaigns, POST /api/partenaires).
--
-- One row per campaign × Casablanca day × placement × creative, holding the
-- day's impressions (banner loaded), viewable impressions (IAB/MRC: 50 % of
-- pixels, 30 % for 242 500 px and larger, on screen for one second) and
-- clicks. Aggregates, not raw events: a 30-day campaign is ~1 200 rows, and
-- nothing about the visitor (IP, user agent, cookie) is stored.
--
-- Safe to run more than once. Run in the Supabase SQL editor before the
-- campaign code is deployed (until then the endpoint logs and drops events).

CREATE TABLE IF NOT EXISTS public.campaign_stats_daily (
  campaign_id  text        NOT NULL,
  day          date        NOT NULL,
  placement    text        NOT NULL,
  creative_id  text        NOT NULL,
  impressions  bigint      NOT NULL DEFAULT 0 CHECK (impressions >= 0),
  viewable     bigint      NOT NULL DEFAULT 0 CHECK (viewable >= 0),
  clicks       bigint      NOT NULL DEFAULT 0 CHECK (clicks >= 0),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, day, placement, creative_id)
);

COMMENT ON TABLE public.campaign_stats_daily IS
  'Daily display-campaign counters, written only through record_campaign_event() by /api/partenaires.';

-- RLS: admins read; nobody writes directly (the function below is the only writer).
ALTER TABLE public.campaign_stats_daily ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read campaign stats" ON public.campaign_stats_daily;
CREATE POLICY "Admins read campaign stats"
  ON public.campaign_stats_daily
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = auth.uid() AND p.role = 'admin'
    )
  );

-- Supabase grants every new table to anon and authenticated by default.
REVOKE ALL ON public.campaign_stats_daily FROM anon, authenticated;
GRANT SELECT ON public.campaign_stats_daily TO authenticated;
GRANT ALL ON public.campaign_stats_daily TO service_role;

-- Adds one event. Concurrent calls for the same row serialise on the
-- primary key (INSERT … ON CONFLICT DO UPDATE), so no increment is lost.
CREATE OR REPLACE FUNCTION public.record_campaign_event(
  p_campaign  text,
  p_day       date,
  p_placement text,
  p_creative  text,
  p_kind      text
) RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF p_kind NOT IN ('impression', 'viewable', 'click') THEN
    RAISE EXCEPTION 'record_campaign_event: unknown kind %', p_kind USING ERRCODE = '22023';
  END IF;

  INSERT INTO public.campaign_stats_daily AS s
    (campaign_id, day, placement, creative_id, impressions, viewable, clicks)
  VALUES (
    p_campaign, p_day, p_placement, p_creative,
    (p_kind = 'impression')::int,
    (p_kind = 'viewable')::int,
    (p_kind = 'click')::int
  )
  ON CONFLICT (campaign_id, day, placement, creative_id) DO UPDATE SET
    impressions = s.impressions + EXCLUDED.impressions,
    viewable    = s.viewable    + EXCLUDED.viewable,
    clicks      = s.clicks      + EXCLUDED.clicks,
    updated_at  = now();
END;
$$;

-- Functions are executable by PUBLIC (and Supabase's anon/authenticated) by default.
REVOKE EXECUTE ON FUNCTION public.record_campaign_event(text, date, text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.record_campaign_event(text, date, text, text, text) TO service_role;
