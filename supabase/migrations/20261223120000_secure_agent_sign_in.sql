-- Agent Tools sign-in goes through Google, verified by the server.
-- Existing email and password logins (seller_login) keep working.
--
-- Deploy the matching app version BEFORE running this.

BEGIN;

-- 1. New accounts are created by the server only.
REVOKE EXECUTE ON FUNCTION public.seller_signup(text, text, text, text)
  FROM PUBLIC, anon, authenticated;

-- 2. Account and session rows are written only by the server and the login functions.
REVOKE INSERT, UPDATE, DELETE ON public.seller_proceeds_accounts FROM anon, authenticated;
REVOKE ALL ON public.seller_sessions FROM anon, authenticated;

-- 3. Start fresh sessions. This signs every agent out once. Net sheets and
--    accounts are not touched.
DELETE FROM public.seller_sessions;

COMMIT;
