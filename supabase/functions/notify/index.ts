// 動動腦．每日一下：定時通知（由 pg_cron 每 15 分鐘呼叫一次）
// - 每日提醒：玩家所在時區 20:30～20:59，今天還沒玩 → 提醒一次
// - 週日頒獎：玩家所在時區週日 22:00～22:59 → 送出本週前三名
// 重複呼叫是安全的：notify_log 確保同一則通知一天只發一次；發送失敗不記錄，下一輪自動補發。
import webpush from "npm:web-push@3.6.7";
import { createClient } from "npm:@supabase/supabase-js@2";

const SITE = "https://leo88359.github.io/brain-daily/?from=notify";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const VAPID_PUBLIC = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const VAPID_PRIVATE = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const LINE_TOKEN = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN") ?? "";
if (VAPID_PUBLIC && VAPID_PRIVATE) webpush.setVapidDetails("https://github.com/leo88359/brain-daily", VAPID_PUBLIC, VAPID_PRIVATE);

function local(tz: string, d = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", weekday: "short", hourCycle: "h23" }).formatToParts(d).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, h: +p.hour, m: +p.minute, s: +p.second, wd: p.weekday };
}
function taipeiWeekStart() {
  const t = local("Asia/Taipei"); const d = new Date(t.date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7)); return d.toISOString().slice(0, 10);
}

async function alreadySent(player: string, kind: string, day: string) {
  const { data } = await sb.from("notify_log").select("player").eq("player", player).eq("kind", kind).eq("day", day).maybeSingle();
  return !!data;
}

async function send(player: string, title: string, body: string) {
  let ok = 0;
  // 網頁推播
  if (VAPID_PRIVATE) {
    const { data: subs } = await sb.from("push_subs").select("*").eq("player", player);
    for (const s of subs ?? []) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ title, body, url: SITE }));
        ok++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await sb.from("push_subs").delete().eq("endpoint", s.endpoint); // 訂閱已失效
      }
    }
  }
  // LINE
  if (LINE_TOKEN) {
    const { data: links } = await sb.from("line_links").select("line_user_id").eq("player", player);
    for (const l of links ?? []) {
      const r = await fetch("https://api.line.me/v2/bot/message/push", {
        method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${LINE_TOKEN}` },
        body: JSON.stringify({ to: l.line_user_id, messages: [{ type: "text", text: `${title}\n\n${body}\n\n👉 ${SITE}` }] }),
      });
      if (r.ok) ok++;
    }
  }
  return ok;
}

async function weeklyTop() {
  const ws = taipeiWeekStart();
  const { data } = await sb.from("daily_best").select("player,game,score").gte("played_on", ws).neq("game", "checkin");
  const sum = new Map<string, number>();
  for (const r of data ?? []) sum.set(r.player, (sum.get(r.player) ?? 0) + r.score);
  return [...sum.entries()].sort((a, b) => b[1] - a[1]);
}

Deno.serve(async (req) => {
  const url = new URL(req.url);
  const test = url.searchParams.get("test"); // ?test=暱稱 立即送一則測試通知
  const out: string[] = [];
  if (test) {
    const n = await send(test, "🔔 動動腦測試通知", `${test}，通知設定成功！之後每天 20:30 還沒玩會提醒您，週日 22:00 公布本週前三名。`);
    return Response.json({ test, delivered: n });
  }
  const { data: profiles } = await sb.from("player_profiles").select("player,tz");
  let ranking: [string, number][] | null = null;
  for (const { player, tz } of profiles ?? []) {
    let L; try { L = local(tz); } catch { L = local("Asia/Taipei"); }
    // 每日 20:30 提醒
    if (L.h === 20 && L.m >= 30 && !(await alreadySent(player, "daily", L.date))) {
      const midnight = new Date(Date.now() - (L.h * 3600 + L.m * 60 + L.s) * 1000).toISOString();
      const { count } = await sb.from("scores").select("id", { count: "exact", head: true }).eq("player", player).gte("created_at", midnight);
      if (!count) {
        const n = await send(player, "🧠 今天還沒動動腦喔！", `${player}，花 10 分鐘來玩今日訓練，讀篇好文章、玩幾個小遊戲吧！`);
        if (n > 0) { await sb.from("notify_log").insert({ player, kind: "daily", day: L.date }); out.push(`daily:${player}`); }
      } else {
        await sb.from("notify_log").insert({ player, kind: "daily", day: L.date }); // 今天玩過了，不用提醒
      }
    }
    // 週日 22:00 頒獎
    if (L.wd === "Sun" && L.h === 22 && !(await alreadySent(player, "weekly", L.date))) {
      ranking ??= await weeklyTop();
      if (ranking.length) {
        const medals = ["🥇", "🥈", "🥉"];
        const top = ranking.slice(0, 3).map(([n, s], i) => `${medals[i]} ${n}　${s} 分`).join("\n");
        const myIdx = ranking.findIndex(([n]) => n === player);
        const mine = myIdx >= 3 ? `\n\n您是第 ${myIdx + 1} 名，下週繼續加油！` : myIdx >= 0 ? `\n\n恭喜您上榜！🎉` : "";
        const n = await send(player, "🏆 本週動動腦頒獎典禮", `${top}${mine}\n\n明天（週一）排行榜歸零，新的一週一起努力！`);
        if (n > 0) { await sb.from("notify_log").insert({ player, kind: "weekly", day: L.date }); out.push(`weekly:${player}`); }
      }
    }
  }
  return Response.json({ ok: true, sent: out, at: new Date().toISOString() });
});
