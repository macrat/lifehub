# データモデル

Drizzle のスキーマ（`server/features/*/schema.ts`、`server/lib/db/schema.ts` で集約）が単一情報源。本書は表の一覧と、どの表にも共通する規約を書く。列ごとの意味と、値から画面に出すものを導く計算は各機能の文書（[features/](features/)）に書く。マイグレーション SQL は `drizzle/` にコミットする（作り方は [development.md](development.md#マイグレーション)）。

## 共通規約（Postgres）

- 主キーは `uuid`。アプリ側で UUID v7 を生成する（`shared/id.ts`。時系列ソート可能）。better-auth 管理のテーブルも `generateId` で UUID v7 を使う。記録を追加する API（events / money / lemon / memos と記録投入の `/api/records`。`shared/validation/common.ts` の `clientIdShape`）では ID をクライアントが決めて送れる（省略時はサーバーが採番する。同じ ID の作成が既にあるときの扱いは [architecture.md](architecture.md#オフラインの書き込み)）。
- 日時は `timestamptz`（UTC 保存、表示時に JST 変換）。日付のみは `date`。TypeScript では JST の暦日を `DateString`（`shared/types.ts`。検証済みの文字列にだけ付く brand 型）で表し、`shared/date.ts` の変換関数と `dateStringSchema` だけが作る。
- 金額は `integer`（円）。
- 全テーブルに `created_at`, `updated_at`, `created_by`（users 参照）。`created_by` が null を許すのは、`lemon_care_logs`（記録した人が不明な、API キーで入れた記録。[features/api-keys.md](features/api-keys.md)）と `money_records`（Money Forward から取り込んだ入出金。[features/money.md](features/money.md#お金の記録)）だけ。例外は、台帳の `sent_notifications`、外部の ics を写しただけの `holidays`、Money Forward を写しただけの `money_accounts` と `money_balances`、気象庁の予報と観測を写しただけの `weather` と `weather_hourly` と `weather_pop`、SwitchBot を写しただけの `climate_meters`（`created_by` を持たない）と `climate_readings`、結合テーブルの `event_participants`、`user_id` が持ち主そのものである `push_subscriptions` と `calendar_feeds` と `api_keys` と `mcp_event_subscriptions`、ログインのレート制限の数えの `rate_limits`、better-auth 管理のテーブル（それぞれの規約に従う）。
  - `updated_at` は行の中身を変えた日時。使った日時だけを記録する更新（API キーの `last_used_at`、配信 URL の `last_accessed_at`）では進めない（`server/lib/db/query.ts` の `keepUpdatedAt`）。
- インデックスは実際に絞り込みや結合で使う列だけに張る。行数が少なく順次走査で足りるテーブル（`money_records`, `lemon_care_logs`）には張らない。データ量は数千行の桁に留まり、この規模では順次走査が 1ms 前後で終わる一方、インデックスは書き込みのたびに更新費用がかかる。
- **読み取りは、結果に依らない問い合わせを同じ時点に投げる**。本番では行数より往復の回数が応答時間を決め、同じ時点に投げた読み取りは 1 往復にまとめて送られる（[architecture.md](architecture.md#通信の往復)）ので、互いに依らない問い合わせは `Promise.all` で並べ、`await` で 1 つずつ待たない。1 つの表の中で関連する行は結合・集約でまとめて 1 回で読む。書き込みで複数文が要るときは `runBatch`（[architecture.md](architecture.md#通信の往復)）にまとめる。
- **画面に出す値が行の集約で決まるなら、行を全部読まずに SQL で畳む**（立替の精算、レモンの項目ごとの最新）。計算式そのものは `shared/` に 1 つだけ置き、SQL は集約までを担う。
- 論理削除は使わない。
- テーブル名・列名は snake_case、TypeScript 側のキーは camelCase。

## テーブル

| テーブル | 主な列 | 備考 |
|---|---|---|
| `users` / `sessions` / `accounts` / `verifications` / OAuth 関連 | better-auth 管理 + `users.hue`, `users.all_day_notify_minutes` | `users.name` を表示名として使う。`users.hue`（integer, 0〜359, 既定 335）はユーザーの色（OKLCH の色相。[users.md](features/users.md)）。`users.all_day_notify_minutes`（integer, 0〜1439, 既定 420 = 7:00）は終日の予定・タスクを通知する時刻（[notifications.md](features/notifications.md)）。パスワードハッシュは `accounts.password`（`provider_id = 'credential'`） |
| `rate_limits` | `key`(PK。IP とパス), `count`, `reset_at` | ログインのレート制限の数え（[users.md](features/users.md#認証)）。窓が閉じた行はログインのたびに消すので、直近 15 分に試した IP の分しか残らない |
| `push_subscriptions` | `user_id`(index), `endpoint`(unique), `p256dh`, `auth`, `user_agent` | 端末ごとに 1 行。配信失敗（410/404）で削除 |
| `calendar_feeds` | `user_id`, `name`, `token_hash`(unique), `last_accessed_at` | カレンダーを ics で配る URL（[features/calendar-feeds.md](features/calendar-feeds.md)）。1 ユーザーが何本でも持ち、行を消せばその URL だけが失効する。トークンそのものは保存せず、SHA-256 を base64url にしたものだけを置く（[architecture.md](architecture.md#認証認可) の秘密）。索引は `token_hash` の一意制約だけ（配信のたびに引くのはトークンのハッシュで、一覧は数本の全走査で足りる） |
| `api_keys` | `user_id`, `name`, `key_hash`(unique), `last_used_at` | 記録投入用エンドポイント（`POST /api/records`）を呼ぶ API キー（[features/api-keys.md](features/api-keys.md)）。1 ユーザーが何本でも持ち、行を消せばそのキーだけが失効する。キーそのものは保存せず、SHA-256 を base64url にしたものだけを置く（[architecture.md](architecture.md#認証認可) の秘密）。索引は `key_hash` の一意制約だけ |
| `calendar_feed_participants` | `feed_id`, `user_id` | 配信 URL に載せる参加者。この中の誰かが入っている予定だけを配る。PK(`feed_id`, `user_id`)。1 人以上は Zod で守る（結合テーブルでは DB 制約にできない）。列（配列）ではなく行で持つのは、消えたユーザーの ID が残らないようにするため |
| `events` | `kind` (`event` / `task`), `title`, `all_day`, `starts_at`, `ends_at`, `completed_at`, `location`, `note`, `remind_start_minutes`, `remind_end_minutes`, `rrule` (null=単発), `series_id`, `occurrence_start`, `cancelled` | 予定とタスクを 1 つにしたイベント。列の意味と規則（必須の列・終日・繰り返し・回の実体化と、それを守る CHECK 制約）は [features/events.md](features/events.md#データ)。unique(`series_id`, `occurrence_start`)（`series_id` だけの検索も先頭列で足りるので単独のインデックスは置かない） |
| `event_participants` | `event_id`, `user_id` | 参加者。PK(`event_id`, `user_id`)。1 人以上は Zod で守る（結合テーブルでは DB 制約にできない） |
| `lemon_care_logs` | `care_types` (`mist` 葉水 / `water` 水やり / `fertilize` 施肥 / `bloom` 開花 / `drop` 落果 / `harvest` 収穫 の配列), `done_at`, `note` | 世話の記録（[features/lemon.md](features/lemon.md#データ)）。空の配列は項目に結び付かない記録＝メモで、本文必須。綴りと「空なら本文必須」は CHECK 制約でも守る。`created_by` は API キーで入れた記録では null で、代わりに `api_key_name` にそのキーの名前を持つ（どちらか一方だけ。CHECK 制約） |
| `memos` | `body`, `pinned`, `created_by`, `mcp_client_name`, `created_at` | メモ（[features/memos.md](features/memos.md)）。500 文字までのプレーンテキスト（Zod で守る）。日時は書いた時刻（`created_at`）だけで、編集しても動かない。ホームのタイムラインにだけ出る。`pinned` はホームの一番上に固定するか（[features/memos.md](features/memos.md#ピン止め)） |
| `money_records` | `from_user_id`(user, null=共有), `to_user_id`(user, null=共有), `amount`, `description`, `occurred_on`, `account`, `source_id`(unique), `original_description`, `hidden` | お金の記録: 手で入れた立替（`account` が null。from が to のために払った。精算も同じ行）と、Money Forward から取り込んだ入出金（`account` が金融機関。`amount` は入金が正・出金が負）。`created_by` は手で入れた立替だけが持つ。規則は [features/money.md](features/money.md#お金の記録) |
| `money_schedules` | `from_user_id`, `to_user_id`, `amount`, `description`, `starts_on`, `frequency`, `generated_through` | 立替スケジュール（日が来たら決まった内容の立替を記録する）。規則は [features/money.md](features/money.md#立替スケジュール) |
| `money_accounts` | `name`(PK), `balance`, `withdrawal_amount`, `withdrawal_on`, `fetched_at` | Money Forward から取り込んだ口座の今の値。値は null を許す。取り込みと規則は [features/money.md](features/money.md) |
| `money_balances` | `account`+`recorded_on`(PK), `balance` | 口座の値の日ごとの記録（残高の推移のグラフ）。取り込みのたびにその日の行を上書きする。規則は [features/money.md](features/money.md#データ) |
| `money_rules` | `position`, `pattern`, `replace_description`, `replacement`, `kind`, `user_id`, `hidden` | 取り込んだ入出金の読み替えのルール（上から順に当てる）。規則は [features/money.md](features/money.md#取り込みルール) |
| `holidays` | `date`(PK) | 日本の祝日・休日。取得と規則は [features/holidays.md](features/holidays.md) |
| `weather` | `date`(PK), `code`, `temp_max`, `temp_min`, `pop` | 日ごとの天気・最高／最低気温・降水確率（東京）。気温と降水確率は null を許す。取得・上書きの規則は [features/weather.md](features/weather.md#日ごとの天気weather) |
| `weather_hourly` | `starts_at`(PK), `weather`, `temp` | 3 時間ごとの天気と気温（東京地方）。`temp` は null を許す。取得・上書きの規則は [features/weather.md](features/weather.md#3-時間ごとの天気と気温weather_hourly) |
| `weather_pop` | `starts_at`(PK), `pop` | 6 時間ごとの降水確率（東京地方）。取得・上書きの規則は [features/weather.md](features/weather.md#6-時間ごとの降水確率weather_pop) |
| `climate_meters` | `device_id`(PK。SwitchBot のデバイス ID), `name`, `near_lemon`(true は多くても 1 行。部分一意索引) | 家の SwitchBot の温湿度計と、レモンの木のそばの 1 台の選択。見つけ方と規則は [features/climate.md](features/climate.md) |
| `climate_readings` | `device_id`+`read_at`(PK), `temperature`, `humidity` | 温湿度計の毎時の値。取得の規則は [features/climate.md](features/climate.md#取得と保存) |
| `mcp_event_subscriptions` | `id`(PK。`sub_` + 許可・URL・イベント名の SHA-256), `user_id`, `consent_id`(購読を求めたクライアントへの許可。`oauth_consents` を参照し、許可が消えれば消える), `name`(index), `url`, `secret`, `previous_secret`, `previous_secret_expires_at`, `expires_at` | MCP Events の購読（[features/mcp-events.md](features/mcp-events.md)）。購読し直すと同じ行を更新する。`user_id` が持ち主そのもの（作成者を別に持たない）。期限を過ぎた行は次の購読のときに消す |
| `sent_notifications` | `key`(PK), `sent_at` | 送信済み通知の台帳（QStash の再送時の重複防止）。古い行は日次 Cron で削除 |
