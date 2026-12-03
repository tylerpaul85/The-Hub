-- ==============================================================================
-- APPOINTMENT CHECK-INS (PHASE 1): Database Schema, Admin-Only RLS & pg_cron
-- Migration: 20261203000000_appointment_checkins_phase1.sql
-- ==============================================================================
-- Replaces Cloudflare KV + D1 + Google Sheet roster with Supabase tables:
--   1. public.checkin_settings         (single-row runtime config, defaults to dry run)
--   2. public.checkin_agent_roster     (1:1 admin-only satellite linked to toolbox_agents)
--   3. public.checkin_pending          (normalized open check-ins queue per phone/client)
--   4. public.checkin_messages         (outbound/inbound SMS + AI reply reader audit log)
--   5. public.checkin_asked_clients    (60-day dedupe, replaces KV asked:<client_id>)
--   6. public.checkin_optout_notices   (permanent first-text opt-out notice tracking)
--   7. public.checkin_flags            (not_mine flags with admin resolution workflow)
--   8. public.checkin_log              (90-day activity log, replaces KV log:*)
--   9. public.checkin_reports          (last_scan, roster_sync, fub_appts_cache)
--
-- Security:
--   ALL tables enforce strict admin-only RLS via public.has_role(auth.uid(), 'admin').
--   Personal cell numbers and SMS consent are NEVER exposed to non-admin roles.
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net WITH SCHEMA extensions;

-- ------------------------------------------------------------------------------
-- 1. checkin_settings (single-row config)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.checkin_settings (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  watcher_mode text NOT NULL DEFAULT 'dry' CHECK (watcher_mode IN ('off', 'dry', 'live')),
  allowed_client_ids text NOT NULL DEFAULT '6873942',
  sisu_team_id integer NOT NULL DEFAULT 1200,
  sisu_admin_agent_id integer NOT NULL DEFAULT 6301,
  agent_aliases text NOT NULL DEFAULT '265708:268140',
  checkin_after_days integer NOT NULL DEFAULT 0 CHECK (checkin_after_days >= 0),
  checkin_max_age_days integer NOT NULL DEFAULT 60 CHECK (checkin_max_age_days >= 1),
  scan_start_hour integer NOT NULL DEFAULT 8 CHECK (scan_start_hour BETWEEN 0 AND 23),
  evening_hour integer NOT NULL DEFAULT 18 CHECK (evening_hour BETWEEN 0 AND 23),
  send_end_hour integer NOT NULL DEFAULT 20 CHECK (send_end_hour BETWEEN 1 AND 24),
  max_sends_per_run integer NOT NULL DEFAULT 25 CHECK (max_sends_per_run >= 1),
  min_confidence numeric NOT NULL DEFAULT 0.75 CHECK (min_confidence >= 0 AND min_confidence <= 1),
  sign_followup_days integer NOT NULL DEFAULT 1 CHECK (sign_followup_days >= 1),
  resched_followup_days integer NOT NULL DEFAULT 7 CHECK (resched_followup_days >= 1),
  max_followups integer NOT NULL DEFAULT 3 CHECK (max_followups >= 1),
  claude_model text NOT NULL DEFAULT 'claude-sonnet-5-5',
  tz_name text NOT NULL DEFAULT 'America/Chicago',
  last_scan_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.checkin_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TRIGGER trg_checkin_settings_updated_at
  BEFORE UPDATE ON public.checkin_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 2. checkin_agent_roster (1:1 admin-only satellite for toolbox_agents)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.checkin_agent_roster (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  toolbox_agent_id uuid NOT NULL UNIQUE REFERENCES public.toolbox_agents(id) ON DELETE CASCADE,
  personal_cell text,
  sms_consent boolean NOT NULL DEFAULT false,
  consent_date date,
  consent_collected_by text,
  sisu_agent_id text,
  sisu_agent_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_checkin_agent_roster_sisu_id
  ON public.checkin_agent_roster (sisu_agent_id);

CREATE TRIGGER trg_checkin_agent_roster_updated_at
  BEFORE UPDATE ON public.checkin_agent_roster
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 3. checkin_pending (open check-ins queue per phone + SISU client_id)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.checkin_pending (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL,
  client_id text NOT NULL,
  client_name text NOT NULL,
  agent_id text NOT NULL,
  agent_first_name text NOT NULL DEFAULT '',
  appt_date text NOT NULL DEFAULT 'unknown',
  appt_label text NOT NULL DEFAULT '',
  appt_set text NOT NULL DEFAULT '',
  fub_match text NOT NULL DEFAULT 'none',
  appt_type text NOT NULL DEFAULT '',
  lead_source text NOT NULL DEFAULT '',
  client_type text NOT NULL DEFAULT '',
  stage text CHECK (stage IS NULL OR stage IN ('ask_signed', 'sign_followup', 'resched_followup')),
  met_date text,
  known_met boolean NOT NULL DEFAULT false,
  active boolean NOT NULL DEFAULT false,
  followups integer NOT NULL DEFAULT 0,
  sent_count integer NOT NULL DEFAULT 0,
  send_after timestamptz NOT NULL DEFAULT now(),
  last_sent_at timestamptz,
  last_touch timestamptz,
  history jsonb NOT NULL DEFAULT '[]'::jsonb,
  send_error text,
  source text NOT NULL DEFAULT 'watcher' CHECK (source IN ('watcher', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (phone, client_id)
);

-- At most one active conversation per agent phone at a time
CREATE UNIQUE INDEX IF NOT EXISTS idx_checkin_pending_one_active_per_phone
  ON public.checkin_pending (phone)
  WHERE active = true;

CREATE INDEX IF NOT EXISTS idx_checkin_pending_phone_send_after
  ON public.checkin_pending (phone, send_after);

CREATE INDEX IF NOT EXISTS idx_checkin_pending_client_id
  ON public.checkin_pending (client_id);

CREATE TRIGGER trg_checkin_pending_updated_at
  BEFORE UPDATE ON public.checkin_pending
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 4. checkin_messages (outbound & inbound SMS + AI reply reader history)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.checkin_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  checkin_id uuid REFERENCES public.checkin_pending(id) ON DELETE SET NULL,
  client_id text,
  phone_last4 text,
  direction text NOT NULL CHECK (direction IN ('outbound', 'inbound')),
  body text NOT NULL,
  stage text,
  twilio_sid text,
  parsed_json jsonb,
  sisu_result jsonb,
  dry_run boolean NOT NULL DEFAULT false,
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_checkin_messages_created_at
  ON public.checkin_messages (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_checkin_messages_client_id
  ON public.checkin_messages (client_id);

-- ------------------------------------------------------------------------------
-- 5. checkin_asked_clients (60-day dedupe, replaces KV asked:<client_id>)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.checkin_asked_clients (
  client_id text PRIMARY KEY,
  asked_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '60 days')
);

CREATE INDEX IF NOT EXISTS idx_checkin_asked_clients_expires
  ON public.checkin_asked_clients (expires_at);

-- ------------------------------------------------------------------------------
-- 6. checkin_optout_notices (permanent first-text opt-out tracking)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.checkin_optout_notices (
  phone text PRIMARY KEY,
  sent_at timestamptz NOT NULL DEFAULT now()
);

-- ------------------------------------------------------------------------------
-- 7. checkin_flags (not_mine flags from agents)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.checkin_flags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id text NOT NULL UNIQUE,
  client_name text NOT NULL,
  sisu_agent_id text,
  agent_first_name text,
  phone_last4 text,
  reason text NOT NULL DEFAULT 'agent says not their client',
  agent_reply text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolved_at timestamptz,
  resolved_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_checkin_flags_status_created
  ON public.checkin_flags (status, created_at DESC);

-- ------------------------------------------------------------------------------
-- 8. checkin_log (90-day activity log, replaces KV log:*)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.checkin_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  action text NOT NULL,
  client_id text,
  phone_last4 text,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_checkin_log_created_at
  ON public.checkin_log (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_checkin_log_action
  ON public.checkin_log (action);

-- ------------------------------------------------------------------------------
-- 9. checkin_reports (last_scan, roster_sync, fub_appts_cache)
-- ------------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.checkin_reports (
  report_key text PRIMARY KEY,
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TRIGGER trg_checkin_reports_updated_at
  BEFORE UPDATE ON public.checkin_reports
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------------------------
-- 10. STRICT ADMIN-ONLY RLS ON ALL CHECK-IN TABLES
-- ------------------------------------------------------------------------------
DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'checkin_settings',
    'checkin_agent_roster',
    'checkin_pending',
    'checkin_messages',
    'checkin_asked_clients',
    'checkin_optout_notices',
    'checkin_flags',
    'checkin_log',
    'checkin_reports'
  ]
  LOOP
    EXECUTE format('REVOKE ALL ON TABLE public.%I FROM PUBLIC, anon;', tbl);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.%I TO authenticated;', tbl);
    EXECUTE format('GRANT ALL ON TABLE public.%I TO service_role;', tbl);
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY;', tbl);

    EXECUTE format('DROP POLICY IF EXISTS "Admins manage %s" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "Admins manage %s" ON public.%I FOR ALL TO authenticated ' ||
      'USING (public.has_role(auth.uid(), ''admin'')) ' ||
      'WITH CHECK (public.has_role(auth.uid(), ''admin''));',
      tbl, tbl
    );

    EXECUTE format('DROP POLICY IF EXISTS "Service role full access %s" ON public.%I;', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY "Service role full access %s" ON public.%I FOR ALL TO service_role ' ||
      'USING (true) WITH CHECK (true);',
      tbl, tbl
    );
  END LOOP;
END $$;

-- ------------------------------------------------------------------------------
-- 11. 90-DAY LOG / 60-DAY ASKED CLEANUP FUNCTION + DAILY PG_CRON
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cleanup_checkin_records()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_asked_deleted integer := 0;
  v_logs_deleted integer := 0;
  v_messages_deleted integer := 0;
  v_flags_deleted integer := 0;
BEGIN
  DELETE FROM public.checkin_asked_clients WHERE expires_at < now();
  GET DIAGNOSTICS v_asked_deleted = ROW_COUNT;

  DELETE FROM public.checkin_log WHERE created_at < now() - interval '90 days';
  GET DIAGNOSTICS v_logs_deleted = ROW_COUNT;

  DELETE FROM public.checkin_messages WHERE created_at < now() - interval '90 days';
  GET DIAGNOSTICS v_messages_deleted = ROW_COUNT;

  DELETE FROM public.checkin_flags
  WHERE status = 'resolved' AND created_at < now() - interval '90 days';
  GET DIAGNOSTICS v_flags_deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'asked_deleted', v_asked_deleted,
    'logs_deleted', v_logs_deleted,
    'messages_deleted', v_messages_deleted,
    'flags_deleted', v_flags_deleted
  );
END;
$$;

REVOKE EXECUTE ON FUNCTION public.cleanup_checkin_records() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cleanup_checkin_records() TO service_role;

-- ------------------------------------------------------------------------------
-- 12. HOURLY SISU SCAN DISPATCHER (pg_cron -> pg_net -> checkin-scan-sisu)
-- Runs every hour at :00; the Edge Function enforces 8 AM - 8 PM America/Chicago
-- so Daylight Saving Time transitions are handled automatically.
-- ------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.invoke_checkin_scan_sisu()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_cron_secret text := NULL;
  v_service_key text := NULL;
  v_headers jsonb := jsonb_build_object('Content-Type', 'application/json');
BEGIN
  -- Attempt to read secret from Supabase Vault if configured
  BEGIN
    SELECT decrypted_secret INTO v_cron_secret
    FROM vault.decrypted_secrets
    WHERE name = 'checkin_cron_secret'
    LIMIT 1;
  EXCEPTION WHEN OTHERS THEN
    v_cron_secret := NULL;
  END;

  IF v_cron_secret IS NULL OR v_cron_secret = '' THEN
    BEGIN
      SELECT decrypted_secret INTO v_service_key
      FROM vault.decrypted_secrets
      WHERE name = 'service_role_key'
      LIMIT 1;
    EXCEPTION WHEN OTHERS THEN
      v_service_key := NULL;
    END;
  END IF;

  IF v_cron_secret IS NOT NULL AND v_cron_secret <> '' THEN
    v_headers := v_headers || jsonb_build_object('x-cron-secret', v_cron_secret);
  ELSE
    v_service_key := coalesce(
      nullif(v_service_key, ''),
      nullif(current_setting('app.settings.service_role_key', true), ''),
      ''
    );
    IF v_service_key <> '' THEN
      v_headers := v_headers || jsonb_build_object('Authorization', 'Bearer ' || v_service_key);
    END IF;
  END IF;

  PERFORM net.http_post(
    url := 'https://jxymjhmbaqstmrttjdib.supabase.co/functions/v1/checkin-scan-sisu',
    headers := v_headers,
    body := jsonb_build_object('source', 'cron')
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'invoke_checkin_scan_sisu failed: %', SQLERRM;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.invoke_checkin_scan_sisu() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invoke_checkin_scan_sisu() TO service_role;

-- Schedule daily cleanup (3:15 AM UTC) and hourly scan (at :00 every hour; Edge Function checks 8 AM - 8 PM Central)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'checkin-cleanup-daily') THEN
    PERFORM cron.unschedule('checkin-cleanup-daily');
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'checkin-scan-sisu-hourly') THEN
    PERFORM cron.unschedule('checkin-scan-sisu-hourly');
  END IF;
END $$;

SELECT cron.schedule(
  'checkin-cleanup-daily',
  '15 3 * * *',
  $cron$ SELECT public.cleanup_checkin_records(); $cron$
);

SELECT cron.schedule(
  'checkin-scan-sisu-hourly',
  '0 * * * *',
  $cron$ SELECT public.invoke_checkin_scan_sisu(); $cron$
);
