# 再雇用〜65歳〜年金受給 移行シミュレーター

手取り・働き方・旅行予算を月ごと、年ごとに試算し、家族や友人と共有できるWebアプリです。
画面は GitHub Pages、保存とAIは Google Apps Script（GAS）で動きます。

## 1. 全体構成

```
ブラウザ（GitHub Pages）
  │  計算はすべてブラウザ内（js/engine.js）
  │  POST { action, token, data }
  ▼
GAS ウェブアプリ（gas/）
  ├─ スプレッドシート … 会員・試算・予定・共有・記録
  ├─ Google Drive ……… 写真・CSV（非公開のまま保存）
  └─ Gemini API ………… 相談・要約・写真の読み取り・読み上げ（キー1→2→3）
```

```
nenkin-ikou-sim/
├─ index.html
├─ css/style.css
├─ js/
│  ├─ config.js            ★ GAS_URL とバージョンはここだけ
│  ├─ config.example.js    config.js の見本
│  ├─ rates.js             税・保険・年金の制度データ（年度更新はここだけ）
│  ├─ engine.js            計算エンジン
│  ├─ state.js             状態管理
│  ├─ api.js               GASとの通信
│  ├─ charts.js            グラフ
│  ├─ speech.js            音声入力・読み上げ
│  ├─ ui.js                画面部品
│  ├─ app.js               起動と画面切り替え
│  └─ views/               auth / simulate / result / events / media / share / shared / ai / account / guide
├─ gas/                    GASのコード（7ファイル＋appsscript.json）
├─ gas-ikkatsu/Code_all.gs 上の7ファイルを1つにまとめたもの（コピペ用）
└─ tests/engine.test.mjs   計算の検算（node tests/engine.test.mjs）
```

## 2. GASの設定（初回）

1. https://script.google.com で「新しいプロジェクト」を作る。
2. `gas-ikkatsu/Code_all.gs` の中身を、`コード.gs` に全部貼り付ける。
   - ファイルを分けて管理したい場合は、代わりに `gas/` の7ファイルを作って貼り付ける。**両方は入れない。**
3. 「プロジェクトの設定」で「appsscript.json をエディタで表示する」をオンにし、`gas/appsscript.json` の中身に置き換える。
4. 「プロジェクトの設定 → スクリプト プロパティ」に追加する。

| プロパティ | 値 | 必須 |
|---|---|---|
| `SPREADSHEET_ID` | 使いたいスプレッドシートのID。入れなければ `setup` が新しく作る | 自動可 |
| `ADMIN_EMAILS` | 管理者のメール。複数はカンマ区切り | ○ |
| `GEMINI_API_KEY_1` | 第1優先のキー | AIを使うなら○ |
| `GEMINI_API_KEY_2` / `_3` | 第2・第3優先のキー | 任意 |
| `APP_URL` | 公開ページのURL（メールに載せる） | ○ |
| `DRIVE_FOLDER_ID` | 写真の保存先。なければ `setup` が作る | 自動可 |
| `MODEL_MAP_JSON` | モデルの差し替え。例 `{"neon":["gemini-4-neon","gemini-helium"]}` | 任意 |
| `CARBON_FOR_ALL` | `true` で全会員にCarbonを開放 | 任意 |
| `AI_DAILY_LIMIT` | 1人あたりのAI利用回数の目安（初期値60） | 任意 |

5. 関数 `setup` を選んで「実行」し、権限を許可する。シートと保存先が作られる。
6. 関数 `checkSettings` を実行し、キーとモデルが使えるかをログで確かめる（キーの中身は表示されない）。
7. 「デプロイ → 新しいデプロイ → ウェブアプリ」で、実行ユーザー「自分」、アクセス「全員」を選ぶ。
8. 表示されたURL（`…/exec`）をコピーする。

> **GASのコードを直したら**、「デプロイを管理 → 鉛筆 → バージョン：新バージョン → デプロイ」まで行わないと反映されません。この方法ならURLは変わりません。

## 3. GitHubの設定

1. `js/config.js` の `GAS_URL` に、コピーしたURLを入れる。
2. GitHubで `nenkin-ikou-sim` リポジトリを作り、**このフォルダの中身**をアップロードする（`index.html` が一番上に来る形）。
3. 「Settings → Pages」で、Branch を `main`、フォルダを `/ (root)` にして保存する。
4. 数分後に `https://kenken6291.github.io/nenkin-ikou-sim/` で開く。

コマンドで行う場合：

```bash
git init -b main
git add .
git commit -m "移行シミュレーター v1.5.0"
git remote add origin https://github.com/kenken6291/nenkin-ikou-sim.git
git push -u origin main
```

画面を更新するときは、`js/config.js` の `APP_VERSION` と、ファイル内の `?v=1.5.0` を、全ファイル一括置換で同じ番号に上げる（更新直後に新旧のファイルが混ざるのを防ぐため）。

## 4. 管理者になる手順

登録画面では、他人のメールアドレスでも登録できてしまいます。そのため、**メールを受け取れることを確かめた人だけ**を管理者として扱います。

1. `ADMIN_EMAILS` に入れたメールで会員登録する。
2. ログイン画面の「パスワードを忘れた」から仮パスワードを送る。
3. 届いた仮パスワードでログインし、パスワードを決める。
4. 右上の名前を押すと「会員の管理」が出る（Carbonの許可、利用停止）。

## 5. シートの構成

| シート | 列 |
|---|---|
| Users | userId, memberCode, email, nickname, passHash, salt, tempHash, tempExpires, tempByMail, mustChange, emailVerified, status, carbon, agreedAt, termsVersion, settingsJson, createdAt, lastLoginAt |
| Sessions | tokenHash, userId, expiresAt, createdAt |
| Simulations | simId, ownerId, title, paramsJson, summaryJson, visibility, shareDetail, shareToken, createdAt, updatedAt |
| Events | eventId, ownerId, simId, date, endDate, title, place, lat, lng, budget, category, memo, fileId, linkUrl, source, createdAt, updatedAt |
| Shares | shareId, ownerId, simId, targetUserId, active, updatedAt |
| Contacts | contactId, ownerId, targetUserId, label, createdAt |
| Media | mediaId, ownerId, simId, eventId, title, kind, url, memo, createdAt, updatedAt |
| Files | fileId, ownerId, simId, kind, name, mime, size, createdAt |
| AuditLogs | at, userId, action, result, detail |

- `visibility`：private（非公開・初期値）／link（リンクを知っている人）／members（登録会員）／selected（選んだ会員）
- `shareDetail`：summary（概要だけ・初期値）／full（入力内容もすべて）
- 列の順番は変えないでください。

## 6. Geminiのモード

| 画面の名前 | モデル（左から順に試す） | 無料枠 |
|---|---|---|
| 自動モード | Heliumを使い、重い相談のときは思考レベルを上げる | あり |
| 日々の暮らしをサポート（ヘリウム） | gemini-helium → gemini-3.5-flash-lite | あり |
| 詳細な分析（Neon） | gemini-4-neon → gemini-helium | なし（有料キーが必要） |
| コードと複雑な作業（Carbon・鍵付き） | gemini-4-carbon → gemini-4-neon → gemini-helium | なし（有料キーが必要） |

- 思考レベルは、低=low、標準=medium、高=high として送ります。
- 無料キーだけの場合、NeonとCarbonは自動でHeliumが答えます。
- 使ったキーの順位（primary / secondary / tertiary）とモデル名は、GASの実行ログと AuditLogs に残ります。
- 読み上げは、本文と話し方の指定を別の欄で送ります。さらに前置きの文を取り除くので、指示文が声に出ません。

## 7. 計算の前提

- 令和8年度の制度をもとにした概算です。数字は `js/rates.js` にまとめてあります。毎年4月（年金・保険料）と8月（雇用保険）に見直してください。
- 含むもの：在職老齢年金（月65万円）、繰上げ・繰下げ、60歳以降の加入による年金の増加、高年齢雇用継続給付（昭和40年4月1日以前の生まれは最大15%、あとは最大10%）、所得税、前年所得による住民税、協会けんぽ・国保・任意継続・後期高齢者医療、介護保険。
- 配偶者（任意）：年齢、基礎年金・厚生年金、受給開始年齢、仕事（額面・賞与・勤務日数・何歳から何歳まで。8件まで）を入れると、世帯の手取りになります。配偶者控除・配偶者特別控除、加給年金の終わる月、健康保険の扶養、60歳未満の国民年金、介護保険の段階を、2人の年齢と所得から判定します。
- 貯蓄の利率（年%）：利息から20.315%の税を引き、年末に貯蓄へ足す。手取りと旅行予算には入れない。
- 物価上昇率（年%）：生活費、旅行の取り崩し額と上限を毎年増やす。賃金と予定の費用は変えない。年金は「年金の改定率」で別に指定する。
- 死亡年の想定（任意・本人／配偶者）：その年の12月で収入と負担を止め、残された人の遺族厚生年金、生活費の割合、税・保険料を計算し直す。
- 大きい出費（任意・50件まで）：年と金額を入れると、その年の6月に貯蓄から引く。
- 含まないもの：特別支給の老齢厚生年金、障害年金、遺族基礎年金、中高齢寡婦加算、寡婦控除、相続税、振替加算、配偶者の高年齢雇用継続給付、医療費控除、退職金の税金。
- 国保・後期高齢者医療・介護保険は目安です。市区町村の通知書に合わせて「料率の調整」で直せます。

## 8. うまく動かないとき

| 症状 | 確かめること |
|---|---|
| 「サーバーにつながりませんでした」 | GASのアクセスが「全員」か。URLの最後が `/exec` か |
| 「初期設定がまだです」 | `setup` を実行したか |
| GASを直したのに変わらない | 「新バージョン」でデプロイしたか |
| 「AIを利用できませんでした」 | `checkSettings` のログ |
| マイクが動かない | ChromeかSafariで開き、マイクを許可したか。LINEの中のブラウザでは使えないことがある |
| 空撮が表示されない | Driveの共有が「リンクを知っている全員」か |
