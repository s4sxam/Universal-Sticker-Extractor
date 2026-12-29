-- Staging first. Assign feed_runtime to the server login and feed_reviewer to a reviewer.
begin;
create schema feed_private;
revoke all on schema feed_private from public,anon,authenticated;
alter default privileges in schema feed_private revoke all on tables from public,anon,authenticated;
alter default privileges in schema feed_private revoke execute on functions from public,anon,authenticated;
create role feed_runtime nologin;
create role feed_reviewer nologin;
grant usage on schema public to feed_runtime;
grant usage on schema feed_private to feed_runtime, feed_reviewer;

-- One lock protects the bounded reader document, page receipts and ordered slots.
create table feed_private.reader_state (
  scope text primary key,
  account uuid references auth.users(id) on delete cascade,
  state jsonb not null check(jsonb_typeof(state)='object'),
  touched timestamptz not null default now(),
  check((account is null and scope like 'g:%') or (account is not null and scope='u:'||account::text))
);
create index feed_reader_age on feed_private.reader_state(touched);
alter table feed_private.reader_state enable row level security;
create policy one_reader on feed_private.reader_state to feed_runtime
using (scope=current_setting('feed.owner',true))
with check (scope=current_setting('feed.owner',true));

create table feed_private.reports (
  exposure uuid primary key, media_id text not null, reason text not null check(reason in ('review','unsafe','spam','rights')),
  status text not null default 'pending', reported_at timestamptz not null default now()
);
create table feed_private.reviews (
  post_id text primary key references public.sticker_posts(id) on delete cascade,
  state text not null default 'pending' check(state in ('pending','approved','revoked')),
  proof_ref text, expires_at timestamptz,
  check(state<>'approved' or length(trim(coalesce(proof_ref,'')))>0)
);
create table feed_private.uploads (
  id uuid primary key default gen_random_uuid(), owner_id uuid not null references auth.users(id) on delete cascade,
  object_key text not null unique, detected_type text, size_bytes bigint check(size_bytes>0),
  state text not null default 'quarantine' check(state in ('quarantine','review','approved','removed')),
  submitted_at timestamptz not null default now()
);
create table feed_private.provider_jobs (
  name text primary key, checkpoint jsonb, lease_until timestamptz, next_run timestamptz, failures int not null default 0
);
create table feed_private.item_stats (
  as_of date not null, cohort text not null, canonical_id text not null, exposures int not null,
  useful int not null, hides int not null, errors int not null, primary key(as_of,cohort,canonical_id)
);
create index feed_by_creator on public.sticker_posts("ownerId","createdAt" desc,id desc) where visibility='public';
create index feed_by_time on public.sticker_posts("createdAt" desc,id desc) where visibility='public';

-- A creator cannot approve their own work. Any edit returns an approved post to review.
create function feed_private.require_review() returns trigger language plpgsql security definer
set search_path='' as $$
begin
  insert into feed_private.reviews as r(post_id) values(new.id)
    on conflict(post_id) do update set state='pending', proof_ref=null where r.state<>'revoked';
  return new;
end $$;
create trigger feed_review_post after insert or update of title,caption,tags,visibility,"previewDataUrl" on public.sticker_posts
for each row execute function feed_private.require_review();
insert into feed_private.reviews(post_id) select id from public.sticker_posts;

-- The caller sets this transaction-local scope only after verifying the account on the server.
create policy feed_follow_edges on public.sticker_follows for select to feed_runtime
  using ('u:'||"followerId"::text=current_setting('feed.owner',true));
grant select("followerId","creatorId") on public.sticker_follows to feed_runtime;
grant select on public.sticker_posts,public.sticker_creators to feed_runtime;
create function feed_private.community(viewer uuid, following boolean, ids text[]) returns table(
  id text, "ownerId" uuid, title text, caption text, tags varchar[], visibility text, "createdAt" timestamptz,
  "likesCount" integer,"downloadsCount" integer,"previewDataUrl" text,width integer,height integer,
  "ownerName" text,"ownerUsername" text,"ownerPhoto" text,state text)
language sql stable security invoker set search_path='' as $$
  select p.id,p."ownerId",p.title,p.caption,p.tags,p.visibility,p."createdAt",p."likesCount",p."downloadsCount",
    case when ids is not null then p."previewDataUrl" end,p.width,p.height,c."displayName",c.username,
    case when ids is not null then c."avatarUrl" end,r.state
  from public.sticker_posts p join public.sticker_creators c on c.uid=p."ownerId"
  join feed_private.reviews r on r.post_id=p.id
  where p.visibility='public' and r.state='approved' and (r.expires_at is null or r.expires_at>now())
    and (ids is null or (cardinality(ids)<=40 and p.id=any(ids)))
    and (not following or ('u:'||viewer::text=current_setting('feed.owner',true) and exists
      (select 1 from public.sticker_follows f where f."followerId"=viewer and f."creatorId"=p."ownerId")))
  order by p."createdAt" desc,p.id desc
$$;

-- This maintenance function exposes only a count. It never returns private reader data.
create function feed_private.cleanup() returns integer language plpgsql security definer set search_path='' as $$
declare n int;
begin
  delete from feed_private.reader_state where account is null and touched < now()-interval '24 hours';
  get diagnostics n = row_count;
  update feed_private.reader_state set state=(state - 'profile' - 'openings' - 'views')||
    '{"requests":{},"chains":[],"events":{}}'::jsonb
    where touched<now()-interval '90 days' and (state ? 'profile' or state ? 'views' or state ? 'openings');
  update feed_private.reader_state set state=(state - 'views' - 'openings')||
    '{"requests":{},"chains":[],"events":{}}'::jsonb
    where touched<now()-interval '7 days' and (state ? 'views' or state ? 'openings' or jsonb_array_length(state->'chains')>0);
  update feed_private.reader_state set state=(state - 'openings')||'{"requests":{},"chains":[],"events":{}}'::jsonb
    where touched<now()-interval '24 hours' and (state ? 'openings' or jsonb_array_length(state->'chains')>0);
  return n;
end $$;
revoke all on all tables in schema feed_private from public,anon,authenticated;
revoke all on all functions in schema feed_private from public,anon,authenticated;
grant select,insert,update on feed_private.reader_state to feed_runtime;
grant insert(exposure,media_id,reason) on feed_private.reports to feed_runtime;
grant select(post_id,state,expires_at) on feed_private.reviews to feed_runtime;
grant select,update on feed_private.reviews,feed_private.reports to feed_reviewer;
grant execute on function feed_private.community(uuid,boolean,text[]), feed_private.cleanup() to feed_runtime;
commit;
