# MoneyFlow Manager Web Push通知

公開先：https://kakei-to-card.pages.dev/

## 利用者の操作（iPhone）

1. iOS 16.4以降のSafariで公開先を開き、共有 → 「ホーム画面に追加」。すでに登録している場合は、そのアイコンから起動します。
2. ログインして「設定」→「通知設定」を開きます。
3. 端末名（パパのiPhone、ママのiPhoneなど）を入力し、「この端末でプッシュ通知を受け取る」をONにします。
4. iPhoneの通知許可画面で許可します。
5. 必要に応じて通知内容と時刻を変更し、「通知設定を保存」。
6. 「テスト通知を今すぐ送る」でこの端末の到着を確認します。

通知許可は、他人の端末から代わりに操作できません。Safariの通常タブではなく、ホーム画面のアプリから開いてください。端末ごとに登録・許可が必要です。初回起動で古い画面が残る場合は、アプリを一度閉じて開き直して更新します。

通知を拒否した場合は、iPhoneの「設定」→「通知」でアプリの許可を変更してください。端末の集中モードや通知表示設定によっては表示が遅延・抑制されます。配信サービスの受付成功と、ロック画面への表示確認は別です。

## 初期設定

| 設定 | 初期値 |
|---|---|
| この端末の受信 | 未登録。本人の操作でON・許可後に有効 |
| 朝の時間 | 07:00 JST |
| 朝の配信スタイル | 晩ごはんと食費を別々の2通 |
| 支出通知 | ON |
| カテゴリー・店舗・支払方法・メモ | すべて表示 |
| 自分の操作 | 通知する |
| 生活費除外の支出 | 通知しない |
| 晩ごはん通知 | ON・メモ表示・未定時も通知 |
| 食費通知 | ON・残予算と残り日数を表示・予算超過を警告 |

通知内容と時間は家族共通。受信ON/OFF、端末名、自分の操作を受け取るかは端末ごとです。「パートナーの記録時のみ」は、保存リクエストの端末IDと受信端末IDを比較します。新しいバージョンに更新されていない端末からの記録は操作端末を判定できないため、受信対象から除外しません。

通知をOFFにするとサーバーの受信フラグを停止してからブラウザーの購読を解除します。アプリからログアウトしても、通知はOFFにするまで配信対象です。メモ等はロック画面にも表示されるため、必要に応じて項目をOFFにできます。

## 実装

- `functions/notification-schema.sql`：追加テーブルのみの非破壊マイグレーション。
- `functions/_server/web-push.mjs`：Web Cryptoだけを使ったRFC8291 aes128gcm暗号化、RFC8292 VAPID署名、送信。
- `functions/_server/notifications.mjs`：認証後の設定・購読・テストAPI、通知キュー、再試行、無効購読削除。
- `functions/_server/index.mjs`：新規支出を検知し、家計保存と通知イベントを同じD1トランザクションで確定。
- `shared/notifications.ts`：設定の型・初期値・プレビュー・本文生成。食費の目安は既存の`monthly`と`foodWeek`をそのまま使用。
- `refresh/src/notification-settings.tsx`：設定UI。保存失敗時も入力を保持。
- `refresh/src/notification-device.ts`：端末ID。購読と支出保存で共通の識別子を送信。
- `refresh/pwa-build.ts`：既存オフライン処理を維持してpush・notificationclickを追加。生成先は`public/sw.js`。
- `notification-cron/index.mjs` / `wrangler.toml`：30分ごとの定期実行。

本番の送信処理にNodeパッケージは使用していません。ルートの開発用依存はWrangler・テスト・ビルドのためのものです。

### D1の保護

既存の`household_ledger`等をDROP・初期化・シード投入していません。新規テーブルはすべて`CREATE TABLE IF NOT EXISTS`です。

主な追加テーブル：

- `push_subscriptions`：購読先・暗号鍵・端末名・受信設定。
- `notification_settings`：家族共通の通知設定。既存家計のリビジョンとは別のリビジョンで競合を検知。
- `notification_events`：新規支出／その日の朝の通知イベント。
- `notification_deliveries`：端末・メッセージごとの送信状態、再試行、排他制御。
- `notification_devices`：購読前／OFF時も保持する端末名と本人通知設定。
- `notification_save_commits`：保存とイベント作成の原子性を保つための確認情報。
- `notification_test_limits`：テスト通知の連打制限。

作業前後で、既存家計のJSONとリビジョンの一致を確認しています。本番の動作試験で実際の家計にテスト支出を登録・削除していません。

### 支出通知

保存前後の取引IDを比較し、新規IDだけをイベント化します。既存記録の編集、競合で失敗した保存、保存の再試行、削除の取り消しで同じIDが戻る場合は、同じイベントIDで重複を防ぎます。初回の家計作成では、取り込んだ過去記録を一斉通知しません。

保存完了は通知の到着を待ちません。確定した通知イベントは`waitUntil`で送信し、ネットワーク等の一時失敗はCronからも再試行します。購読登録前の過去イベントは新しい端末に配信しません。

### 朝の通知・二重送信防止

Cronは`0,30 * * * *`（UTCで毎時0分と30分）です。`controller.scheduledTime`をJSTへ変換して、保存された05:00〜10:00の時刻と一致した場合だけ当日の朝イベントを作ります。PCを起動しておく必要はありません。

`morning:YYYY-MM-DD`を一意キーとするため、同じ日の再実行や朝の配信後の時刻変更では新しい朝通知を作りません。別々2通の場合は、端末×晩ごはん／食費の配送を別に記録します。

同じ配送はD1で送信権を取得してから処理します。PushのTopicと表示のtagも固定し、同一通知が置き換わるようにしています。ただし、外部サービスが受付済みか判断できない通信断などで、分散システム全体の厳密な「必ず1回」を保証するものではありません。

一時失敗は最大5回、最大2時間の範囲で再試行します。404・410は購読を自動削除。1回の実行の送信数を16に制限し、残りは次回に処理します。古い配送記録は90日で整理します。送信先はApple・Google・Mozilla・MicrosoftのPushサービスに限定し、HTTPリダイレクトは追いません。

通知をタップすると、支出は記録タブ、晩ごはんは献立タブ、食費はホームへ移動。1通にまとめた朝通知は献立タブを開きます。

## 設定・公開手順（今回はこちらで実施済み）

VAPIDの公開鍵と連絡先をPagesとCronそれぞれの`wrangler.toml`に設定し、秘密鍵は両方のSecret `VAPID_PRIVATE_KEY`へ登録済みです。既存の合言葉・セッション用Secretsは変更していません。

環境変数：

- `VAPID_PUBLIC_KEY`：P-256公開鍵（65バイト、base64url）。設定ファイルで管理。
- `VAPID_PRIVATE_KEY`：P-256秘密鍵d（32バイト、base64url）。Cloudflare Secretのみへ登録。
- `VAPID_SUBJECT`：`https://kakei-to-card.pages.dev`。

秘密鍵の作業ファイルは`.wrangler/vapid-private.json`。Git・公開ファイルには含めていません。キーを変更すると既存端末の再登録が必要になるため、通常の更新で再生成しません。

同じ作業PCで設定を再適用・再公開する場合：

```powershell
pnpm install --frozen-lockfile
pnpm --dir refresh install --frozen-lockfile
node scripts/create-vapid.mjs
pnpm exec wrangler d1 execute kakei-to-card --config wrangler.toml --remote --file functions/notification-schema.sql --yes
pnpm exec wrangler pages secret bulk .wrangler/vapid-private.json --project-name kakei-to-card
pnpm exec wrangler deploy --config notification-cron/wrangler.toml
Get-Content -Raw .wrangler/vapid-private.json | pnpm exec wrangler secret bulk --config notification-cron/wrangler.toml
$env:VITE_CLOUDFLARE='1'
pnpm --dir refresh build
node build-pages.mjs
pnpm exec wrangler pages deploy public --project-name kakei-to-card --branch main --commit-dirty=true
```

`create-vapid.mjs`は既存の鍵を再利用します。別PCなどで秘密鍵ファイルがない場合は、勝手に変更せず停止します。意図的な鍵交換の場合だけ`node scripts/create-vapid.mjs --rotate`を使用し、両環境のSecret更新と全端末の再登録を行ってください。

## 検証

```powershell
pnpm test:notifications
pnpm --dir refresh test
node --experimental-strip-types --test functions/_server/api.test.mjs functions/_server/pages.test.mjs
```

確認済み：

- 独立した受信処理でWeb Push本文を復号できること、VAPID署名検証。
- Cloudflare互換ランタイムでCronのscheduledハンドラ→暗号化→Pushサービス受付（模擬送信先）→D1送信記録まで。
- JST時刻、別々2通／1通、同日再実行、時刻変更後の重複防止。
- 新規支出・編集・競合・再保存・削除取り消しの区別。
- 本人操作の受信除外、503再試行、410購読削除。
- 通知未登録でも端末名を保持し、設定競合では上書きしないこと。
- Safari通常タブの案内、ユーザー操作からの許可要求、設定・テスト・保存失敗時の入力保持（ブラウザー機能を模擬）。
- iPhone相当320／390／430pxの表示、既存オフライン処理と通知タップの画面移動。

**未確認：利用者ご本人のiPhoneでの実際のPush到着。** 端末の通知許可は代行できないため、上の利用手順から受信をONにし、テスト通知で確認してください。

公式資料：

- https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- https://datatracker.ietf.org/doc/html/rfc8291
- https://datatracker.ietf.org/doc/html/rfc8292
- https://developers.cloudflare.com/workers/configuration/cron-triggers/
