-- 動動腦．每日一下：Supabase 建表 SQL（可重複執行）
-- 用法：Supabase 專案 → SQL Editor → 貼上全部 → Run

create table if not exists public.scores (
  id          bigint generated always as identity primary key,
  player      text        not null check (char_length(player) between 1 and 20),
  icon        text,
  game        text        not null check (game in ('read','schulte','find','memory','checkin')),
  score       int         not null check (score between 0 and 100),
  level       int         not null default 1,
  played_on   date        not null,
  daily       boolean     not null default false,
  created_at  timestamptz not null default now()
);
alter table public.scores add column if not exists icon text;
alter table public.scores drop constraint if exists scores_level_check;
alter table public.scores add constraint scores_level_check check (level between 0 and 100);

create index if not exists scores_played_on_idx on public.scores (played_on desc);
create index if not exists scores_player_idx    on public.scores (player);

-- 安全設定：網頁只能「新增」和「讀取」成績，不能修改或刪除
alter table public.scores enable row level security;
drop policy if exists "anyone can read scores"   on public.scores;
drop policy if exists "anyone can insert scores" on public.scores;
create policy "anyone can read scores"   on public.scores for select to anon using (true);
create policy "anyone can insert scores" on public.scores for insert to anon
  with check (played_on between current_date - 2 and current_date + 2);

grant usage on schema public to anon;
grant select, insert on public.scores to anon;

-- 雲端先加總：每人每天每遊戲只留最高分（人數再多、玩再久，網頁讀取量都很小）
create or replace view public.daily_best with (security_invoker = on) as
  select player, played_on, game, max(score) as score, max(level) as level
  from public.scores
  group by player, played_on, game;

-- 每位玩家最新的圖案
create or replace view public.players with (security_invoker = on) as
  select distinct on (player) player, icon
  from public.scores
  where icon is not null
  order by player, created_at desc;

grant select on public.daily_best, public.players to anon;
