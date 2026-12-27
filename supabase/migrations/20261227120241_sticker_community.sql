-- Apply once to the Supabase project used by the web app.
begin;

create table public.sticker_creators (
  uid uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  username text not null check (username ~ '^[a-zA-Z0-9_]{3,24}$'),
  "usernameLower" text generated always as (lower(username)) stored unique,
  "displayName" text not null check (length(trim("displayName")) between 1 and 50),
  bio text not null default '' check (length(bio) <= 160),
  specialty text not null default 'Meme Maker' check (length(specialty) <= 32),
  "avatarUrl" text not null default '' check (length("avatarUrl") <= 85000 and
    ("avatarUrl" = '' or "avatarUrl" ~ '^https://' or "avatarUrl" ~ '^data:image/(webp|png);base64,[A-Za-z0-9+/=]+$')),
  "followersCount" int not null default 0 check ("followersCount" >= 0),
  "followingCount" int not null default 0 check ("followingCount" >= 0),
  "createdAt" timestamptz not null default now()
);

create table public.sticker_posts (
  id text primary key check (id ~ '^stk_[a-zA-Z0-9_-]{18,100}$'),
  "ownerId" uuid not null default auth.uid() references public.sticker_creators(uid) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 80),
  caption text not null default '' check (length(caption) <= 240),
  tags varchar(24)[] not null default '{}' check (cardinality(tags) <= 5),
  visibility text not null check (visibility in ('public', 'unlisted')),
  "mimeType" text not null check ("mimeType" in ('image/webp','image/png')),
  "originalFormat" text not null check (length("originalFormat") between 1 and 24),
  width int not null check (width between 1 and 4096),
  height int not null check (height between 1 and 4096),
  "previewDataUrl" text not null check (length("previewDataUrl") between 32 and 160000
    and "previewDataUrl" ~ '^data:image/(webp|png);base64,[A-Za-z0-9+/=]+$'),
  "likesCount" int not null default 0 check ("likesCount" >= 0),
  "downloadsCount" int not null default 0 check ("downloadsCount" >= 0),
  "createdAt" timestamptz not null default now()
);
create index sticker_public_posts on public.sticker_posts ("createdAt" desc) where visibility = 'public';
create index sticker_owner_posts on public.sticker_posts ("ownerId", "createdAt" desc);

create table public.sticker_likes (
  "userId" uuid not null default auth.uid() references auth.users(id) on delete cascade,
  "stickerId" text not null references public.sticker_posts(id) on delete cascade,
  primary key ("userId", "stickerId")
);
create index sticker_likes_by_post on public.sticker_likes ("stickerId");

create table public.sticker_follows (
  "followerId" uuid not null default auth.uid() references public.sticker_creators(uid) on delete cascade,
  "creatorId" uuid not null references public.sticker_creators(uid) on delete cascade,
  primary key ("followerId", "creatorId"),
  check ("followerId" <> "creatorId")
);
create index sticker_follows_by_creator on public.sticker_follows ("creatorId");

alter table public.sticker_creators enable row level security;
alter table public.sticker_posts enable row level security;
alter table public.sticker_likes enable row level security;
alter table public.sticker_follows enable row level security;

revoke all on public.sticker_creators, public.sticker_posts, public.sticker_likes, public.sticker_follows from public, anon, authenticated;
grant select on public.sticker_creators, public.sticker_posts to anon, authenticated;
grant insert (username, "displayName", bio, specialty, "avatarUrl"),
  update (username, "displayName", bio, specialty, "avatarUrl") on public.sticker_creators to authenticated;
grant insert (id, title, caption, tags, visibility, "mimeType", "originalFormat", width, height, "previewDataUrl"),
  update (title, caption, tags, visibility), delete on public.sticker_posts to authenticated;
grant select, insert ("stickerId"), delete on public.sticker_likes to authenticated;
grant select, insert ("creatorId"), delete on public.sticker_follows to authenticated;

create policy public_profiles on public.sticker_creators for select using (true);
create policy own_profile on public.sticker_creators for all to authenticated
  using (uid = (select auth.uid())) with check (uid = (select auth.uid()));
create policy public_gallery on public.sticker_posts for select using (visibility = 'public');
create policy own_posts on public.sticker_posts for all to authenticated
  using ("ownerId" = (select auth.uid())) with check ("ownerId" = (select auth.uid()));
create policy own_likes on public.sticker_likes for all to authenticated
  using ("userId" = (select auth.uid())) with check ("userId" = (select auth.uid()));
create policy own_follows on public.sticker_follows for all to authenticated
  using ("followerId" = (select auth.uid())) with check ("followerId" = (select auth.uid()));

-- Link recipients can read one exact unlisted ID. Listing still requires public visibility or ownership.
create function public.sticker_by_id(post_id text) returns setof public.sticker_posts
  language sql stable security definer set search_path = '' as $$
  select * from public.sticker_posts where id = post_id
$$;
revoke all on function public.sticker_by_id(text) from public;
grant execute on function public.sticker_by_id(text) to anon, authenticated;

create function public.record_sticker_download(post_id text) returns void
  language sql security definer set search_path = '' as $$
  update public.sticker_posts set "downloadsCount" = "downloadsCount" + 1
    where id = post_id and (select auth.uid()) is not null
$$;
revoke all on function public.record_sticker_download(text) from public, anon;
grant execute on function public.record_sticker_download(text) to authenticated;

-- Count only successful edge changes. Unique keys make duplicate writes harmless.
create function public.sticker_recount() returns trigger
  language plpgsql security definer set search_path = '' as $$
declare
  delta int := case when tg_op = 'INSERT' then 1 else -1 end;
begin
  if tg_table_name = 'sticker_likes' then
    update public.sticker_posts set "likesCount" = "likesCount" + delta
      where id = coalesce(new."stickerId", old."stickerId");
  else
    update public.sticker_creators set "followingCount" = "followingCount" + delta
      where uid = coalesce(new."followerId", old."followerId");
    update public.sticker_creators set "followersCount" = "followersCount" + delta
      where uid = coalesce(new."creatorId", old."creatorId");
  end if;
  return null;
end
$$;
revoke all on function public.sticker_recount() from public, anon, authenticated;
create trigger update_sticker_likes after insert or delete on public.sticker_likes
  for each row execute function public.sticker_recount();
create trigger update_creator_follows after insert or delete on public.sticker_follows
  for each row execute function public.sticker_recount();

commit;
