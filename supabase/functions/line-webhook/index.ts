// 動動腦．每日一下：LINE 官方帳號 Webhook
// 加好友後傳「綁定 暱稱」→ 之後就會在 LINE 收到每日提醒與週日頒獎；傳「取消綁定」可停止。
import { createClient } from "npm:@supabase/supabase-js@2";

const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const SECRET = Deno.env.get("LINE_CHANNEL_SECRET") ?? "";
const TOKEN = Deno.env.get("LINE_CHANNEL_ACCESS_TOKEN") ?? "";
const SITE = "https://leo88359.github.io/brain-daily/?from=line";

async function validSignature(body: string, sig: string | null) {
  if (!SECRET || !sig) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body)));
  return btoa(String.fromCharCode(...mac)) === sig;
}
const reply = (token: string, text: string) => fetch("https://api.line.me/v2/bot/message/reply", {
  method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${TOKEN}` },
  body: JSON.stringify({ replyToken: token, messages: [{ type: "text", text }] }),
});

Deno.serve(async (req) => {
  const body = await req.text();
  if (!(await validSignature(body, req.headers.get("x-line-signature")))) return new Response("bad signature", { status: 401 });
  const { events = [] } = JSON.parse(body || "{}");
  for (const ev of events) {
    const uid = ev.source?.userId;
    if (!uid || !ev.replyToken) continue;
    if (ev.type === "follow") {
      await reply(ev.replyToken, `👋 歡迎加入「動動腦．每日一下」！\n\n請傳「綁定 您的暱稱」（例如：綁定 開心果），之後每天晚上 8:30 還沒玩會提醒您，週日晚上 10 點公布本週前三名。\n\n👉 ${SITE}`);
    } else if (ev.type === "message" && ev.message?.type === "text") {
      const t = String(ev.message.text).trim();
      if (/^綁定\s*/.test(t)) {
        const name = t.replace(/^綁定\s*/, "").trim().slice(0, 20);
        if (!name) { await reply(ev.replyToken, "請在「綁定」後面加上您的暱稱，例如：綁定 開心果"); continue; }
        await sb.from("line_links").upsert({ line_user_id: uid, player: name });
        await sb.from("player_profiles").upsert({ player: name }, { onConflict: "player", ignoreDuplicates: true });
        await reply(ev.replyToken, `✅ 綁定成功：${name}\n\n每天晚上 8:30 還沒玩會提醒您，週日晚上 10 點公布本週前三名 🏆\n想停止通知請傳「取消綁定」。`);
      } else if (/^取消綁定/.test(t)) {
        await sb.from("line_links").delete().eq("line_user_id", uid);
        await reply(ev.replyToken, "已取消綁定，之後不會再收到通知。想恢復隨時傳「綁定 您的暱稱」。");
      } else {
        await reply(ev.replyToken, `今天也一起動動腦吧！👉 ${SITE}\n\n（傳「綁定 暱稱」開始收通知，傳「取消綁定」停止）`);
      }
    }
  }
  return new Response("ok");
});
