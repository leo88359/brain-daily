/* 動動腦．每日一下 — 主程式（純前端，無需建置） */
(() => {
"use strict";
const VERSION = "v15（12/3 23:40）";
// 關卡上限會自動擴充：一開始 30 級；任何人（全家任一位、任一遊戲）破到「上限 − 5」級，就自動再加 20 級
// 30 → 有人到 25 級就變 50 → 有人到 45 級就變 70 …最多 100 級
const BASE_LV = 30, STEP_LV = 20, TOP_LV = 100;
const maxLv = () => store.get("max_lv", BASE_LV);
function updateCap(highest) {
  let cap = BASE_LV;
  while (highest >= cap - 5 && cap < TOP_LV) cap = Math.min(TOP_LV, cap + STEP_LV);
  if (cap > maxLv()) { store.set("max_lv", cap); setTimeout(() => toast(`🎉 有人破到第 ${highest} 級！關卡擴充到 ${cap} 級`, 3500), 300); }
}
const CFG = window.BRAIN_CONFIG || {};
const TZ = CFG.TIMEZONE || "Asia/Taipei";
const app = document.getElementById("app");
const nav = document.getElementById("nav");

/* ---------- 小工具 ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem("bd_" + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("bd_" + k, JSON.stringify(v)); } catch (e) {} }
};
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const fmtDate = d => new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
const today = () => fmtDate(new Date());
const addDays = (ds, n) => { const d = new Date(ds + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const weekStart = ds => { const d = new Date(ds + "T12:00:00Z"); const wd = (d.getUTCDay() + 6) % 7; return addDays(ds, -wd); };
const zhDate = ds => { const [y, m, d] = ds.split("-").map(Number); const w = "日一二三四五六"[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]; return `${m} 月 ${d} 日（星期${w}）`; };
function toast(msg, ms = 1800) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), ms); }

/* ---------- 音效與語音 ---------- */
let actx;
function beep(ok) {
  if (!store.get("sfx", true)) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const o = actx.createOscillator(), g = actx.createGain();
    o.frequency.value = ok ? 880 : 220; o.type = ok ? "sine" : "square";
    g.gain.setValueAtTime(0.12, actx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + (ok ? 0.18 : 0.3));
    o.connect(g); g.connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.3);
  } catch (e) {}
  if (!ok && navigator.vibrate) navigator.vibrate(120);
}
function speak(text) {
  if (!("speechSynthesis" in window)) { toast("這支手機不支援朗讀"); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "zh-TW"; u.rate = store.get("rate", 0.85);
  const vs = speechSynthesis.getVoices();
  const v = vs.find(v => /zh[-_]TW/i.test(v.lang)) || vs.find(v => /^zh/i.test(v.lang));
  if (v) u.voice = v;
  try { music.duck(true); u.onend = u.onerror = () => music.duck(false); } catch (e) {}
  speechSynthesis.speak(u);
}
function stopSpeak() { try { speechSynthesis.cancel(); } catch (e) {} }

/* ---------- 玩家與資料 ---------- */
const GAMES = {
  read:    { name: "每日閱讀", icon: "📰", desc: "讀一篇時事或好文，回答小問題" },
  schulte: { name: "數字順序", icon: "🔢", desc: "從 1 開始依序點下去" },
  find:    { name: "找目標",   icon: "🔍", desc: "把一樣的圖案全部找出來" },
  memory:  { name: "記憶翻牌", icon: "🃏", desc: "翻開兩張一樣的牌" }
};
const DAILY_ORDER = ["read", "schulte", "find", "memory"];
let player = store.get("player", null);
const levels = () => store.get("levels_" + player, { read: 1, schulte: 1, find: 1, memory: 1 });
function setLevel(g, lv) { const l = levels(); l[g] = clamp(lv, 1, maxLv()); updateCap(Math.max(...Object.values(l))); store.set("levels_" + player, l); }

const cloudOn = () => !!(CFG.SUPABASE_URL && CFG.SUPABASE_ANON_KEY);
const sbHeaders = () => {
  const h = { apikey: CFG.SUPABASE_ANON_KEY, "Content-Type": "application/json" };
  if (/^eyJ/.test(CFG.SUPABASE_ANON_KEY)) h.Authorization = "Bearer " + CFG.SUPABASE_ANON_KEY; // 舊式金鑰才需要
  return h;
};
const sbBase = () => CFG.SUPABASE_URL.replace(/\/$/, "") + "/rest/v1/";

function saveRecord(game, score, level, daily) {
  const rec = { player, icon: iconOf(player), game, score: Math.round(score), level, played_on: today(), daily: !!daily, created_at: new Date().toISOString() };
  const local = store.get("records", []); local.push(rec); store.set("records", local.slice(-3000));
  if (cloudOn()) { const q = store.get("queue", []); q.push(rec); store.set("queue", q); flushQueue(); }
}
// 網路不穩時先排隊，之後自動補傳（斷點續傳）
let flushing = false;
async function flushQueue() {
  if (!cloudOn() || flushing) return;
  const q = store.get("queue", []); if (!q.length) return;
  flushing = true;
  try {
    const r = await fetch(sbBase() + "scores", { method: "POST", headers: { ...sbHeaders(), Prefer: "return=minimal" }, body: JSON.stringify(q) });
    if (r.ok) { const now = store.get("queue", []); store.set("queue", now.slice(q.length)); }
  } catch (e) {} finally { flushing = false; }
}
window.addEventListener("online", flushQueue);
setInterval(flushQueue, 60000);

async function allRecords() {
  if (cloudOn()) {
    try {
      // 雲端已先「每人每天每遊戲取最高分」，再分頁讀取（每頁 1000 筆），人數再多也讀得完
      const rows = [];
      for (let from = 0; from < 200000; from += 1000) {
        const r = await fetch(sbBase() + "daily_best?select=player,game,score,level,played_on&order=played_on.desc", { headers: { ...sbHeaders(), Range: `${from}-${from + 999}` } });
        if (!r.ok) throw new Error(r.status);
        const page = await r.json(); rows.push(...page);
        if (page.length < 1000) break;
      }
      try {
        const pr = await fetch(sbBase() + "players?select=player,icon", { headers: sbHeaders() });
        if (pr.ok) { const m = {}; (await pr.json()).forEach(x => m[x.player] = x.icon); store.set("cloud_icons", m); }
      } catch (e) {}
      store.set("cloud_cache", rows);
      updateCap(rows.reduce((m, r) => Math.max(m, r.level || 0), 0));
      // 還沒上傳成功的成績也算進來，讓自己剛玩的分數馬上看得到
      return { rows: rows.concat(store.get("queue", [])), cloud: true };
    } catch (e) {}
    return { rows: store.get("cloud_cache", []).concat(store.get("queue", [])), cloud: true, stale: true };
  }
  return { rows: store.get("records", []), cloud: false };
}
function myStreak() {
  const days = new Set(store.get("records", []).filter(r => r.player === player && r.game === "checkin").map(r => r.played_on));
  let n = 0, d = today();
  if (!days.has(d)) d = addDays(d, -1);
  while (days.has(d)) { n++; d = addDays(d, -1); }
  return n;
}

/* ---------- 時事題庫 ---------- */
let newsCache = null;
async function loadNews() {
  if (newsCache) return newsCache;
  const t = today();
  let items = [];
  try {
    const m = await (await fetch("data/news/manifest.json", { cache: "no-cache" })).json();
    const dates = (m.dates || []).filter(d => d <= t && d >= addDays(t, -13)).sort().reverse();
    for (const d of dates.slice(0, 14)) {
      try { const j = await (await fetch(`data/news/${d}.json`, { cache: "no-cache" })).json(); (j.items || []).forEach((it, i) => items.push({ ...it, id: `${d}-${i}`, date: d })); } catch (e) {}
    }
  } catch (e) {}
  let ever = [];
  try { ever = ((await (await fetch("data/news/evergreen.json", { cache: "no-cache" })).json()).items || []).map((it, i) => ({ ...it, id: "ev-" + i, date: null })); } catch (e) {}
  newsCache = { items, ever };
  return newsCache;
}
async function pickNews(forDaily) {
  const { items, ever } = await loadNews();
  const done = new Set(store.get("read_done_" + player, []));
  if (forDaily) {
    const todays = items.filter(i => i.date === today());
    const pool = (todays.length ? todays : items).filter(i => !done.has(i.id));
    return pool[0] || shuffle(ever.filter(i => !done.has(i.id)))[0] || items[0] || ever[0];
  }
  const pool = items.filter(i => !done.has(i.id));
  return pool[0] || shuffle(ever.filter(i => !done.has(i.id)))[0] || shuffle(items.concat(ever))[0];
}

/* ---------- 畫面切換 ---------- */
let cleanup = null;
function show(html, navOn = true, active = "") {
  if (cleanup) { cleanup(); cleanup = null; }
  stopSpeak();
  if (navOn) music.calm();
  app.innerHTML = html;
  nav.hidden = !navOn;
  nav.querySelectorAll("button").forEach(b => b.classList.toggle("on", b.dataset.go === active));
  window.scrollTo(0, 0);
}
nav.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; ({ home: home, board: board, settings: settings })[b.dataset.go](); });

function applyFont() { document.documentElement.style.fontSize = store.get("font", 22) + "px"; }

/* ---------- 選名字 ---------- */
/* ---------- 頭像 ---------- */
const EMOJIS = ["👵", "👴", "🧓", "👩‍🦳", "👨‍🦳", "😊", "😄", "😎", "🌸", "🌻", "🌷", "🍀", "🐱", "🐶", "🐼", "🐯", "🐢", "🐟", "🦉", "🐔", "🍎", "🍊", "🍵", "☕", "⭐", "🌙", "☀️", "🌈", "🎵", "⚽", "🏓", "🎣", "🐰", "🌺", "🍉", "📚"];
function iconOf(n, rows) {
  const m = store.get("icons", {});
  if (m[n]) return m[n];
  const c = store.get("cloud_icons", {});
  if (c[n]) return c[n];
  const r = (rows || []).find(r => r.player === n && r.icon);
  return r ? r.icon : "🙂";
}
function setIcon(n, ic) { const m = store.get("icons", {}); m[n] = ic; store.set("icons", m); }
const emojiPicker = sel => `<div class="grid" style="grid-template-columns:repeat(6,1fr);gap:6px">${EMOJIS.map(e => `<button class="cell emo ${e === sel ? "hit" : ""}" data-e="${e}" style="font-size:30px">${e}</button>`).join("")}</div>`;
function bindPicker(onPick) {
  app.querySelectorAll(".emo").forEach(b => b.onclick = () => {
    app.querySelectorAll(".emo").forEach(x => x.classList.remove("hit")); b.classList.add("hit"); onPick(b.dataset.e);
  });
}

/* ---------- 選名字（全部由使用者自訂） ---------- */
async function pickPlayer() {
  const known = new Map();
  store.get("extra_players", []).forEach(n => known.set(n, iconOf(n)));
  // 家人已經用過的名字（雲端）也列出來，換手機時直接點自己的名字
  let rows = [];
  if (cloudOn()) { try { rows = (await allRecords()).rows; rows.forEach(r => known.has(r.player) || known.set(r.player, iconOf(r.player, rows))); } catch (e) {} }
  const list = [...known.entries()];
  let pick = "";
  show(`
    <h1 class="center">👋 歡迎！</h1>
    ${list.length ? `<p class="center">用過的話，請點您的名字</p>
    ${list.map(([n, ic]) => `<button class="btn secondary name-btn" data-n="${esc(n)}">${ic} ${esc(n)}</button>`).join("")}` : ""}
    <div class="card"><h3>${list.length ? "第一次來？" : "幫自己取個暱稱吧！"}</h3>
      <p class="muted">① 取一個您喜歡的暱稱，例如：開心果、早起的小麻雀、泡茶達人、追劇高手、公園一枝花</p>
      <input id="newname" maxlength="8" placeholder="在這裡輸入暱稱" style="width:100%;font-size:26px;padding:14px;border-radius:12px;border:2px solid var(--line);font-family:inherit">
      <p class="muted" style="margin-top:16px">② 選一個代表您的圖案</p>
      ${emojiPicker("")}
      <p class="center" id="preview" style="font-size:28px;font-weight:700;min-height:44px"></p>
      <p id="warn" class="feedback no"></p>
      <button class="btn green" id="addn">好了，開始！</button></div>
    <p class="muted center">版本 ${VERSION}</p>`, false);
  const name = () => app.querySelector("#newname").value.trim().replace(/\s+/g, "");
  const upd = () => { app.querySelector("#warn").textContent = ""; app.querySelector("#preview").textContent = (pick || name()) ? `${pick || "🙂"} ${name()}` : ""; };
  app.querySelector("#newname").oninput = upd;
  bindPicker(e => { pick = e; upd(); });
  app.querySelectorAll("[data-n]").forEach(b => b.onclick = () => { player = b.dataset.n; store.set("player", player); setIcon(player, known.get(player)); home(); });
  app.querySelector("#addn").onclick = () => {
    const n = name(), w = app.querySelector("#warn");
    if (!n) { w.textContent = "請先輸入暱稱喔"; return; }
    if (!pick) { w.textContent = "請選一個圖案喔"; return; }
    if (known.has(n) && !confirm(`「${n}」已經有人用了，是您本人嗎？\n按「確定」用這個名字，按「取消」換一個`)) return;
    store.set("extra_players", Array.from(new Set(store.get("extra_players", []).concat(n))));
    player = n; store.set("player", player); setIcon(n, pick); touchPlayer(); home();
  };
}
function changeIcon() {
  let pick = iconOf(player);
  show(`<h1>🎨 換圖案</h1><div class="card"><p class="center" id="preview" style="font-size:30px;font-weight:700">${pick} ${esc(player)}</p>${emojiPicker(pick)}</div>
    <button class="btn green" id="ok">儲存</button><button class="btn secondary" id="c">取消</button>`, true, "settings");
  bindPicker(e => { pick = e; app.querySelector("#preview").textContent = `${pick} ${player}`; });
  app.querySelector("#ok").onclick = () => { setIcon(player, pick); toast("已更換圖案"); settings(); };
  app.querySelector("#c").onclick = settings;
}

/* ---------- 首頁 ---------- */
function dailyState() { const s = store.get("daily_" + player, null); return s && s.date === today() ? s : { date: today(), idx: 0, results: [] }; }
function home() {
  if (!player) return pickPlayer();
  const ds = dailyState(), lv = levels(), streak = myStreak();
  const doneAll = ds.idx >= DAILY_ORDER.length;
  show(`
    <div class="topbar"><div class="hello">${zhDate(today())}</div>${streak ? `<div class="streak">🔥 連續 ${streak} 天</div>` : ""}</div>
    <h1>${iconOf(player)} ${esc(player)}，您好！</h1>
    <div class="card">
      <h2>☀️ 今日訓練（約 10 分鐘）</h2>
      <div class="steps">${DAILY_ORDER.map((g, i) => `<span class="${i < ds.idx ? "done" : i === ds.idx ? "now" : ""}"></span>`).join("")}</div>
      <p class="center muted">${doneAll ? "今天完成了，真厲害！明天再來喔" : ds.idx ? `已完成 ${ds.idx} 關，繼續加油` : "4 個小遊戲，一關一關來"}</p>
      <button class="btn ${doneAll ? "secondary" : "green"}" id="daily">${doneAll ? "看今天的成績" : ds.idx ? "▶ 繼續今日訓練" : "▶ 開始今日訓練"}</button>
    </div>
    <h2>🎮 自由練習</h2>
    ${Object.entries(GAMES).map(([k, g]) => `<button class="game-tile" data-g="${k}"><span class="ico">${g.icon}</span><span><div class="t">${g.name}</div><div class="d">${g.desc}</div></span><span class="lv">第 ${lv[k]} 級<br><small>/ ${maxLv()}</small></span></button>`).join("")}
  `, true, "home");
  app.querySelector("#daily").onclick = () => doneAll ? dailySummary() : runDaily();
  app.querySelectorAll("[data-g]").forEach(b => b.onclick = () => runGame(b.dataset.g, false, home));
}

/* ---------- 每日訓練流程（可中途離開、回來接續） ---------- */
function runDaily() {
  const ds = dailyState();
  if (ds.idx >= DAILY_ORDER.length) return dailySummary();
  const g = DAILY_ORDER[ds.idx];
  show(`
    <div class="steps">${DAILY_ORDER.map((x, i) => `<span class="${i < ds.idx ? "done" : i === ds.idx ? "now" : ""}"></span>`).join("")}</div>
    <p class="center muted">今日訓練 第 ${ds.idx + 1} / 4 關</p>
    <div class="card center"><div style="font-size:72px">${GAMES[g].icon}</div><h2>${GAMES[g].name}</h2><p>${GAMES[g].desc}</p></div>
    <button class="btn green" id="go">準備好了，開始！</button>
    <button class="btn secondary small" id="later">先休息，等一下再玩</button>`, false);
  // 每完成一關就立刻存進度：中途關掉 App，下次打開會從下一關接續
  app.querySelector("#go").onclick = () => runGame(g, true, () => {
    const s = dailyState();
    if (s.idx >= DAILY_ORDER.length) dailySummary(true); else runDaily();
  }, r => {
    const s = dailyState(); s.results[s.idx] = r; s.idx++; store.set("daily_" + player, s);
    if (s.idx >= DAILY_ORDER.length) saveRecord("checkin", 0, 0, true);
  });
  app.querySelector("#later").onclick = home;
}
function dailySummary(fresh) {
  const ds = dailyState();
  const total = ds.results.reduce((a, r) => a + (r ? r.score : 0), 0);
  show(`
    <h1 class="center">${fresh ? "🎉 今日訓練完成！" : "📋 今天的成績"}</h1>
    <div class="card center"><div class="muted">今日總分</div><div class="score-big">${total}</div><div class="muted">滿分 400</div>
      <p>🔥 已連續打卡 <b>${myStreak()}</b> 天</p></div>
    <div class="card">${DAILY_ORDER.map((g, i) => `<div class="rank"><span class="no">${GAMES[g].icon}</span><span class="nm">${GAMES[g].name}</span><span class="val">${ds.results[i] ? ds.results[i].score : "—"} 分</span></div>`).join("")}</div>
    <button class="btn" id="b">🏆 看排行榜</button><button class="btn secondary" id="h">回首頁</button>`, true, "home");
  app.querySelector("#b").onclick = board; app.querySelector("#h").onclick = home;
}

/* ---------- 共用：開始一個遊戲並處理結果 ---------- */
function runGame(g, daily, next, onResult) {
  const lv = levels()[g];
  const finish = res => {
    music.calm();
    saveRecord(g, res.score, lv, daily);
    let msg = "";
    if (res.good && lv < maxLv()) { setLevel(g, lv + 1); msg = "表現很好！下次會稍微難一點 💪"; }
    else if (res.score < 45 && lv > 1) { setLevel(g, lv - 1); msg = "下次會簡單一點，慢慢來 😊"; }
    if (onResult) onResult({ score: res.score });
    const stars = res.score >= 85 ? 3 : res.score >= 60 ? 2 : 1;
    show(`
      <h2 class="center">${GAMES[g].icon} ${GAMES[g].name}</h2>
      <div class="card center pop"><div class="stars">${"⭐".repeat(stars)}${"☆".repeat(3 - stars)}</div>
        <div class="score-big">${res.score}</div><div class="muted">分（第 ${lv} 級）</div>
        <p>${esc(res.detail || "")}</p>${msg ? `<p><b>${msg}</b></p>` : ""}</div>
      <button class="btn green" id="n">${daily ? "下一關 ▶" : "回首頁"}</button>
      ${daily ? "" : `<button class="btn secondary" id="again">再玩一次</button>`}`, false);
    app.querySelector("#n").onclick = next;
    const a = app.querySelector("#again"); if (a) a.onclick = () => runGame(g, false, next);
  };
  const quit = () => (daily ? home() : home());
  ({ read: gameRead, schulte: gameSchulte, find: gameFind, memory: gameMemory })[g](lv, finish, quit, daily);
}
const header = (g, quit) => `<div class="topbar"><button class="back" id="quit">✕ 離開</button><b>${GAMES[g].icon} ${GAMES[g].name}</b><span style="width:60px"></span></div>`;
const bindQuit = quit => { const q = app.querySelector("#quit"); if (q) q.onclick = () => { if (confirmQuit()) quit(); }; };
function confirmQuit() { return true; }

/* ---------- 背景音樂（程式即時合成，沒有版權問題） ----------
   calm：一般頁面，慢板、柔和；game：遊戲中，輕快有節奏 */
const music = (() => {
  let ctx, timer, step = 0, nextT = 0, gain, noiseBuf, playing = null, want = "calm", unlocked = false;
  const CHORDS = [[261.6, 329.6, 392.0], [196.0, 246.9, 293.7], [220.0, 261.6, 329.6], [174.6, 220.0, 261.6]]; // C G Am F
  const ROOTS = [130.8, 98.0, 110.0, 87.3];
  const ARP = [0, 1, 2, 1, 0, 2, 1, 2];
  const vol = () => store.get("music_vol", 0.6) * (playing === "calm" ? 0.7 : 1);
  function tone(f, t, dur, v, type, attack = 0.01) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(gain); o.start(t); o.stop(t + dur + 0.05);
  }
  function kick(t) {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    o.connect(g); g.connect(gain); o.start(t); o.stop(t + 0.2);
  }
  function hat(t, v) {
    if (!noiseBuf) { noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.05, ctx.sampleRate); const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    s.buffer = noiseBuf; f.type = "highpass"; f.frequency.value = 7000;
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.04);
    s.connect(f); f.connect(g); g.connect(gain); s.start(t);
  }
  function tickGame() {
    const S = 60 / 132 / 4; // 132 拍的十六分音符
    while (nextT < ctx.currentTime + 0.2) {
      const bar = Math.floor(step / 16) % 4, pos = step % 16, ch = CHORDS[bar];
      if (pos % 4 === 0) kick(nextT);
      hat(nextT, pos % 2 ? 0.05 : 0.09);
      if (pos % 2 === 0) tone(ROOTS[bar] * (pos % 4 === 2 ? 2 : 1), nextT, S * 1.8, 0.16, "square");
      if (pos % 2 === 0) tone(ch[ARP[(pos / 2) % 8]] * 2, nextT, S * 1.5, 0.07, "square");
      if (pos === 0 || pos === 10) tone(ch[2] * 2, nextT, S * 3, 0.06, "triangle");
      nextT += S; step++;
    }
  }
  function tickCalm() {
    const S = 60 / 76 / 2; // 76 拍的八分音符，悠閒
    while (nextT < ctx.currentTime + 0.3) {
      const bar = Math.floor(step / 8) % 4, pos = step % 8, ch = CHORDS[bar];
      if (pos === 0) { ch.forEach(f => tone(f, nextT, S * 8, 0.035, "sine", 0.4)); tone(ROOTS[bar], nextT, S * 8, 0.08, "sine", 0.3); } // 柔和和弦墊底
      if (pos % 2 === 0 || Math.random() < 0.3) tone(ch[ARP[pos]] * 2, nextT, S * 2.5, 0.05, "sine", 0.03); // 輕輕的琶音
      nextT += S; step++;
    }
  }
  function begin(mode) {
    try {
      ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === "suspended") ctx.resume();
      halt();
      playing = mode;
      gain = ctx.createGain(); gain.gain.value = vol(); gain.connect(ctx.destination);
      step = 0; nextT = ctx.currentTime + 0.1;
      timer = setInterval(mode === "game" ? tickGame : tickCalm, 50);
    } catch (e) {}
  }
  function halt() {
    if (timer) { clearInterval(timer); timer = null; }
    if (gain) { try { gain.gain.setTargetAtTime(0, ctx.currentTime, 0.15); const g = gain; setTimeout(() => g.disconnect(), 600); } catch (e) {} gain = null; }
    playing = null;
  }
  function apply() { if (!store.get("music", true) || !unlocked) { halt(); return; } if (playing !== want) begin(want); }
  // 瀏覽器規定要先點一下畫面才能出聲：第一次點擊時開始播放
  document.addEventListener("pointerdown", () => { if (!unlocked) { unlocked = true; apply(); } }, true);
  document.addEventListener("visibilitychange", () => { if (document.hidden) halt(); else apply(); });
  return {
    on: () => store.get("music", true),
    calm() { want = "calm"; apply(); },
    game() { want = "game"; apply(); },
    refresh() { halt(); apply(); },
    duck(on) { if (gain && ctx) try { gain.gain.setTargetAtTime(on ? 0.1 : vol(), ctx.currentTime, 0.15); } catch (e) {} },
    preview(mode) { unlocked = true; begin(mode); setTimeout(apply, 5000); },
    // 相容舊呼叫
    start() { this.game(); },
    stop() { this.calm(); }
  };
})();

/* ---------- 按鈕音效（每個按鈕點下去都會「叮」一聲，可在設定關閉） ---------- */
const sfxOn = () => store.get("sfx", true);
let sctx;
function clickSound() {
  if (!sfxOn()) return;
  try {
    sctx = sctx || new (window.AudioContext || window.webkitAudioContext)();
    const t = sctx.currentTime, o = sctx.createOscillator(), g = sctx.createGain();
    o.type = "sine"; o.frequency.setValueAtTime(880, t); o.frequency.exponentialRampToValueAtTime(1320, t + 0.05);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    o.connect(g); g.connect(sctx.destination); o.start(t); o.stop(t + 0.15);
  } catch (e) {}
}
document.addEventListener("click", e => { if (e.target.closest("button, a.btn")) clickSound(); }, true);

/* ---------- 古文散文題庫 ---------- */
let classicsCache = null;
async function loadClassics() {
  if (classicsCache) return classicsCache;
  try { classicsCache = ((await (await fetch("data/news/classics.json", { cache: "no-cache" })).json()).items || []).map((c, i) => ({ ...c, id: "cl-" + i, classic: true, category: c.kind })); }
  catch (e) { classicsCache = []; }
  return classicsCache;
}
async function pickClassic() {
  const all = await loadClassics(); if (!all.length) return null;
  const done = new Set(store.get("read_done_" + player, []));
  return shuffle(all.filter(c => !done.has(c.id)))[0] || shuffle(all)[0];
}
const CLASSIC_LV = 10; // 每日閱讀第 10 級起開始出現古文、詩詞、散文

// 每篇文章都附出處；有網址就附「看原文」連結
const srcBox = (src, url) => `<div style="margin-top:12px;border-top:2px dashed var(--line);padding-top:10px;font-size:18px;color:var(--muted)">
  📌 <b>出處</b>：${esc(src)}${url && /^https:\/\//.test(url) ? `<br><a href="${esc(url)}" target="_blank" rel="noopener" style="color:var(--blue);font-weight:700">🔗 看原文</a>` : ""}</div>`;
/* ---------- 遊戲 1：每日閱讀（時事、好文導讀、古文散文） ---------- */
async function gameRead(lv, finish, quit, daily, forceKind) {
  // 自由練習且已解鎖古文：先讓使用者選要讀哪一種
  if (!daily && !forceKind && lv >= CLASSIC_LV) {
    show(`${header("read")}<h2 class="center">今天想讀什麼？</h2>
      <button class="btn" id="k1">📰 時事與好文</button><button class="btn green" id="k2">📜 古文．詩詞．散文</button>`, false);
    bindQuit(quit);
    app.querySelector("#k1").onclick = () => gameRead(lv, finish, quit, daily, "news");
    app.querySelector("#k2").onclick = () => gameRead(lv, finish, quit, daily, "classic");
    return;
  }
  show(`<p class="center muted" style="margin-top:30vh">準備文章中…</p>`, false);
  const dayNo = Math.floor(Date.parse(today() + "T00:00:00Z") / 864e5);
  const wantClassic = forceKind === "classic" || (daily && lv >= CLASSIC_LV && dayNo % (lv > 30 ? 2 : 3) === 0);
  const it = (wantClassic && await pickClassic()) || await pickNews(daily);
  if (!it) { show(`${header("read")}<div class="card">目前沒有文章，請稍後再試。</div><button class="btn" id="b">回首頁</button>`, false); app.querySelector("#b").onclick = home; return; }
  const hideArticle = lv >= 6;
  const qs = (it.questions || []).slice(0, 3);
  const txt = it.classic ? `${it.title}，${it.author}。${it.text}` : `${it.title}。${it.body}`;
  const articleHTML = it.classic
    ? `<div class="card"><span class="tag">📜 ${esc(it.kind)}</span>
        <h2>${esc(it.title)}</h2><p class="muted">${esc(it.author)}</p><button class="speak" id="say">🔊 唸給我聽</button>
        <p class="article" style="font-family:'Noto Serif TC','PMingLiU',serif;font-size:1.15em;line-height:2">${esc(it.text)}</p>
        <div style="background:#fff6e6;border-radius:14px;padding:12px 14px"><b>白話翻譯</b><p style="margin:6px 0 0">${esc(it.plain)}</p></div>
        ${srcBox(`${it.author}〈${it.title}〉（公有領域作品，白話翻譯由動動腦整理）`, it.url)}</div>`
    : `<div class="card"><span class="tag">${esc(it.category || "生活")}</span>${it.date ? ` <span class="muted">${zhDate(it.date)}</span>` : ""}
        <h2>${esc(it.title)}</h2><button class="speak" id="say">🔊 唸給我聽</button>
        <p class="article">${esc(it.body)}</p>${srcBox(it.source || "動動腦編輯整理", it.url)}</div>`;
  show(`${header("read")}${articleHTML}
    <p class="center muted">${hideArticle ? "讀完後會把文章收起來，考考您記得多少" : "讀完後回答小問題，文章會留在上面"}</p>
    <button class="btn green" id="ok">我讀完了，開始回答</button>`, false);
  bindQuit(quit);
  music.start();
  app.querySelector("#say").onclick = () => speak(txt);
  let qi = 0, correct = 0, peek = false;
  const ask = () => {
    if (qi >= qs.length) {
      const done = store.get("read_done_" + player, []); done.push(it.id); store.set("read_done_" + player, done.slice(-300));
      const score = Math.round(100 * correct / qs.length * (peek ? 0.85 : 1));
      return finish({ score, good: correct === qs.length && !peek, detail: `答對 ${correct} / ${qs.length} 題${peek ? "（有回頭看文章）" : ""}` });
    }
    const q = qs[qi];
    const order = shuffle(q.options.map((o, i) => i));
    show(`${header("read")}${hideArticle ? "" : articleHTML}
      <div class="card" id="qcard"><p class="muted">第 ${qi + 1} / ${qs.length} 題</p><h3>${esc(q.q)}</h3><button class="speak" id="sayq">🔊 唸題目</button>
      ${order.map(i => `<button class="opt" data-i="${i}">${esc(q.options[i])}</button>`).join("")}
      <div id="fb"></div></div>
      ${hideArticle ? `<button class="btn secondary small" id="peek">📖 再看一次文章（分數打 85 折）</button>` : ""}`, false);
    bindQuit(quit);
    const say = app.querySelector("#say"); if (say) say.onclick = () => speak(txt);
    app.querySelector("#sayq").onclick = () => speak(q.q + "。" + order.map((i, k) => `第${k + 1}個，${q.options[i]}`).join("。"));
    const pk = app.querySelector("#peek");
    if (pk) pk.onclick = () => { peek = true; pk.remove(); app.querySelector("#qcard").insertAdjacentHTML("beforebegin", articleHTML); const s2 = app.querySelector("#say"); if (s2) s2.onclick = () => speak(txt); };
    let answered = false;
    app.querySelectorAll(".opt").forEach(b => b.onclick = () => {
      if (answered) return; answered = true;
      const pick = +b.dataset.i, ok = pick === q.answer;
      if (ok) correct++;
      beep(ok);
      b.classList.add(ok ? "right" : "wrong");
      app.querySelector(`.opt[data-i="${q.answer}"]`).classList.add("right");
      app.querySelector("#fb").innerHTML = `<p class="feedback ${ok ? "ok" : "no"}">${ok ? "答對了！👍" : "沒關係，正確答案已標成綠色"}</p>${q.explain ? `<p class="muted">${esc(q.explain)}</p>` : ""}<button class="btn" id="nx">下一題 ▶</button>`;
      app.querySelector("#nx").onclick = () => { qi++; ask(); };
      app.querySelector("#nx").scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };
  app.querySelector("#ok").onclick = () => { stopSpeak(); ask(); };
}

/* ---------- 遊戲 2：數字順序（舒爾特方格，1–30 級） ---------- */
function gameSchulte(lv, finish, quit) {
  const n = lv <= 3 ? 3 : lv <= 9 ? 4 : lv <= 17 ? 5 : lv <= 30 ? 6 : 7, total = n * n;
  const greyDone = lv <= 12;           // 13 級起點過的格子不變灰，要靠記憶
  const perCell = Math.max(0.9, 2.3 - 0.035 * lv);
  const nums = shuffle(Array.from({ length: total }, (_, i) => i + 1));
  let next = 1, wrong = 0, t0 = Date.now(), timer;
  show(`${header("schulte")}
    <div class="hud"><span>請點：<b id="nx" style="font-size:32px;color:var(--primary)">1</b></span><span>⏱ <b id="tm">0</b> 秒</span></div>
    <p class="muted center">從 1 點到 ${total}${greyDone ? "" : "（點過的不會變灰，要記住喔）"}</p>
    <div class="grid" style="grid-template-columns:repeat(${n},1fr)">${nums.map(v => `<button class="cell" data-v="${v}" style="font-size:${n >= 7 ? 22 : n >= 6 ? 26 : n >= 5 ? 30 : 38}px;font-weight:800">${v}</button>`).join("")}</div>`, false);
  bindQuit(quit);
  music.start();
  timer = setInterval(() => { const e = app.querySelector("#tm"); if (e) e.textContent = Math.floor((Date.now() - t0) / 1000); }, 500);
  cleanup = () => clearInterval(timer);
  app.querySelectorAll(".cell").forEach(c => c.onclick = () => {
    const v = +c.dataset.v;
    if (v === next) {
      if (greyDone) c.classList.add("done"); else { c.classList.add("hit"); setTimeout(() => c.classList.remove("hit"), 250); }
      next++;
      const nx = app.querySelector("#nx"); if (nx) nx.textContent = Math.min(next, total);
      if (next > total) {
        clearInterval(timer);
        const sec = (Date.now() - t0) / 1000, target = total * perCell;
        const score = clamp(Math.round(100 * Math.min(1, target / sec) - wrong * 3), 10, 100);
        finish({ score, good: score >= 80, detail: `花了 ${Math.round(sec)} 秒，點錯 ${wrong} 次` });
      }
    } else if (v > next) { wrong++; beep(false); c.classList.add("miss"); setTimeout(() => c.classList.remove("miss"), 300); }
  });
}

/* ---------- 遊戲 3：找目標（1–30 級） ---------- */
const EASY = ["🍎", "🚗", "🐶", "⭐", "🌸", "🍌", "🐟", "🎈", "🔔", "🍉", "🐢", "🏠", "⚽", "🎁", "🌙", "☂️"];
const SIMILAR = [["🍎", "🍅", "🍒"], ["🐱", "🐯", "🦁"], ["🚗", "🚙", "🚕"], ["🌸", "🌺", "🌼"], ["🐟", "🐠", "🐡"], ["🍋", "🍌", "🌽"]];
const CHARS = [["日", "目", "曰"], ["大", "太", "犬"], ["未", "末", "朱"], ["己", "已", "巳"], ["人", "入", "八"], ["土", "士", "王"], ["天", "夫", "失"], ["戊", "戌", "戍"], ["休", "体", "伏"], ["免", "兔", "勉"]];
function gameFind(lv, finish, quit) {
  const n = lv <= 4 ? 4 : lv <= 12 ? 5 : lv <= 30 ? 6 : 7;
  const k = Math.min(n + 2, 3 + Math.floor((lv - 1) / 4));
  const DURATION = 60;
  const expect = clamp(k * 3, 9, 24);
  let found = 0, wrong = 0, left = DURATION, timer;
  const isChar = lv >= 15;
  const makeRound = () => {
    let target, pool;
    if (lv <= 6) { const s = shuffle(EASY); target = s[0]; pool = s.slice(1, 7); }
    else if (lv <= 14) { const g = shuffle(SIMILAR)[0]; target = g[0]; pool = g.slice(1).concat(lv <= 10 ? shuffle(EASY).slice(0, 3) : []); }
    else {
      const gs = shuffle(CHARS), g = gs[0]; target = shuffle(g)[0];
      pool = g.filter(x => x !== target).concat(lv >= 23 ? gs[1] : [], lv >= 38 ? gs[2] : []); // 23 級起混入第二組、38 級起混入第三組相似字
    }
    const cells = Array(n * n).fill(null).map((_, i) => i < k ? target : pool[Math.floor(Math.random() * pool.length)]);
    return { target, cells: shuffle(cells), remain: k };
  };
  const draw = () => {
    const r = makeRound();
    cleanup = null; // 換下一輪時不要停掉總計時器
    show(`${header("find")}
      <div class="hud"><span>找到 <b>${found}</b> 個</span><span>⏱ 剩 <b id="tm">${left}</b> 秒</span></div>
      <div class="bar"><i id="bar" style="width:${100 * left / DURATION}%"></i></div>
      <div class="card target-box">請找出全部的 <span class="big" style="${isChar ? "font-family:serif" : ""}">${r.target}</span>（共 ${k} 個）</div>
      <div class="grid" style="grid-template-columns:repeat(${n},1fr)">${r.cells.map((v, i) => `<button class="cell" data-i="${i}" style="font-size:${n >= 7 ? 26 : n >= 6 ? 30 : 36}px;${isChar ? "font-family:serif;font-weight:700" : ""}">${v}</button>`).join("")}</div>`, false);
    bindQuit(() => { clearInterval(timer); quit(); });
    cleanup = () => clearInterval(timer);
    app.querySelectorAll(".cell").forEach(c => c.onclick = () => {
      if (c.classList.contains("hit")) return;
      if (r.cells[+c.dataset.i] === r.target) {
        c.classList.add("hit"); found++; r.remain--; beep(true);
        if (r.remain === 0) setTimeout(() => { if (left > 0) draw(); }, 350);
        const h = app.querySelector(".hud b"); if (h) h.textContent = found;
      } else { wrong++; beep(false); c.classList.add("miss"); setTimeout(() => c.classList.remove("miss"), 300); }
    });
  };
  draw();
  music.start();
  timer = setInterval(() => {
    left--; const e = app.querySelector("#tm"); if (e) e.textContent = left;
    const b = app.querySelector("#bar"); if (b) b.style.width = (100 * left / DURATION) + "%";
    if (left <= 0) {
      clearInterval(timer);
      const score = clamp(Math.round(100 * (found - wrong * 0.5) / expect), 5, 100);
      finish({ score, good: score >= 80, detail: `60 秒內找到 ${found} 個，點錯 ${wrong} 次` });
    }
  }, 1000);
  cleanup = () => clearInterval(timer);
}

/* ---------- 遊戲 4：記憶翻牌（1–30 級） ---------- */
const MEM_ICONS = ["🍎", "🐶", "🌸", "🚗", "⭐", "🍌", "🐟", "🎈", "🔔", "🍉", "🐢", "🏠", "⚽", "🎁", "🌙", "☂️", "🍇", "🐰", "🌻", "🚲", "☕", "🎵", "🍊", "🐼"];
function gameMemory(lv, finish, quit) {
  const pairs = lv <= 30 ? Math.min(18, 3 + Math.floor((lv - 1) * 15 / 29)) : Math.min(24, 18 + Math.floor((lv - 30) / 3));
  const cols = pairs <= 3 ? 3 : pairs <= 10 ? 4 : pairs <= 15 ? 5 : pairs <= 18 ? 6 : 7;
  const preview = Math.max(0, 3500 - lv * 130);
  const deck = shuffle(shuffle(MEM_ICONS).slice(0, pairs).flatMap(x => [x, x]));
  let open = [], matched = 0, moves = 0, lock = true;
  const fs = cols >= 7 ? 24 : cols >= 6 ? 28 : cols >= 5 ? 32 : 40;
  show(`${header("memory")}
    <div class="hud"><span>配對 <b id="mt">0</b> / ${pairs}</span><span>翻了 <b id="mv">0</b> 次</span></div>
    <p class="center muted" id="tip">${preview ? "先記住每張牌的位置…" : "翻開兩張一樣的牌"}</p>
    <div class="grid" style="grid-template-columns:repeat(${cols},1fr)">${deck.map((v, i) => `<button class="cell ${preview ? "" : "card-back"}" data-i="${i}" style="font-size:${fs}px">${preview ? v : ""}</button>`).join("")}</div>`, false);
  bindQuit(quit);
  music.start();
  const cells = [...app.querySelectorAll(".cell")];
  const hideAll = () => { cells.forEach(c => { c.textContent = ""; c.classList.add("card-back"); }); lock = false; const t = app.querySelector("#tip"); if (t) t.textContent = "翻開兩張一樣的牌"; };
  if (preview) { const to = setTimeout(hideAll, preview); cleanup = () => clearTimeout(to); } else lock = false;
  cells.forEach(c => c.onclick = () => {
    if (lock || c.classList.contains("hit") || open.includes(c)) return;
    c.classList.remove("card-back"); c.textContent = deck[+c.dataset.i]; open.push(c);
    if (open.length === 2) {
      moves++; app.querySelector("#mv").textContent = moves;
      const [a, b] = open;
      if (deck[+a.dataset.i] === deck[+b.dataset.i]) {
        a.classList.add("hit"); b.classList.add("hit"); open = []; matched++; beep(true);
        app.querySelector("#mt").textContent = matched;
        if (matched === pairs) setTimeout(() => {
          const score = clamp(Math.round(100 * Math.min(1, (pairs * 1.5) / moves)), 10, 100);
          finish({ score, good: moves <= pairs * 1.8, detail: `翻了 ${moves} 次完成 ${pairs} 組配對` });
        }, 500);
      } else {
        lock = true;
        setTimeout(() => { [a, b].forEach(x => { x.textContent = ""; x.classList.add("card-back"); }); open = []; lock = false; }, 900);
      }
    }
  });
}

/* ---------- 排行榜 ---------- */
let boardTab = "week";
const TABS = [["week", "本週"], ["game", "各遊戲"], ["total", "累積"], ["streak", "打卡"], ["progress", "進步"]];
// 計算某一個排行榜分頁的名次
function computeBoard(rows, tab, gsel) {
  const t = today(), ws = weekStart(t), lws = addDays(ws, -7);
  const best = {};
  rows.filter(r => GAMES[r.game]).forEach(r => { const k = `${r.player}|${r.played_on}|${r.game}`; if (!best[k] || best[k].score < r.score) best[k] = r; });
  const bests = Object.values(best);
  const names = Array.from(new Set(rows.map(r => r.player).concat(player)));
  const sumBy = f => { const m = {}; names.forEach(n => m[n] = 0); bests.filter(f).forEach(r => m[r.player] += r.score); return m; };
  let title = "", unit = "分", data = {}, note = "";
  if (tab === "week") { title = `本週總分（${zhDate(ws).split("（")[0]} 起，每週一歸零）`; data = sumBy(r => r.played_on >= ws); }
  else if (tab === "game") { title = `本週「${GAMES[gsel].name}」最高分`; names.forEach(n => data[n] = 0); bests.filter(r => r.played_on >= ws && r.game === gsel).forEach(r => data[r.player] = Math.max(data[r.player], r.score)); }
  else if (tab === "total") { title = "累積總分（每天每個遊戲取最高分）"; data = sumBy(() => true); }
  else if (tab === "streak") {
    title = "打卡天數（完成每日訓練）"; unit = "天";
    const ck = rows.filter(r => r.game === "checkin");
    names.forEach(n => data[n] = new Set(ck.filter(r => r.player === n).map(r => r.played_on)).size);
  } else if (tab === "progress") {
    title = "進步幅度（本週平均 vs 上週平均）";
    note = "上週也有玩才能比較；分數會依難度自動調整，等級提高也算進步喔";
    names.forEach(n => {
      const avg = (a, b) => { const xs = bests.filter(r => r.player === n && r.played_on >= a && r.played_on < b).map(r => r.score + (r.level - 1) * 10); return xs.length ? xs.reduce((x, y) => x + y, 0) / xs.length : null; };
      const now = avg(ws, addDays(ws, 7)), prev = avg(lws, ws);
      data[n] = now != null && prev != null ? Math.round(now - prev) : null;
    });
  }
  const list = Object.entries(data).sort((a, b) => (b[1] ?? -1e9) - (a[1] ?? -1e9));
  return { title, unit, note, list, bests };
}
const seenKey = (tab, gsel) => `seen_${player}_${tab}${tab === "game" ? "_" + gsel : ""}`;
const sameList = (a, b) => !!a && a.length === b.length && a.every((x, i) => x[0] === b[i][0] && x[1] === b[i][1]);
// 首頁背景檢查：本週排名跟上次看到的不一樣，就在「排行榜」按鈕上加紅點
function markBoardChanges(rows) {
  if (!player) return;
  const { list } = computeBoard(rows, "week", "read");
  const prev = store.get(seenKey("week"), null);
  const btn = nav.querySelector('[data-go="board"]');
  if (btn) btn.classList.toggle("dot", !!prev && !sameList(prev, list));
}

async function board() {
  if (!player) return pickPlayer();
  show(`<h1>🏆 排行榜</h1><p class="muted center">讀取中…</p>`, true, "board");
  const { rows, cloud, stale } = await allRecords();
  const t = today();
  const gsel = store.get("board_game", "read");
  const { title, unit, note, list, bests } = computeBoard(rows, boardTab, gsel);
  const key = seenKey(boardTab, gsel);
  const prev = store.get(key, null);
  const prevMap = new Map((prev || []).map((x, i) => [x[0], { v: x[1], i }]));
  const changed = prev && !sameList(prev, list);
  const fmt = v => v == null ? "—" : (boardTab === "progress" && v > 0 ? "+" : "") + v + " " + unit;
  const medal = i => ["🥇", "🥈", "🥉"][i] || `${i + 1}`;
  // 先依「上次看到的順序」排好，再用動畫移到新名次
  const startOrder = changed ? [...list].sort((a, b) => (prevMap.has(a[0]) ? prevMap.get(a[0]).i : 999) - (prevMap.has(b[0]) ? prevMap.get(b[0]).i : 999)) : list;
  const my7 = Array.from({ length: 7 }, (_, i) => addDays(t, i - 6)).map(d => ({ d, s: bests.filter(r => r.player === player && r.played_on === d).reduce((a, r) => a + r.score, 0) }));
  const mx = Math.max(100, ...my7.map(x => x.s));
  show(`
    <h1>🏆 排行榜</h1>
    ${cloud ? (stale ? `<p class="muted">（目前離線，顯示上次的資料）</p>` : "") : `<p class="muted">目前只顯示這支手機的成績。家人一起比賽要先設定雲端（請家人幫忙）。</p>`}
    <div class="tabs">${TABS.map(([k, l]) => `<button data-t="${k}" class="${boardTab === k ? "on" : ""}">${l}</button>`).join("")}</div>
    ${boardTab === "game" ? `<div class="tabs">${Object.entries(GAMES).map(([k, g]) => `<button data-gs="${k}" class="${gsel === k ? "on" : ""}">${g.icon} ${g.name}</button>`).join("")}</div>` : ""}
    <div class="card"><h3>${title}</h3>
      ${changed ? `<p class="center" id="chg" style="color:var(--primary-dark);font-weight:700">✨ 名次有變化喔！</p>` : ""}
      <div id="ranks">${startOrder.map(([n, v], i) => {
        const pv = prevMap.get(n);
        return `<div class="rank ${n === player ? "me" : ""} ${changed && !pv ? "newbie" : ""}" data-n="${esc(n)}"><span class="no">${medal(i)}</span><span class="nm">${iconOf(n, rows)} ${esc(n)} <span class="mv"></span></span><span class="val">${fmt(changed && pv ? pv.v : v)}</span></div>`;
      }).join("")}</div>
      ${note ? `<p class="muted">${note}</p>` : ""}</div>
    <div class="card"><h3>📈 ${iconOf(player)} ${esc(player)} 最近 7 天</h3>
      <div style="display:flex;align-items:flex-end;gap:6px;height:150px">${my7.map(x => `<div style="flex:1;text-align:center"><div style="font-size:15px">${x.s || ""}</div><div class="bar7" style="background:${x.d === t ? "var(--primary)" : "#f2b88d"};height:0;transition:height .8s ease;border-radius:6px 6px 0 0;min-height:3px" data-h="${Math.round(110 * x.s / mx)}"></div><div style="font-size:15px;color:var(--muted)">${+x.d.slice(8)}日</div></div>`).join("")}</div></div>`, true, "board");
  app.querySelectorAll("[data-t]").forEach(b => b.onclick = () => { boardTab = b.dataset.t; board(); });
  app.querySelectorAll("[data-gs]").forEach(b => b.onclick = () => { store.set("board_game", b.dataset.gs); board(); });
  requestAnimationFrame(() => app.querySelectorAll(".bar7").forEach(b => b.style.height = b.dataset.h + "px"));
  const box = app.querySelector("#ranks");
  if (!changed) {
    // 第一次看或沒有變化：一列一列淡入
    box.querySelectorAll(".rank").forEach((r, i) => { r.style.animation = `slideIn .45s ease ${i * 0.08}s both`; });
  } else {
    setTimeout(() => animateRanks(box, list, prevMap, fmt, medal), 700);
  }
  store.set(key, list);
  if (boardTab === "week") { const btn = nav.querySelector('[data-go="board"]'); if (btn) btn.classList.remove("dot"); }
}
// FLIP 動畫：記住舊位置 → 換成新順序 → 從舊位置滑到新位置，分數同時跳動
function animateRanks(box, list, prevMap, fmt, medal) {
  if (!box.isConnected) return;
  const rowsEl = new Map([...box.children].map(el => [el.dataset.n, el]));
  const before = new Map([...rowsEl].map(([n, el]) => [n, el.getBoundingClientRect().top]));
  list.forEach(([n]) => box.appendChild(rowsEl.get(n)));
  list.forEach(([n, v], i) => {
    const el = rowsEl.get(n), dy = before.get(n) - el.getBoundingClientRect().top, pv = prevMap.get(n);
    el.style.transition = "none"; el.style.transform = `translateY(${dy}px)`;
    if (el.classList.contains("newbie")) el.style.opacity = "0";
    requestAnimationFrame(() => requestAnimationFrame(() => {
      el.style.transition = "transform .9s cubic-bezier(.2,.8,.2,1.1), opacity .6s";
      el.style.transform = ""; el.style.opacity = "";
    }));
    const moved = pv ? pv.i - i : null;
    const mv = el.querySelector(".mv");
    if (moved > 0) { mv.innerHTML = `<b class="up">▲${moved}</b>`; el.classList.add("rise"); }
    else if (moved < 0) mv.innerHTML = `<b class="down">▼${-moved}</b>`;
    else if (!pv) mv.innerHTML = `<b class="new">🆕</b>`;
    // 分數數字往新數值跳
    const from = pv && typeof pv.v === "number" ? pv.v : 0, valEl = el.querySelector(".val");
    if (typeof v === "number" && from !== v) {
      const t0 = performance.now();
      const stepFn = now => { const k = Math.min(1, (now - t0) / 900); valEl.textContent = fmt(Math.round(from + (v - from) * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(stepFn); else valEl.classList.add("pop"); };
      requestAnimationFrame(stepFn);
    }
    setTimeout(() => { el.querySelector(".no").textContent = medal(i); }, 500);
  });
  if (list.length && rowsEl.get(list[0][0]) && prevMap.get(list[0][0]) && prevMap.get(list[0][0]).i > 0) setTimeout(() => toast(`👑 ${list[0][0]} 登上第一名！`, 2500), 1000);
}

/* ---------- 通知（網頁推播 + LINE） ---------- */
const myTZ = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Taipei"; } catch (e) { return "Asia/Taipei"; } };
const rpc = (fn, args) => fetch(sbBase() + "rpc/" + fn, { method: "POST", headers: sbHeaders(), body: JSON.stringify(args) });
// 回報暱稱與所在時區，雲端才知道「您那邊的 20:30」是什麼時候
function touchPlayer() { if (cloudOn() && player) rpc("touch_player", { p_player: player, p_tz: myTZ() }).catch(() => {}); }
const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const inLineApp = () => /Line\//i.test(navigator.userAgent);
const pushSupported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
function b64ToU8(b64) { const p = "=".repeat((4 - b64.length % 4) % 4), s = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(s, c => c.charCodeAt(0)); }
async function enablePush() {
  if (!pushSupported()) throw new Error(inLineApp() ? "LINE 裡面的瀏覽器不支援通知，請改用 Chrome 或 Safari 打開" : isIOS() && !isStandalone() ? "iPhone 要先把網站「加入主畫面」，再從主畫面的圖示打開" : "這個瀏覽器不支援通知");
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("通知被拒絕了。可以到手機設定裡，把這個網站的通知打開");
  const reg = await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToU8(CFG.VAPID_PUBLIC_KEY) });
  const j = sub.toJSON();
  const r = await rpc("save_push_sub", { p_player: player, p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth });
  if (!r.ok) throw new Error("連線失敗，請稍後再試");
  store.set("push_on", true); touchPlayer();
}
async function disablePush() {
  try { const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription(); if (sub) { await rpc("remove_push_sub", { p_endpoint: sub.endpoint }); await sub.unsubscribe(); } } catch (e) {}
  store.set("push_on", false);
}
function notifyCard() {
  const lineId = (CFG.LINE_OA_ID || "").trim();
  const lineUrl = lineId ? `https://line.me/R/oaMessage/${encodeURIComponent(lineId)}/?${encodeURIComponent("綁定 " + player)}` : "";
  const pushOn = store.get("push_on", false) && pushSupported() && Notification.permission === "granted";
  return `<div class="card"><h3>📣 提醒與頒獎通知</h3>
    <p class="muted">每天晚上 8:30 還沒玩會提醒您；週日晚上 10 點公布本週前三名 🏆（依您所在的時區）</p>
    <p><b>① LINE 通知</b></p>
    ${lineUrl ? `<a class="btn green small" href="${lineUrl}" target="_blank" rel="noopener">💬 加 LINE 好友並綁定「${esc(player)}」</a><p class="muted" style="font-size:.75rem">按下後會打開 LINE，直接按「傳送」就完成綁定</p>` : `<p class="muted">（LINE 官方帳號設定中，完成後這裡會出現按鈕）</p>`}
    <p style="margin-top:14px"><b>② 手機通知</b></p>
    ${pushOn ? `<p class="feedback ok">✅ 這支手機已開啟通知</p><button class="btn secondary small" id="poff">關閉這支手機的通知</button>`
      : `<button class="btn small" id="pon">🔔 開啟這支手機的通知</button>
         ${isIOS() && !isStandalone() ? `<p class="muted" style="font-size:.75rem">iPhone：請先按 Safari 下方的「分享」→「加入主畫面」，再從主畫面的「動動腦」圖示打開，才能開啟通知</p>` : ""}
         ${inLineApp() ? `<p class="muted" style="font-size:.75rem">您現在是在 LINE 裡面開網頁，這裡不能開通知；請按右上角「⋯」→「用預設瀏覽器開啟」</p>` : ""}`}
    <p id="pmsg" class="feedback no"></p></div>`;
}
function bindNotifyCard() {
  const on = app.querySelector("#pon"), off = app.querySelector("#poff"), msg = app.querySelector("#pmsg");
  if (on) on.onclick = async () => { on.disabled = true; on.textContent = "設定中…"; try { await enablePush(); toast("✅ 通知已開啟"); settings(); } catch (e) { msg.textContent = e.message; on.disabled = false; on.textContent = "🔔 開啟這支手機的通知"; } };
  if (off) off.onclick = async () => { await disablePush(); toast("已關閉通知"); settings(); };
}

/* ---------- 設定 ---------- */
function settings() {
  const f = store.get("font", 22), rate = store.get("rate", 0.85), lv = levels();
  show(`
    <h1>⚙️ 設定</h1>
    <div class="card"><h3>目前使用者：${iconOf(player)} ${esc(player)}</h3><div class="row"><button class="btn secondary small" id="ic">換圖案</button><button class="btn secondary small" id="sw">換人</button></div></div>
    <div class="card"><h3>字的大小</h3><div class="row">${[[18, "小"], [22, "中"], [27, "大"]].map(([v, l]) => `<button class="btn small ${f === v ? "green" : "secondary"}" data-f="${v}">${l}</button>`).join("")}</div><p class="muted">目前：${f >= 27 ? "大" : f >= 22 ? "中" : "小"}</p></div>
    <div class="card"><h3>朗讀速度</h3><div class="row"><button class="btn secondary small" data-r="0.7">慢</button><button class="btn secondary small" data-r="0.85">普通</button><button class="btn secondary small" data-r="1">快</button></div>
      <button class="speak" id="test">🔊 試聽</button></div>
    ${cloudOn() ? notifyCard() : ""}
    <div class="card"><h3>🎵 背景音樂</h3><p class="muted">一般頁面是輕柔音樂，玩遊戲時換成輕快音樂</p>
      <div class="row"><button class="btn small ${music.on() ? "green" : "secondary"}" data-m="1">開</button><button class="btn small ${music.on() ? "secondary" : "green"}" data-m="0">關</button></div>
      <p class="muted">音量</p><div class="row">${[[0.3, "小"], [0.6, "中"], [1.1, "大"]].map(([v, l]) => `<button class="btn small ${store.get("music_vol", 0.6) === v ? "green" : "secondary"}" data-mv="${v}">${l}</button>`).join("")}</div>
      <div class="row"><button class="speak" id="mcalm">▶ 試聽輕柔</button><button class="speak" id="mgame">▶ 試聽輕快</button></div>
      <p class="muted" style="font-size:0.75rem">聽不到的話，請確認手機沒有開靜音、音量有調大</p></div>
    <div class="card"><h3>🔔 按鈕與答題音效</h3><div class="row"><button class="btn small ${sfxOn() ? "green" : "secondary"}" data-s="1">開</button><button class="btn small ${sfxOn() ? "secondary" : "green"}" data-s="0">關</button></div></div>
    <div class="card"><h3>遊戲等級</h3>${Object.entries(GAMES).map(([k, g]) => `<p>${g.icon} ${g.name}：第 ${lv[k]} 級</p>`).join("")}<p class="muted">等級會依表現自動調整（目前 1–${maxLv()} 級；有人破到 ${maxLv() - 5} 級會自動再加 ${STEP_LV} 級）</p></div>
    <p class="muted center">${cloudOn() ? "☁️ 雲端排行榜：已連線" : "📱 成績只存在這支手機"}</p>
    <div class="card" style="text-align:center">
      <h3>ℹ️ 關於「動動腦．每日一下」</h3>
      <p>版本：${VERSION}</p>
      <p>作者：${esc(CFG.AUTHOR || "leo88359")}</p>
      <p id="upd" class="muted"></p>
      ${CFG.GITHUB ? `<a class="btn secondary small" href="${esc(CFG.GITHUB)}" target="_blank" rel="noopener">🐙 到 GitHub 看原始碼</a>` : ""}
      <p class="muted" style="font-size:16px">古文、詩詞與散文選自公有領域作品；時事與好文導讀皆標註出處</p>
    </div>`, true, "settings");
  fetch("data/news/manifest.json", { cache: "no-cache" }).then(r => r.json()).then(m => { const e = app.querySelector("#upd"); if (e && m.dates && m.dates.length) e.textContent = `閱讀題庫已準備到 ${zhDate(m.dates[m.dates.length - 1])}`; }).catch(() => {});
  app.querySelector("#ic").onclick = changeIcon;
  app.querySelector("#sw").onclick = () => { store.set("player", null); player = null; pickPlayer(); };
  app.querySelectorAll("[data-f]").forEach(b => b.onclick = () => { store.set("font", +b.dataset.f); applyFont(); settings(); });
  app.querySelectorAll("[data-r]").forEach(b => b.onclick = () => { store.set("rate", +b.dataset.r); speak("您好，這是朗讀速度測試。"); });
  app.querySelector("#test").onclick = () => speak("您好，今天也一起動動腦吧！");
  app.querySelectorAll("[data-m]").forEach(b => b.onclick = () => { store.set("music", b.dataset.m === "1"); music.refresh(); settings(); });
  app.querySelectorAll("[data-mv]").forEach(b => b.onclick = () => { store.set("music_vol", +b.dataset.mv); music.refresh(); settings(); });
  app.querySelectorAll("[data-s]").forEach(b => b.onclick = () => { store.set("sfx", b.dataset.s === "1"); settings(); });
  app.querySelector("#mcalm").onclick = () => music.preview("calm");
  bindNotifyCard();
  app.querySelector("#mgame").onclick = () => music.preview("game");
}

/* ---------- 啟動 ---------- */
applyFont();
if ("speechSynthesis" in window) speechSynthesis.onvoiceschanged = () => {};
if ("serviceWorker" in navigator) {
  const hadCtrl = !!navigator.serviceWorker.controller;
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (hadCtrl && !reloaded) { reloaded = true; location.reload(); } });
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).then(r => r.update()).catch(() => {}));
}
flushQueue();
if (player) { updateCap(Math.max(...Object.values(levels()))); touchPlayer(); }
home();
const checkBoard = () => allRecords().then(r => { markBoardChanges(r.rows); return r; });
checkBoard().then(() => { if (!nav.hidden && app.querySelector(".game-tile")) home(); }).catch(() => {});
setInterval(() => { if (!document.hidden) checkBoard().catch(() => {}); }, 120000); // 每 2 分鐘看看家人有沒有新成績
})();
