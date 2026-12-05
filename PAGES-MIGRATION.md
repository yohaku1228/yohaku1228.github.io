# MoneyFlow Manager Pages移行

公開先: https://kakei-to-card.pages.dev/

- Pages: kakei-to-card
- public/: フロントエンドの完全なビルド成果物
- functions/api/[[path]].js: Pages Functionsの入口
- functions/_server/: 認証・D1・AI・天気・チラシ処理
- D1: 既存 kakei-to-card / 29a5b183-d1ca-4abd-86da-295d4b68be3f を継続利用。家計テーブルの初期化・削除・シード投入は行っていません。
- 追加テーブルpages_login_limitsはログイン回数制限だけに使用。家計データには触れません。
- APP_PASSWORD / SESSION_SECRET / GEMINI_API_KEY / GEMINI_FREE_TIER_CONFIRMEDは元の値を暗号化移送。AIは従来どおりWorkers AIを使用し、Geminiへの接続は行いません。
- AIモデル・D1・SecretsはPagesプロジェクト側に設定済み。旧Workerへのサービスバインディングは使用しません。
- 新旧APIから読み込んだ家計データのリビジョンとSHA256一致を確認。画面テストでは実家計の保存・変更・削除を行っていません。
- 元の合言葉でログインできます。Cookieはサイト別なので新URLでは一度ログインが必要です。iPhoneのホーム画面登録も新URLから追加し直してください。
- 旧Workerは復旧用に保持。削除する必要はなく、新Pagesは旧Workerに依存しません。
- D1の移行前控えと移行作業中の秘密ファイルは.gitignore対象の.wrangler/に分離し、ソースには含めません。移送用エンドポイントは削除済みです。

## 再公開

PowerShellで次を実行します（通常の利用者の作業は不要）。

~~~powershell
$env:VITE_CLOUDFLARE='1'
pnpm --dir refresh build
node build-pages.mjs
pnpm dlx wrangler@4.92.0 pages deploy public --project-name kakei-to-card --branch main
~~~

旧Worker用の設定はworker/wrangler.legacy.jsoncに保存。Pages側はルートのwrangler.tomlを使用します。無料枠にはFunctions・D1・Workers AIごとの使用量制限があります。有料プランへの変更や課金サービスの追加は行っていません。

## Web Push通知

通知機能の構成・設定・デプロイ・実機での許可手順は[NOTIFICATIONS.md](NOTIFICATIONS.md)を参照してください。既存の家計テーブルを変更せず、通知専用のテーブルとCron Workerを追加しています。
