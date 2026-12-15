-- 封王決鬥 — 公開房間大廳（3-1）Supabase 資料表與 RLS 設定
-- 請於 Supabase Dashboard -> SQL Editor 貼上執行一次即可啟用公開大廳與快速配對。

create table if not exists public.fw_rooms (
  code text primary key check (code ~ '^[A-Z0-9]{4}$'),
  host_nick text not null default '決鬥者',
  host_uid uuid null,
  theme text not null default 'classic',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists fw_rooms_updated_idx on public.fw_rooms (updated_at desc);

alter table public.fw_rooms enable row level security;

drop policy if exists "fw_rooms_read" on public.fw_rooms;
create policy "fw_rooms_read" on public.fw_rooms
  for select using (updated_at > now() - interval '2 minutes');

drop policy if exists "fw_rooms_insert" on public.fw_rooms;
create policy "fw_rooms_insert" on public.fw_rooms
  for insert with check (char_length(host_nick) <= 20);

drop policy if exists "fw_rooms_update" on public.fw_rooms;
create policy "fw_rooms_update" on public.fw_rooms
  for update using (true) with check (char_length(host_nick) <= 20);

drop policy if exists "fw_rooms_delete" on public.fw_rooms;
create policy "fw_rooms_delete" on public.fw_rooms
  for delete using (true);
