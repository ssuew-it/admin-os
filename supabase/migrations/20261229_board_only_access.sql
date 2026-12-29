-- Migration: Klauzula „Tylko Zarząd” i Tablica Zarządu egzekwowane w bazie — 2026-12-29
--
-- Dotąd sprawy board_only i zadania is_zarzad były ukryte tylko w interfejsie: każdy aktywny
-- członek mógł je odczytać przez API. Po migracji widzi je zarząd oraz osoba prowadząca.
-- Komentarze: widoczne tylko przy widocznej sprawie; zmienia i usuwa je autor lub zarząd.
-- Migracja nie zmienia danych i można ją uruchomić ponownie.

BEGIN;

DROP POLICY IF EXISTS cases_select_members ON public.cases;
CREATE POLICY cases_select_members ON public.cases FOR SELECT TO authenticated
  USING ((SELECT public.is_active_member()) AND (
    confidentiality_level::text IS DISTINCT FROM 'board_only'
    OR (SELECT public.is_app_admin()) OR owner_id = (SELECT public.app_user_id())));

DROP POLICY IF EXISTS tasks_members ON public.tasks;
CREATE POLICY tasks_members ON public.tasks FOR ALL TO authenticated
  USING ((SELECT public.is_active_member()) AND (
    is_zarzad IS NOT TRUE OR (SELECT public.is_app_admin()) OR owner_id = (SELECT public.app_user_id())))
  WITH CHECK ((SELECT public.is_active_member()) AND (
    is_zarzad IS NOT TRUE OR (SELECT public.is_app_admin()) OR owner_id = (SELECT public.app_user_id())));

-- Podzapytanie do cases podlega RLS pytającego, więc ukryta sprawa ukrywa też komentarze
DROP POLICY IF EXISTS case_comments_members ON public.case_comments;
DROP POLICY IF EXISTS case_comments_select ON public.case_comments;
DROP POLICY IF EXISTS case_comments_insert ON public.case_comments;
DROP POLICY IF EXISTS case_comments_update ON public.case_comments;
DROP POLICY IF EXISTS case_comments_delete ON public.case_comments;
CREATE POLICY case_comments_select ON public.case_comments FOR SELECT TO authenticated
  USING ((SELECT public.is_active_member()) AND EXISTS (SELECT 1 FROM public.cases c WHERE c.id = case_id));
CREATE POLICY case_comments_insert ON public.case_comments FOR INSERT TO authenticated
  WITH CHECK ((SELECT public.is_active_member()) AND user_id = (SELECT public.app_user_id())
    AND EXISTS (SELECT 1 FROM public.cases c WHERE c.id = case_id));
CREATE POLICY case_comments_update ON public.case_comments FOR UPDATE TO authenticated
  USING ((SELECT public.is_active_member()) AND (user_id = (SELECT public.app_user_id()) OR (SELECT public.is_app_admin())))
  WITH CHECK ((SELECT public.is_active_member()) AND (user_id = (SELECT public.app_user_id()) OR (SELECT public.is_app_admin())));
CREATE POLICY case_comments_delete ON public.case_comments FOR DELETE TO authenticated
  USING ((SELECT public.is_active_member()) AND (user_id = (SELECT public.app_user_id()) OR (SELECT public.is_app_admin())));

COMMIT;
