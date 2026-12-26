/**
 * config.js — 公開環境の設定（GitHubに置いてよい情報だけ）
 * GASのURLを差し替えるときは GAS_URL の1行だけ直します。
 * スプレッドシートID、管理者メール、Geminiのキーは絶対に書かないでください（GAS側で管理します）。
 */
window.APP_CONFIG = {
  GAS_URL: 'https://script.google.com/macros/s/AKfycbyq9jhK2V9WAUTQCWgz4JoZNboweySndK71GDl71VU8qonHpO36arI8mifrlzmTgokq_g/exec',
  APP_VERSION: 'v1.5.2',
  APP_NAME: '再雇用〜65歳〜年金受給 移行シミュレーター',

  // 最初に選ばれているモードと思考レベル（auto / helium / neon / carbon、low / standard / high）
  DEFAULT_MODE: 'helium',
  DEFAULT_THINKING: 'low',

  // 画面に出す名前。実際のモデル名は GAS の Config.gs（または MODEL_MAP_JSON）で差し替え
  MODES: [
    { id: 'auto', name: '自動モード', model: '', note: 'ユーザーのニーズに適応' },
    { id: 'helium', name: '日々の暮らしをサポート', model: 'ヘリウム', note: 'ふだんの相談や要約に', isNew: true },
    { id: 'neon', name: '詳細な分析', model: 'Neon', note: 'じっくり比べたいときに' },
    { id: 'carbon', name: 'コードと複雑な作業', model: 'Carbon', note: '管理者が許可した会員のみ', locked: true },
  ],
  THINKING: [
    { id: 'low', name: '低', note: '高速かつ効率的' },
    { id: 'standard', name: '標準', note: 'バランスを取って詳しく' },
    { id: 'high', name: '高', note: '徹底的に詳しく' },
  ],
};
