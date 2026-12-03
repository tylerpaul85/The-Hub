-- ==============================================================================
-- APPOINTMENT CHECK-INS (PHASE 2): Full Lifecycle, Audit Trail & 15-Min Scheduler
-- Migration: 20261203010000_appointment_checkins_phase2.sql
-- ==============================================================================

-- 1. Enhance checkin_pending for pause, soft-close with reason, and conversation history retention
ALTER TABLE public.checkin_pending
  ADD COLUMN IF NOT EXISTS paused boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS closed_at timestamptz,
  ADD COLUMN IF NOT EXISTS close_reason text;

-- Replace strict (phone, client_id) unique constraint with partial unique index on open check-ins only
ALTER TABLE public.checkin_pending
  DROP CONSTRAINT IF EXISTS checkin_pending_phone_client_id_key;

DROP INDEX IF EXISTS public.idx_checkin_pending_one_active_per_phone;

CREATE UNIQUE INDEX IF NOT EXISTS idx_checkin_pending_open_phone_client
  ON public.checkin_pending (phone, client_id)
  WHERE closed_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_checkin_pending_one_active_open_per_phone
  ON public.checkin_pending (phone)
  WHERE active = true AND closed_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_checkin_pending_open_list
  ON public.checkin_pending (closed_at, phone, send_after);

-- 2. Enhance checkin_agent_roster with notes, consent_method, and Twilio STOP tracking
ALTER TABLE public.checkin_agent_roster
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS consent_method text NOT NULL DEFAULT 'verbal',
  ADD COLUMN IF NOT EXISTS opted_out_twilio boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS opted_out_at timestamptz;

-- 3. Settings change audit trail (who changed what)
CREATE TABLE IF NOT EXISTS public.checkin_settings_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  changed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  changed_by_email text,
  old_values jsonb NOT NULL,
  new_values jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_checkin_settings_audit_created
  ON public.checkin_settings_audit (created_at DESC);

REVOKE ALL ON TABLE public.checkin_settings_audit FROM PUBLIC, anon;
GRANT SELECT, INSERT ON TABLE public.checkin_settings_audit TO authenticated;
GRANT ALL ON TABLE public.checkin_settings_audit TO service_role;
ALTER TABLE public.checkin_settings_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins view checkin_settings_audit" ON public.checkin_settings_audit;
CREATE POLICY "Admins view checkin_settings_audit"
  ON public.checkin_settings_audit FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Service role full access checkin_settings_audit" ON public.checkin_settings_audit;
CREATE POLICY "Service role full access checkin_settings_audit"
  ON public.checkin_settings_audit FOR ALL TO service_role
  USING (true) WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.trg_audit_checkin_settings_change()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old jsonb;
  v_new jsonb;
  v_email text;
BEGIN
  -- Exclude volatile scan timestamp / updated_at from audit diffs
  v_old := to_jsonb(OLD) - 'last_scan_at' - 'updated_at' - 'updated_by';
  v_new := to_jsonb(NEW) - 'last_scan_at' - 'updated_at' - 'updated_by';

  IF v_old IS DISTINCT FROM v_new THEN
    SELECT email INTO v_email FROM public.profiles WHERE id = coalesce(NEW.updated_by, auth.uid());
    INSERT INTO public.checkin_settings_audit (changed_by, changed_by_email, old_values, new_values)
    VALUES (coalesce(NEW.updated_by, auth.uid()), v_email, v_old, v_new);
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_checkin_settings ON public.checkin_settings;
CREATE TRIGGER trg_audit_checkin_settings
  AFTER UPDATE ON public.checkin_settings
  FOR EACH ROW EXECUTE FUNCTION public.trg_audit_checkin_settings_change();

-- 4. Update cleanup function to also prune old closed checkins after 90 days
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
  v_closed_deleted integer := 0;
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

  DELETE FROM public.checkin_pending
  WHERE closed_at IS NOT NULL AND closed_at < now() - interval '90 days';
  GET DIAGNOSTICS v_closed_deleted = ROW_COUNT;

  RETURN jsonb_build_object(
    'asked_deleted', v_asked_deleted,
    'logs_deleted', v_logs_deleted,
    'messages_deleted', v_messages_deleted,
    'flags_deleted', v_flags_deleted,
    'closed_deleted', v_closed_deleted
  );
END;
$$;

-- 5. 15-minute scheduler dispatcher (replaces hourly scan-only job; runs full runSchedule)
CREATE OR REPLACE FUNCTION public.invoke_checkin_scheduler()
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
    url := 'https://jxymjhmbaqstmrttjdib.supabase.co/functions/v1/checkin-scheduler',
    headers := v_headers,
    body := jsonb_build_object('source', 'cron')
  );
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'invoke_checkin_scheduler failed: %', SQLERRM;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.invoke_checkin_scheduler() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.invoke_checkin_scheduler() TO service_role;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'checkin-scan-sisu-hourly') THEN
    PERFORM cron.unschedule('checkin-scan-sisu-hourly');
  END IF;
  IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'checkin-scheduler-15m') THEN
    PERFORM cron.unschedule('checkin-scheduler-15m');
  END IF;
END $$;

SELECT cron.schedule(
  'checkin-scheduler-15m',
  '*/15 * * * *',
  $cron$ SELECT public.invoke_checkin_scheduler(); $cron$
);
