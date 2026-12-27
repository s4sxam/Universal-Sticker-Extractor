-- Keep the privileged, narrowly scoped functions out of the exposed API schema.
begin;
create schema if not exists sticker_private;
revoke all on schema sticker_private from public;
grant usage on schema sticker_private to anon, authenticated;

alter function public.sticker_by_id(text) set schema sticker_private;
alter function public.record_sticker_download(text) set schema sticker_private;

create function public.sticker_by_id(post_id text) returns setof public.sticker_posts
  language sql stable security invoker set search_path = '' as $$
  select * from sticker_private.sticker_by_id(post_id)
$$;
revoke all on function public.sticker_by_id(text) from public;
grant execute on function public.sticker_by_id(text) to anon, authenticated;

create function public.record_sticker_download(post_id text) returns void
  language sql security invoker set search_path = '' as $$
  select sticker_private.record_sticker_download(post_id)
$$;
revoke all on function public.record_sticker_download(text) from public, anon;
grant execute on function public.record_sticker_download(text) to authenticated;
commit;
