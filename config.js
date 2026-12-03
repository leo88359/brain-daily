// ===== 動動腦．每日一下 設定檔 =====
// 稱呼與頭像由使用者第一次打開時自己設定，不需要在這裡填
// Supabase：填入 Project URL 與 anon public key 後，成績會上雲端並開啟家人排行榜
//    兩個欄位留空時，成績只存在這支手機裡（照樣可以玩）
window.BRAIN_CONFIG = {
  APP_NAME: "動動腦．每日一下",
  SUPABASE_URL: "https://xxjzefmqjbzbvxlmjpzh.supabase.co",
  // 公開金鑰（publishable key），本來就設計給網頁使用；資料表已開啟 RLS，只能新增與讀取
  SUPABASE_ANON_KEY: "sb_publishable_jrDmG4pYgdj9AsOzhObLEQ_6UoM58uv",
  AUTHOR: "leo88359",
  GITHUB: "https://github.com/leo88359/brain-daily",
  TIMEZONE: "Asia/Taipei"
};
