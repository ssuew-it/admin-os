-- Migration: Limit zgłoszeń z publicznego formularza — 2026-12-29
--
-- Licznik w bazie, bo instancje serwera nie dzielą pamięci. Kluczem jest skrót HMAC
-- (lib/rate-limit.ts), nie adres IP ani e-mail. Wpisy starsze niż doba są usuwane.
-- Bez tej migracji formularz działa, ale bez limitu. Można ją uruchomić ponownie.

BEGIN;

CREATE TABLE IF NOT EXISTS public.rate_limits (
  key text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL DEFAULT 1,
  PRIMARY KEY (key, window_start)
);
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY; -- bez polityk: niedostępna dla kont aplikacji
REVOKE ALL ON public.rate_limits FROM PUBLIC, anon, authenticated;

/* Zlicza próbę i odpowiada, czy mieści się w limicie. Zapis atomowy, także przy równoległych żądaniach. */
CREATE OR REPLACE FUNCTION public.take_rate_limit(p_key text, p_limit integer, p_window_seconds integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE n integer;
BEGIN
  DELETE FROM public.rate_limits WHERE window_start < now() - interval '1 day';
  INSERT INTO public.rate_limits AS r (key, window_start)
    VALUES (p_key, to_timestamp(floor(extract(epoch FROM now()) / p_window_seconds) * p_window_seconds))
    ON CONFLICT (key, window_start) DO UPDATE SET hits = r.hits + 1
    RETURNING r.hits INTO n;
  RETURN n <= p_limit;
END $$;
REVOKE ALL ON FUNCTION public.take_rate_limit(text, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.take_rate_limit(text, integer, integer) TO service_role;

COMMIT;
