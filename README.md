# AOI 5 Whys ラリー（高校生向け / GAS＋スプシ＋Gemini API）

2026-11-30 着手。AOIの社内アプリ3本目。出発点の文から「なぜ？」を5層掘り、AIが最深層のキーワード仮説を返す。
進め方は大学カードクイズ（`apps-script/univ-quiz/`）・自己分析ゲーム（`apps-script/self-analysis/`）と同じ。

## 分担

| | Gemini | Claude |
|---|---|---|
| 担当 | UIデザイン（見た目・地層の演出・画面遷移） | Code.js、スプシ連携、Gemini API、clasp での公開 |
| 持つファイル | ドライブ `01_UI案/` の中だけ | ドライブ `02_本番/` と、このフォルダ |
| 触らないもの | `02_本番/` | `01_UI案/`（読むだけ） |

UIの原本は Gemini の `_ui/5_whys.html`（ドライブ直下の `5_whys.html`、2026-11-29）。
Gemini が途中まで作った試作（スプシ `5Whysラリー` に紐づいたスクリプト。名前を集める・2.5-flash・キーをURLに載せる）は**使わない**。シートも本番は別に作る。

## 受け渡し

1. Gemini が `01_UI案/` に新しい版を置く → 湯山さんが Claude に一言伝える（自動では拾わない）
2. Claude が差分だけを本番版に取り込む（Tailwind のクラスを変えたら `_dev/build_css.sh` で Styles.html を作り直す）
3. 公開したものの写しを `02_本番/` に置く

- **コードの正本はこのフォルダ。** ドライブの `02_本番/` は写し
- **記録のスプシは共有ドライブに置かない。** 高校生の自由記述が入るため、湯山さんのマイドライブ・共有なし

## ドライブ

共有ドライブ `23_社内使用アプリ/02_5Whysラリー/`（`1RI_LbfoyEoJGSJYGxHjXMWLztzlLpzVk`）

| フォルダ | 持ち主 | ID |
|---|---|---|
| `01_UI案/` | Gemini | `1rW-Qp8R4huBlk7qqp265gET3-6_fndVO` |
| `02_本番/` | Claude | `1VLMwLjYtZcIEcdiru-o10NOms2WIVfzV` |
| `03_仕様・メモ/` | 共通 | `1jzhuxj1IqS0f_ibzn6mKlYBlUV3FJuBA` |

## GitHub

https://github.com/ksk-yuyama/5whys （非公開・湯山さん個人）。**このフォルダだけ**を送る。aoi-marketing のルートで：

```bash
git subtree push --prefix=apps-script/5whys 5whys main
```

`git push` で main を送らない（マーケのリポジトリ全体が出る）。

## 構成

アプリは1つ（参加者用だけ）。ファシリテーター画面は作っていない。イベントの開け閉め・出発点の例はシートで直接行う。

| ファイル | 中身 |
|---|---|
| `Code.js` | doGet、getEventInfo／submitRun／getMyResult／saveSeed（誰でも呼べる）、setupSheets／testGemini／listModels（エディタで実行） |
| `Ai.js` | Gemini の呼び出し（自己分析ゲームと同じ）と、返事の点検 |
| `Prompt.js` | プロンプトと、要確認にする言い回し（`NG_PATTERNS`） |
| `index.html` | UI（Gemini 原本に下の直しを入れたもの） |
| `Styles.html` | `index.html` で使う Tailwind のクラスだけを書き出したCSS（自動生成。直接直さない） |
| `Logo.html` | 公式ロゴ（自己分析ゲームと同じ Data URI） |
| `_ui/` | Gemini の原本（デプロイしない） |
| `_dev/` | ローカル確認用（デプロイしない。`.claspignore` で除外） |

- 参加者のURL：`…/exec?event=イベントID`。受付中（`is_open` にチェック）のイベントにしか記録できない（反映まで最大30秒）
- 面談で使うときも、`mendan` などのイベントを1行作って開けておく
- `?event=` のないURLは「URLを確認してください」を出す（既定のイベントは作らない。2026-11-30 湯山さん決定）
- 名前・メールアドレスは集めない。端末ごとの乱数ID（`client_id`）と、探検1回ごとの乱数ID（`run_id`）で記録する。1端末1イベント10回まで
- 入力はスマホの中に一時保存する（再読み込み・タブ切り替えでも続きから）
- **AIのヒントは結果画面でその場に出す。** サーバーが Gemini を呼ぶ（キーは画面に出ない）。1分あたり8回まで（`GEMINI_RPM`）。超えた人は順番待ちで8秒おきに再試行し、約2分で出なければ本人の言葉だけで見せる
- AIが返すのは「キーワード1〜3個」と「仮説コメント」だけ。点検（断定・保証・学部・志望理由・合格の言い回し、長さ、AIの要確認）に当たったら「要確認」にして**画面に出さない**
- 深刻な悩み（いじめ・自傷・家庭のつらさ）が書かれていたら、AIは要確認にする（`review_reason` に「深刻な悩みの可能性」）。画面には「スタッフや信頼できる大人に話してみてね」を出す

### Gemini 原本からの直し（2026-11-30 湯山さん了承・#1〜#12）

| # | 直し |
|---|---|
| 1・3 | Gemini をブラウザから直接呼ばない。サーバーから、キーはスクリプト プロパティ＋ヘッダー |
| 2 | モデルは `gemini-flash-lite-latest`（`GEMINI_MODEL` で切替） |
| 4 | 名前を集めない。同意のチェック、「名前・学校名・連絡先は書かないでね」、プライバシーポリシーへのリンク |
| 5 | サーバーで入力を検証（文字数・層の数・受付中のイベント・回数）。数式インジェクション対策 |
| 6 | 単独のスクリプト（clasp）。シートIDはスクリプト プロパティ |
| 7 | AIの返事を点検して、通ったものだけ出す |
| 8 | 記録は結果画面で1回。種は「持ち帰る」を押したときに、本人が埋めた版を保存 |
| 9 | Tailwind CDN と Google Fonts をやめ、Styles.html とヒラギノに |
| 10 | 地層の演出は残し、ボタン・ロゴだけAOI（`#0A6BAA` の面に白文字、暗い面では `#38b6ff` の面に `#12243D`） |
| 11 | 出発点の例はシートのイベントごとに。例がないタブは出さない。フッターの「プロトタイプ」表記を削除 |
| 12 | タイマーの既定は「じっくり」（60秒・45秒は選べる） |
| 種 | **AIは志望理由の文を書かない（案A）。** 本人が書いた言葉（出発点・最深層）をそのまま並べた枠を出し、最後の「＿＿＿」を本人が埋める。埋めないとコピーできない。理由：小澤「その子の言葉で書かれていない志望理由書は、人生につながる第一歩にはならない」 |

### スプレッドシート `2026_MK_5Whysラリー`（湯山さんのマイドライブ・共有なし）

| シート | 列 |
|---|---|
| イベント | `event_id` `name` `date` `is_open` `presets_keyword` `presets_strength`（例を改行区切りで。空ならそのタブは出ない）`memo` |
| 記録 | `submitted_at` `event_id` `client_id` `run_id` `consent` `origin_source`（custom／keyword／strength）`origin_text` `reached_layer` `stuck_layer`（5層まで降りたら空）`why_1〜5` `stuck_draft` `timer_sec` `duration_sec` `ai_status`（未処理／処理中／完了／要確認／エラー）`needs_review` `review_reason` `keywords` `hypothesis` `ai_at` `ai_raw` `seed_final` `seed_saved_at` |

### ローカル確認

`python3 _dev/build_preview.py` → `_dev/preview.html?event=test`（本物の Code.js をモックのシートで動かす。シートはブラウザに保存）
`?reset=1`（シートを初期化。画面の続きは localStorage を消す）`?ai=ng|review|bad|error`（AIの返事を変える）`?nokey=1` `?rpm=0`（順番待ち）`?fail=submitRun` `?event=closed1`

CSSを作り直す：`sh _dev/build_css.sh`（tailwindcss@3.4.17 を npx で取得）

## 初回の公開手順（湯山さんのアカウントで）

1. このフォルダで `clasp create --type standalone --title "AOI 5 Whys ラリー" --rootDir .` → `appsscript.json` を戻して `clasp push --force`
2. エディタで `setupSheets` を実行（権限の承認）→ ログのシートを開いて確認
3. スクリプト プロパティに `GEMINI_API_KEY` を入れる → エディタで `testGemini`
4. デプロイ → ウェブアプリ／次のユーザーとして実行＝自分／アクセス＝全員
5. スマホで `…/exec?event=test` を一通り試す。本番のイベントはシートに1行足して `is_open` にチェック

更新するとき：`clasp push` → `clasp create-deployment -i <デプロイID> -d "説明"`（URLを変えない）

## 公開中

| 項目 | 値 |
|---|---|
| エディタ | https://script.google.com/d/168LAxvPfwV6WqXkIwVSWo6qYr4X32B5mAW5RTRxke2FJCAgmnuYbiieD/edit （2026-11-30 clasp create・push 済み） |
| 参加者のURL | https://script.google.com/macros/s/AKfycby5xQZLjA4-V_wrvNKtcRctVGYiiTGZfEhm88G4dx7DlL8bLVOFRn1a_hqUnK6i3mpTyQ/exec?event=イベントID |
| デプロイID | `AKfycby5xQZLjA4-V_wrvNKtcRctVGYiiTGZfEhm88G4dx7DlL8bLVOFRn1a_hqUnK6i3mpTyQ`（@2 2026-11-30） |
| シート | `2026_MK_5Whysラリー`（`10K0CWipLUG273VLT9ajX6MY04HrvvmFwZnMF4fdRbDM`。湯山さんのマイドライブ・共有なし） |
| ドライブ `02_本番/` の写し | `index.html` `Code.js` `README.md`（2026-11-30） |

- 2026-11-30 公開版で確認済み：`test` イベントの読み込み、5層まで降りる、本物の Gemini（約30秒で完了。キーワード3つ・仮説コメント）、種を埋めて保存。スマホ実機は未確認
- 2026-11-30 「記録」シートにチェックボックスの入力規則を付けたら、空の行に FALSE が入り、最初の記録が1001行目に入った。入力規則を外して空の行を消し、`setupSheets` からも外した（イベントの `is_open` だけ残す）

## 未決

1. ファシリテーター画面（イベントの開け閉め・記録の一覧）を作るか。いまはシートで直接
2. 同意文の文面（法務の確認）。自己分析ゲームと同じ課題
3. 要確認（深刻な悩みの可能性）になった記録を、誰がいつ見るか。匿名なので本人には連絡できない
4. 自己分析ゲームの結果（3つの文）から出発点を選べるようにするか（いまはイベントごとの例だけ）
