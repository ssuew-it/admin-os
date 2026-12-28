-- Migration: Usuwanie spotkań przez zarząd — 2026-12-28
--
-- 20261006_enforce_rls_cleanup.sql celowo nie dawała nikomu prawa usuwania spotkań.
-- Zakładka Spotkania ma teraz przycisk „Usuń spotkanie” dla zarządu (admin, superadmin).
-- Bez tej polityki DELETE usuwa 0 wierszy, a aplikacja zgłasza błąd.
-- Migracja nie zmienia danych i można ją uruchomić ponownie.

BEGIN;

DROP POLICY IF EXISTS meeting_protocols_delete_admin ON public.meeting_protocols;
CREATE POLICY meeting_protocols_delete_admin ON public.meeting_protocols FOR DELETE TO authenticated
  USING ((SELECT public.is_app_admin()));

COMMIT;
