-- =====================================================================
-- Nestlings homework: add Nestory  (run in the grownest project,
-- after nestlings-science-homework.sql)
-- =====================================================================
create or replace function public.nestlings_launch(p_token text, p_item uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare sid text; st students; it nestling_items; plat text; tok text; ref text; payload text; base text;
begin
  select n.student_id into sid from nestling_sessions n
   where n.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and n.expires_at > now();
  if sid is null then return jsonb_build_object('error', 'signin'); end if;
  select * into st from students where id::text = sid and not coalesce(archived, false);
  if not found then return jsonb_build_object('error', 'signin'); end if;
  select * into it from nestling_items where id = p_item and class_id = st.class_id::text and platform is not null;
  if not found then return jsonb_build_object('error', 'item'); end if;
  plat := coalesce(it.platform ->> 'p', '');
  base := case plat when 'maths_quest'   then 'https://school-mathquest.com/play.html?nest='
                    when 'science_quest' then 'https://science.thinknest.education/nest.html?nest='
                    when 'nestory'       then 'https://nestory.thinknest.education/nest.html?nest=' end;
  if base is null then return jsonb_build_object('error', 'item'); end if;
  select l.token into tok from platform_links l
   where l.school_id = st.school_id::text and l.platform = plat and l.enabled limit 1;
  if coalesce(tok, '') = '' then return jsonb_build_object('error', 'off'); end if;
  ref := trim(coalesce(st.student_number, ''));
  if ref = '' then return jsonb_build_object('error', 'noref'); end if;
  payload := left(encode(extensions.digest(tok, 'sha256'), 'hex'), 16)
          || '.' || encode(convert_to(ref, 'UTF8'), 'hex')
          || '.' || coalesce(it.platform ->> 'task', '')
          || '.' || (extract(epoch from now())::bigint + 120)::text
          || '.' || replace(gen_random_uuid()::text, '-', '');
  return jsonb_build_object('url', base || payload || '.' || encode(extensions.hmac(payload, tok, 'sha256'), 'hex'));
end $$;
