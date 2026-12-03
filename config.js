// ===== 動動腦．每日一下 設定檔 =====
// 1) 家人名單：長輩第一次打開時點自己的名字即可，之後會自動記住
// 2) Supabase：填入 Project URL 與 anon public key 後，成績會上雲端並開啟家人排行榜
//    兩個欄位留空時，成績只存在這支手機裡（照樣可以玩）
window.BRAIN_CONFIG = {
  APP_NAME: "動動腦．每日一下",
  PLAYERS: [
    { name: "阿公", icon: "👴" },
    { name: "阿嬤", icon: "👵" }
  ],
  SUPABASE_URL: "",
  SUPABASE_ANON_KEY: "",
  TIMEZONE: "Asia/Taipei"
};
