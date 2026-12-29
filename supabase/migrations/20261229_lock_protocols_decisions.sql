-- Migration: Zamknięty protokół i uchwały chronione w bazie — 2026-12-29
--
-- Dotąd pilnował tego tylko interfejs. Każdy aktywny członek mógł przez API zmienić zamknięty
-- protokół lub usunąć jego PDF, a osoba z zarządu zatwierdzić własną uchwałę.
-- Triggery, a nie RLS: polityka nie porównuje wiersza przed zmianą i po niej.
-- Ograniczenia dotyczą kont aplikacji. SQL Editor (postgres) i service role ich nie mają,
-- dzięki temu działa też ON DELETE SET NULL przy usuwaniu profilu.
-- Migracja nie zmienia danych i można ją uruchomić ponownie.

BEGIN;

-- ─── Protokoły: zamyka zarząd, zamkniętego nie zmienia nikt (usunąć spotkanie może zarząd) ───
CREATE OR REPLACE FUNCTION public.guard_meeting_protocol()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND OLD.protocol_status::text = 'finalized' THEN
    RAISE EXCEPTION 'Protokół jest zamknięty i nie można go zmienić' USING ERRCODE = '42501';
  END IF;
  IF NEW.protocol_status::text = 'finalized' AND NOT public.is_app_admin() THEN
    RAISE EXCEPTION 'Protokół może zamknąć tylko zarząd' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_meeting_protocol() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_meeting_protocol ON public.meeting_protocols;
CREATE TRIGGER guard_meeting_protocol BEFORE INSERT OR UPDATE ON public.meeting_protocols
  FOR EACH ROW EXECUTE FUNCTION public.guard_meeting_protocol();

-- Plik zamkniętego protokołu: RESTRICTIVE zawęża istniejące polityki magazynu, nie zastępuje ich.
-- Po usunięciu spotkania wiersza już nie ma, więc aplikacja może posprzątać plik.
DROP POLICY IF EXISTS finalized_protocol_file_delete ON storage.objects;
CREATE POLICY finalized_protocol_file_delete ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
  USING (bucket_id <> 'adminos-files' OR NOT EXISTS (
    SELECT 1 FROM public.meeting_protocols p WHERE p.protocol_status::text = 'finalized'
      AND right(p.file_url, length(name) + 1) = '/' || name));
DROP POLICY IF EXISTS finalized_protocol_file_update ON storage.objects;
CREATE POLICY finalized_protocol_file_update ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
  USING (bucket_id <> 'adminos-files' OR NOT EXISTS (
    SELECT 1 FROM public.meeting_protocols p WHERE p.protocol_status::text = 'finalized'
      AND right(p.file_url, length(name) + 1) = '/' || name));

-- ─── Uchwały: projekt zgłasza autor, zatwierdza inna osoba, bez zmiany treści ───────────────
CREATE OR REPLACE FUNCTION public.guard_decision()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
DECLARE me uuid;
BEGIN
  IF current_user NOT IN ('anon', 'authenticated') THEN RETURN NEW; END IF;
  me := public.app_user_id();

  IF TG_OP = 'INSERT' THEN
    IF NEW.status IS DISTINCT FROM 'draft' OR NEW.approver_id IS NOT NULL OR NEW.author_id IS DISTINCT FROM me THEN
      RAISE EXCEPTION 'Uchwałę zgłasza się jako własny projekt do zatwierdzenia' USING ERRCODE = '42501';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.status IS DISTINCT FROM 'draft' OR NEW.status IS DISTINCT FROM 'active'
    OR (to_jsonb(NEW) - 'status' - 'approver_id') <> (to_jsonb(OLD) - 'status' - 'approver_id') THEN
    RAISE EXCEPTION 'Projekt uchwały można tylko zatwierdzić, bez zmiany treści' USING ERRCODE = '42501';
  END IF;
  IF me IS NULL OR OLD.author_id = me OR NEW.approver_id IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'Uchwałę zatwierdza inna osoba niż autor' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_decision() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS guard_decision ON public.decisions;
CREATE TRIGGER guard_decision BEFORE INSERT OR UPDATE ON public.decisions
  FOR EACH ROW EXECUTE FUNCTION public.guard_decision();

COMMIT;
