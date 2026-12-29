-- Dodaje ręcznie nadawany order (1 = złoty, 2 = srebrny, 3 = brązowy) do profilu użytkownika.
-- Wiele osób może posiadać ten sam order ex aequo.
-- Uprawnienia UPDATE na public.users pozostają wyłącznie po stronie zarządu (users_update_admin).

ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS task_medal smallint NULL;

ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_task_medal_check;

ALTER TABLE public.users
  ADD CONSTRAINT users_task_medal_check CHECK (task_medal IS NULL OR task_medal IN (1, 2, 3));
