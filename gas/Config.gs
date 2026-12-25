/**
 * Config.gs — 設定
 * 秘密の値はここに書かず、必ず「プロジェクトの設定 → スクリプト プロパティ」に入れます。
 *   SPREADSHEET_ID     保存先スプレッドシートのID（空なら setup が自動作成）
 *   ADMIN_EMAILS       管理者メール（カンマ区切り）
 *   GEMINI_API_KEY_1〜3  Geminiのキー（1から順に使う）
 *   APP_URL            公開ページのURL（メールの案内に使う）
 * 任意：
 *   DRIVE_FOLDER_ID    写真などの保存先（空なら setup が自動作成）
 *   MODEL_MAP_JSON     モデル名の差し替え 例 {"helium":["gemini-helium"]}
 *   CARBON_FOR_ALL     true にすると全会員が Carbon を使える
 *   AI_DAILY_LIMIT     1人1日あたりのAI利用回数（初期値60）
 */
var CONFIG = {
  APP_NAME: '再雇用〜65歳〜年金受給 移行シミュレーター',
  API_VERSION: 'v1.0.0',
  TERMS_VERSION: '2026-12',
  HASH_ROUNDS: 200,
  SESSION_DAYS: 14,
  SESSION_HOURS_SHORT: 12,
  TEMP_PASSWORD_HOURS: 24,
  MAX_PHOTO_BYTES: 6 * 1024 * 1024,
  MAX_SIMS: 30,
  AI_DAILY_LIMIT: 60,

  // 画面のモード → Geminiのモデル（左から順に試す）
  MODELS: {
    helium: ['gemini-helium', 'gemini-3.5-flash-lite'],
    neon: ['gemini-4-neon', 'gemini-helium'],
    carbon: ['gemini-4-carbon', 'gemini-4-neon', 'gemini-helium'],
    vision: ['gemini-helium', 'gemini-3.5-flash-lite'],
    tts: ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts']
  },
  THINKING: { low: 'low', standard: 'medium', high: 'high' },
  TTS_VOICE: 'Kore'
};

function prop_(key, fallback) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  return v === null || v === undefined || v === '' ? fallback : v;
}

function models_(name) {
  var map = CONFIG.MODELS;
  try {
    var over = JSON.parse(prop_('MODEL_MAP_JSON', '{}'));
    if (over[name] && over[name].length) return [].concat(over[name]);
  } catch (e) { console.warn('MODEL_MAP_JSON の書式が正しくありません'); }
  return map[name] || map.helium;
}

/** 利用者に見せてよいエラー */
function AppError(code, message) {
  this.name = 'AppError';
  this.code = code;
  this.message = message;
}
AppError.prototype = Object.create(Error.prototype);

function fail_(code, message) { throw new AppError(code, message); }
