# 家の温湿度（climate）

## 目的

家にある SwitchBot の温湿度計の温度と湿度を 1 時間ごとに記録する。レモンの木の葉が丸まるなどの不調が、乾燥と冷えのどちらによるものかを、水やりの記録（[lemon.md](lemon.md)）と並べて記録から判断できるようにする。記録は MCP で Claude などからも読める。

SwitchBot は過去の値を配らない（API にあるのは今の値だけ）ので、LifeHub が毎時読んで残す記録のほかに履歴は無い。

## 温湿度計の見つけ方

- 記録するのは、SwitchBot のアカウントにある温湿度計すべて。毎回デバイス一覧を読み、`deviceType` が温湿度計のもの（`server/features/climate/switchbot.ts` の `METER_TYPES`）を選ぶ。
  - WHY 一覧から見つける: リポジトリが公開なので、デバイス ID（MAC アドレスと同じ値に見える）をコードに書かずに済む。買い足した温湿度計も設定なしで記録が始まる。
  - WHY NOT 温度を返すデバイスをすべて: Hub 2・Hub 3 も温湿度を返すが、温湿度計とは別のものとして買う物なので含めない。温湿度計として置いた物だけを記録する。
- 名前は SwitchBot のアプリで付けた名前で、取得のたびに今の名前に直す。画面と MCP は温湿度計をこの名前で出す。
- 一覧から消えた温湿度計も行と記録を残す（過去の記録を読めるように）。
- デバイス ID は DB の外に出さない。MCP の出力には名前だけを出す。画面の API はレモンの木のそばの 1 台を選ぶために返す（ログインした人にしか見えない）。

## 取得と保存

- 毎時（Vercel Cron）`GET /api/cron/climate` で、一覧 1 回と温湿度計の台数分の状態を読み、すべての台の値を同じ時刻（読み始めた時刻）の行として足す（`service.ts` の `recordReadings`）。
  - 時刻は LifeHub が読んだ時刻。SwitchBot の状態の応答は測った時刻を持たない（値はハブがクラウドへ上げたもの）。
  - 同じ時刻にするのは、台ごとの値を同じ時点の値として並べて比べるため（部屋と外の差など）。
  - 同じ入口に時をずらした日次の式を 24 本並べる（`vercel.json`。1 日に何度も呼ぶ入口の書き方は [architecture.md](../architecture.md#ディレクトリ構成機能単位で凝集) の Cron）。Hobby の Cron は指定した時のうちのどこかで呼ばれるので、記録の間隔は 1 時間ちょうどではなく、1〜2 時間の幅でばらつく。
  - WHY 毎時: 乾燥と冷えの判断には、1 日の中の朝晩の上下が分かれば足りる。SwitchBot の API は 1 日 10,000 回までで、毎時なら 1 日 100 回ほどに収まる。
- 世話の記録（[lemon.md](lemon.md)）を足したとき、記録の日時が今（前後 5 分）なら、記録を保存した後でレモンの木のそばの 1 台（[下記](#レモンの木のそばの温湿度計)）だけの今の値を読んで足す（`service.ts` の `recordLemonReading`。画面・MCP・記録投入用エンドポイントのどれから記録しても、lemon の `logCare` が呼ぶ）。
  - WHY: 世話をした時の環境を、毎時の記録の間でも残す。過去の日時で付けた記録では読まない（今の値はその時の環境ではない）。
  - 読めたときだけ書き、読めなくても（トークンが無い・温湿度計を選んでいない・SwitchBot の失敗）世話の記録の保存は成功のまま。時刻は毎時の記録と同じく LifeHub が読んだ時刻。
  - 応答を返す前に読み終える（理由は lemon の `logCare`）。
- 1 台が読めなくても（SwitchBot が 190 などの失敗を返すなど）ほかの台は書き、失敗は書き終えてから Cron の失敗として投げる。一覧が読めなければ何も書かずに投げる。
- 温度は ℃（0.1 刻み）、湿度は %（整数）で、SwitchBot の値のまま持つ。
- 要求には、トークンと、`token + t + nonce` をシークレットで HMAC-SHA256 にかけた署名を付ける（署名の形の WHY は `switchbot.ts` の `headers`）。

## トークンとシークレット

- SwitchBot のアプリの開発者オプションで発行するトークンとシークレットで呼ぶ。環境変数 `SWITCHBOT_TOKEN`・`SWITCHBOT_SECRET` に置き、読む所は `server/features/climate/credentials.ts` の `readSwitchBotCredentials` だけ。
  - 本番の値の流れ（GitHub Secrets → Terraform → Vercel の production だけ）と、発行と登録の手順は [operations.md](../operations.md)。
  - WHY NOT 設定画面から入れて DB に置く: 理由は `credentials.ts`。
- 本番で欠けていれば起動しない（`server/lib/env.ts` の `PRODUCTION_REQUIRED`）。ローカル・テスト・Preview では無ければ記録は何もしない（`refreshClimate` が `{ skipped: true }` を返す）。

## レモンの木のそばの温湿度計

- レモンの画面に出す 1 台を、温湿度計の中から選んで DB に持つ（`climate_meters.near_lemon`）。選ぶのは「レモンのタブに表示するセンサー」の画面（[画面](#画面)。`climate.setLemonMeter`）。
- 選べるのは多くても 1 台。DB の部分一意索引で強制し、選び替えは前の 1 台を外す文と新しい 1 台に付ける文を 1 つのトランザクションで行う（理由は `repository.ts` の `setNearLemon`）。
- レモンの画面（[lemon.md](lemon.md#画面)）には、この 1 台の直近 24 時間（`shared/climate.ts` の `LEMON_CLIMATE_HOURS`）の気温と湿度の最低〜最高を出す（24 時間にする理由は `service.ts` の `getLemonClimate`）。
- MCP の出力では、この 1 台に `nearLemonTree` の印を付ける。LLM が名前から推し量らずに、レモンの木の環境の値を選べるようにするため。

## 画面

- 温湿度の推移 `/lemon/climate?meter=デバイスID`（`src/routes/_authenticated/lemon_.climate.tsx`。レモンの画面の気温・湿度のタイルから開く。下部ナビには置かず、レモンのタブの中の画面として扱う）。
  - AppBar は左から戻るボタン、出している温湿度計の名前と ▼、右端の設定（下記の選ぶ画面を開く）。期間は出さない。
  - 名前を押すとメニューでほかの温湿度計に切り替える（URL の `meter`。履歴には積まない）。ここで選んでも、レモンのタブに出す温湿度計は変わらない。`meter` が無い・家に無い温湿度計なら、レモンのタブに出している 1 台、それも無ければ一覧の先頭を出す（`src/features/climate/search.ts` の `meterToShow`。一覧は名前の符号位置の順なので、先頭は名前しだい）。
  - グラフ（`src/features/climate/components/ClimateChart.tsx`、設定は `climate-chart.ts`）: ECharts の 1 つのチャートに、上が気温・下が湿度の 2 つのグラフ（grid）をすき間なく縦に並べ、上のグラフの横軸は日付も線も出さずに 2 つが縦につながって見えるようにする（WHY 1 つのチャート: 理由は `chartOption`）。線グラフで面は塗らない。記録が抜けた区間（取り込めなかった時間）も途切れさせず、前後の点を直線でつなぐ（値は記録のある時刻の点だけを並べ、期間の外の点も落とさない。落とすと、端にかかった抜けで線が端まで届かない）。縦軸の範囲は出している期間の値の最小と最大を、気温は 1℃、湿度は 5% の刻みに外へ丸めたもの（`climate-chart.ts` の `axisRanges`。動かすと時が変わるたびに合わせ直す）。色は `shared/color.ts` の `hueColor` の line のトーンで、気温は色相 25（赤）、湿度は色相 255（青）。縦軸の上下の端の目盛りは出さない（端は刻みに丸めた値で、きりのよい目盛りとくっつくうえ、境目では上下のグラフの目盛りが重なるため）。
  - 開いたときは今までの 1 週間（`shared/climate.ts` の `CLIMATE_WINDOW_DAYS`）を出す。ドラッグで前後へ動かし、ピンチ・マウスホイールで拡大縮小する（最短 1 日。dataZoom は上下の横軸の両方に効く）。出している期間の始まりより、期間の長さの半分手前まで読んでいなければ古いほうを読み足す（`src/features/climate/use-climate-chart.ts`）ので、左へ動かし続けると記録を始めた時まで過去を見られる。
  - 押す・マウスを乗せると、点線の縦線と、その時刻と気温・湿度（「12/3 04:00」「気温 9.4℃」「湿度 44%」）が出る。縦線は上下で同じ時刻に揃う（axisPointer の link）。
  - 世話の記録（[lemon.md](lemon.md)。レモンの画面と同じ `careLogHistory` を読み、グラフを動かすと出している期間の手前まで読み足す）は、記録した時刻に縦線を引いて上下のグラフに通し、線の上端に項目のアイコン（`CARE_TYPE_ICONS`）を並べる（1 件に項目が複数あれば 1 本の線にアイコンを横に並べる）。項目の無い記録（メモ）は線を引かない。線を押しても世話の内容は出さない。アイコンは、部品を見えない所に描いて SVG の画像にしたもの（`care-icon-images.ts`。理由もそこ）。
  - 系列の強調（押した系列の色を変える）は切る。強調の色は ECharts が色を読んで作るが、`oklch()` の色は読めず、押した位置で線が消えるため。
  - 表は出さない。温湿度計が無ければ「温湿度計がまだありません」、その温湿度計の記録が無ければ「まだ記録がありません」。
- レモンのタブに表示するセンサー `/lemon/climate/sensor`（`src/routes/_authenticated/lemon_.climate_.sensor.tsx`。推移の右端の設定から開く）: 温湿度計の一覧（名前は SwitchBot のアプリで付けた名前のまま）から 1 台をラジオボタンで選ぶ（`climate.setLemonMeter`。印は先に付け替え、タイルの値は送った後の取り直しで揃う）。選んでいなければどれも選ばれていない。

## データ

`climate_meters`・`climate_readings`（[data-model.md](../data-model.md)）。

## API（`server/features/climate/routes.ts`）

| 手続き | 種類 | 内容 |
|---|---|---|
| `climate.meters` | 読み出し | 温湿度計の一覧（名前の符号位置の順）。デバイス ID・名前・レモンの木のそばか・最新の値（読んだ時刻・温度・湿度。まだ無ければ null） |
| `climate.setLemonMeter` | 書き込み | レモンの木のそばの温湿度計を選ぶ（`{ deviceId }`。null で選ばない）。家に無い温湿度計なら NotFound |
| `climate.readings` | 読み出し | 温湿度計 1 台の推移の 1 ページ（入力 `{ deviceId, before? }`。`{ items: [{ readAt, temperature, humidity }], nextCursor }`）。before（省けば明日）より前の 14 日（`CLIMATE_PAGE_DAYS`）の値を時刻順に。nextCursor はそのページの始まりの日で、それより前の値が無ければ null。WHY 件数ではなく期間で区切る: グラフは期間で見るもので、開いたときに要る期間（最初に出す 1 週間と、その半分手前までの先読み）が 1 回の取得で揃う |
| `climate.lemon` | 読み出し | レモンの木のそばの温湿度計の名前と、直近 24 時間の気温・湿度の最低と最高（記録が無ければ null）。選んでいなければ null |

## MCP ツール

`get_temperature_humidity`（[mcp.md](mcp.md)）。期間（既定は今日までの 7 日、最大 31 日）の、温湿度計ごと・日ごとの最低と最高（日ごとの畳み込みは SQL で行う）。`readings` で 1 時間ごとの値も返す。1 回ごとの値は 1 台で 1 日 24 件になるので、文脈に収まるよう期間が 7 日までのときだけ返す。期間を省くと今日で終わる 7 日にするのは、記録が過去にしか無いため（天気など、ほかの期間を読むツールの既定は今日から先）。
