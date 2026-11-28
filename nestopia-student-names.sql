-- =====================================================================
-- Nestopia: every student has a first name and a last name  (grownest)
-- First and last name, when given, win and build the full name.
-- When only a full name is given, it is split: first word, then the rest.
-- =====================================================================
alter table public.students add column if not exists first_name text;
alter table public.students add column if not exists last_name text;

create or replace function public.students_names() returns trigger
language plpgsql as $$
declare fnm text := trim(coalesce(new.full_name, ''));
begin
  -- first and last name given (new, or changed): they win, and the full name is built from them
  if coalesce(trim(new.first_name), '') <> ''
     and (tg_op = 'INSERT' or new.first_name is distinct from old.first_name or new.last_name is distinct from old.last_name) then
    new.first_name := trim(new.first_name); new.last_name := nullif(trim(coalesce(new.last_name, '')), '');
    new.full_name := trim(new.first_name || coalesce(' ' || new.last_name, ''));
    return new;
  end if;
  -- only the full name given or changed: split it (first word, then the rest)
  if fnm <> '' and (coalesce(trim(new.first_name), '') = '' or (tg_op = 'UPDATE' and new.full_name is distinct from old.full_name)) then
    new.first_name := split_part(fnm, ' ', 1);
    new.last_name := nullif(trim(substr(fnm, length(split_part(fnm, ' ', 1)) + 1)), '');
  end if;
  return new;
end $$;

drop trigger if exists students_names on public.students;
create trigger students_names before insert or update on public.students
  for each row execute function public.students_names();

-- fill in the names for students already in Nestopia
update public.students set first_name = null where first_name is null and coalesce(trim(full_name), '') <> '';
