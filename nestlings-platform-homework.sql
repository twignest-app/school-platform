-- =====================================================================
-- Nestlings homework from ThinkNest platforms  (run in the grownest project)
-- A homework item can carry a Maths Quest task. The child taps "Open Maths Quest"
-- and gets a one-time ticket (2 minutes) signed with the school's link key.
-- =====================================================================
create extension if not exists pgcrypto with schema extensions;

alter table public.nestling_items add column if not exists platform jsonb;

-- the feed now also sends the platform task
CREATE OR REPLACE FUNCTION public.nestlings_feed(p_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare sid text; cid text; sch text; gr text;
begin
  select n.student_id into sid from nestling_sessions n
   where n.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and n.expires_at > now();
  if sid is null then return null; end if;
  select s.class_id::text, s.school_id::text, c.grade_id::text into cid, sch, gr
    from students s left join classes c on c.id::text = s.class_id::text
   where s.id::text = sid and not coalesce(s.archived, false);
  if cid is null then return jsonb_build_object('items', '[]'::jsonb, 'events', '[]'::jsonb); end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'kind', i.kind, 'sub_kind', i.sub_kind, 'title', i.title,
                                                           'body', i.body, 'links', i.links, 'files', i.files, 'on_date', i.on_date,
                                                           'platform', i.platform, 'created_at', i.created_at) order by i.created_at desc)
                       from nestling_items i
                       where i.class_id = cid
                         and (i.kind <> 'event' or i.on_date >= current_date - 1)
                         and (i.kind <> 'homework' or i.on_date is null or i.on_date >= current_date - 21)), '[]'::jsonb),
    'events', public.nestlings_events_for(sch, gr));
end $function$;

-- the child taps "Open Maths Quest": make a one-time ticket
create or replace function public.nestlings_launch(p_token text, p_item uuid)
returns jsonb language plpgsql security definer set search_path to 'public' as $$
declare sid text; st students; it nestling_items; tok text; ref text; payload text;
begin
  select n.student_id into sid from nestling_sessions n
   where n.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex') and n.expires_at > now();
  if sid is null then return jsonb_build_object('error', 'signin'); end if;
  select * into st from students where id::text = sid and not coalesce(archived, false);
  if not found then return jsonb_build_object('error', 'signin'); end if;
  select * into it from nestling_items where id = p_item and class_id = st.class_id::text and platform is not null;
  if not found or coalesce(it.platform ->> 'p', '') <> 'maths_quest' then return jsonb_build_object('error', 'item'); end if;
  select l.token into tok from platform_links l
   where l.school_id = st.school_id::text and l.platform = 'maths_quest' and l.enabled limit 1;
  if coalesce(tok, '') = '' then return jsonb_build_object('error', 'off'); end if;
  ref := trim(coalesce(st.student_number, ''));
  if ref = '' then return jsonb_build_object('error', 'noref'); end if;
  payload := left(encode(extensions.digest(tok, 'sha256'), 'hex'), 16)
          || '.' || encode(convert_to(ref, 'UTF8'), 'hex')
          || '.' || coalesce(it.platform ->> 'task', '')
          || '.' || (extract(epoch from now())::bigint + 120)::text
          || '.' || replace(gen_random_uuid()::text, '-', '');
  return jsonb_build_object('url', 'https://school-mathquest.com/play.html?nest='
          || payload || '.' || encode(extensions.hmac(payload, tok, 'sha256'), 'hex'));
end $$;
