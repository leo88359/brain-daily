-- 動動腦．每日一下：Supabase 建表 SQL
-- 用法：Supabase 專案 → 左側 SQL Editor → New query → 貼上全部 → Run

create table if not exists public.scores (
  id          bigint generated always as identity primary key,
  player      text        not null check (char_length(player) between 1 and 20),
  icon        text,
  game        text        not null check (game in ('read','schulte','find','memory','checkin')),
  score       int         not null check (score between 0 and 100),
  level       int         not null default 1 check (level between 0 and 5),
  played_on   date        not null,
  daily       boolean     not null default false,
  created_at  timestamptz not null default now()
);

-- 舊版資料表補上頭像欄位（新建的表已經有，這行不會出錯）
alter table public.scores add column if not exists icon text;

create index if not exists scores_played_on_idx on public.scores (played_on desc);
create index if not exists scores_player_idx    on public.scores (player);

-- 安全設定：網頁只能「新增」和「讀取」成績，不能修改或刪除
alter table public.scores enable row level security;

drop policy if exists "anyone can read scores"   on public.scores;
drop policy if exists "anyone can insert scores" on public.scores;

create policy "anyone can read scores"
  on public.scores for select to anon using (true);

create policy "anyone can insert scores"
  on public.scores for insert to anon
  with check (played_on between current_date - 2 and current_date + 2);
