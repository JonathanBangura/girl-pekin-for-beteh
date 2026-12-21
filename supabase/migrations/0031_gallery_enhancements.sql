-- Task 7.08: additive gallery metadata. Apply to staging first.
-- Existing images remain published; no records are deleted or rewritten.
begin;

alter table public.gallery_items
  add column album_name text,
  add column album_kind text not null default 'other',
  add column activity_year integer,
  add column is_featured boolean not null default false,
  add constraint gallery_items_album_name_check
    check (album_name is null or (album_name = btrim(album_name) and char_length(album_name) between 1 and 120)),
  add constraint gallery_items_album_kind_check
    check (album_kind in ('event', 'programme', 'other')),
  add constraint gallery_items_activity_year_check
    check (activity_year is null or activity_year between 1900 and 2200);

-- Metadata is public only on rows allowed by the existing gallery RLS policy.
grant select (album_name, album_kind, activity_year, is_featured)
  on public.gallery_items to anon, authenticated;

create index gallery_items_home_highlights_idx
  on public.gallery_items (is_featured desc, published_at desc nulls last, sort_order, id)
  where status = 'published';

commit;
