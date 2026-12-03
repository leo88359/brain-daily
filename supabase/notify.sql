-- 動動腦．每日一下：通知功能（每日 20:30 提醒、週日 22:00 頒獎）用的資料表（可重複執行）

-- 每位玩家所在時區（網站打開時自動回報）
create table if not exists public.player_profiles (
  player text primary key check (char_length(player) between 1 and 20),
  tz text not null default 'Asia/Taipei',
  updated_at timestamptz not null default now()
);
-- 網頁推播訂閱
create table if not exists public.push_subs (
  endpoint text primary key,
  player text not null,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);
-- LINE 綁定：哪個 LINE 使用者對應哪個暱稱
create table if not exists public.line_links (
  line_user_id text primary key,
  player text not null,
  created_at timestamptz not null default now()
);
-- 發送紀錄：同一人、同一種通知、同一天只發一次；發送失敗沒有紀錄，下一輪會自動補發
create table if not exists public.notify_log (
  player text not null,
  kind text not null,
  day date not null,
  sent_at timestamptz not null default now(),
  primary key (player, kind, day)
);

alter table public.player_profiles enable row level security;
alter table public.push_subs enable row level security;
alter table public.line_links enable row level security;
alter table public.notify_log enable row level security;
-- 以上四張表網頁都不能直接讀寫，只能透過下面三個函式

create or replace function public.touch_player(p_player text, p_tz text)
returns void language sql security definer set search_path = public as $$
  insert into player_profiles (player, tz, updated_at) values (p_player, coalesce(nullif(p_tz, ''), 'Asia/Taipei'), now())
  on conflict (player) do update set tz = excluded.tz, updated_at = now();
$$;

create or replace function public.save_push_sub(p_player text, p_endpoint text, p_p256dh text, p_auth text)
returns void language sql security definer set search_path = public as $$
  insert into push_subs (endpoint, player, p256dh, auth) values (p_endpoint, p_player, p_p256dh, p_auth)
  on conflict (endpoint) do update set player = excluded.player, p256dh = excluded.p256dh, auth = excluded.auth;
$$;

create or replace function public.remove_push_sub(p_endpoint text)
returns void language sql security definer set search_path = public as $$
  delete from push_subs where endpoint = p_endpoint;
$$;

grant execute on function public.touch_player(text, text), public.save_push_sub(text, text, text, text), public.remove_push_sub(text) to anon;

-- 雲端程式（Edge Functions）使用的 service_role 需要明確授權
-- （建專案時若沒勾「自動開放新資料表給 API」，新表預設沒有權限）
grant usage on schema public to service_role;
grant select, insert, update, delete on public.player_profiles, public.push_subs, public.line_links, public.notify_log, public.scores to service_role;
grant select on public.daily_best, public.players to service_role;

-- 每 15 分鐘呼叫一次通知程式（需先啟用 pg_cron、pg_net）
-- select cron.schedule('brain-daily-notify', '*/15 * * * *',
--   $$ select net.http_post(url := 'https://xxjzefmqjbzbvxlmjpzh.supabase.co/functions/v1/notify', headers := '{"Content-Type":"application/json"}'::jsonb, body := '{}'::jsonb) $$);
