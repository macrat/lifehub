import {
  CLIMATE_PAGE_DAYS,
  type ClimateMeter,
  type ClimateReading,
  LEMON_CLIMATE_HOURS,
  type LemonClimate,
} from '../../../shared/climate.ts';
import { addDays, type DateRange, startOfDate, today } from '../../../shared/date.ts';
import type { DateString, HistoryPage } from '../../../shared/types.ts';
import { NotFoundError } from '../../lib/errors.ts';
import { readSwitchBotCredentials } from './credentials.ts';
import * as repository from './repository.ts';
import { fetchMeterStatus, fetchMeters, type SwitchBotCredentials } from './switchbot.ts';

const toReading = (row: Omit<repository.ReadingRow, 'deviceId'>): ClimateReading => ({
  readAt: row.readAt.toISOString(),
  temperature: row.temperature,
  humidity: row.humidity,
});

/**
 * 家の温湿度計をすべて SwitchBot から読んで記録する（毎時の Cron）。記録した値の数を返す。
 * トークンとシークレットが無ければ何もしない（`credentials.ts`）。
 */
export async function refreshClimate(
  now: Date = new Date(),
): Promise<{ readings: number } | { skipped: true }> {
  const credentials = readSwitchBotCredentials();
  if (!credentials) return { skipped: true };
  return recordReadings(credentials, now);
}

/**
 * デバイス一覧から温湿度計を見つけ、1 台ずつ今の値を読んで、同じ時刻（now）の行として記録する。
 * 温湿度計は一覧から見つけるので、買い足した温湿度計も設定なしで記録が始まる。
 * 1 台の失敗でほかの台を捨てないよう、読めた台は書いてから、失敗をまとめて投げる（Cron の失敗として残す）。
 * 一覧が読めなければ何も書かずに投げる。
 * WHY 同じ時刻: 台ごとの値を同じ時点の値として並べて比べる（部屋と外の差など）。読む間の数秒の差には意味が無い。
 */
export async function recordReadings(
  credentials: SwitchBotCredentials,
  now: Date = new Date(),
): Promise<{ readings: number }> {
  const meters = await fetchMeters(credentials);
  await repository.upsertMeters(meters);
  const results = await Promise.allSettled(
    meters.map(async (meter) => ({
      deviceId: meter.deviceId,
      readAt: now,
      ...(await fetchMeterStatus(credentials, meter.deviceId)),
    })),
  );
  const rows = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  await repository.insertReadings(rows);
  const errors = results.flatMap((r) => (r.status === 'rejected' ? [r.reason] : []));
  if (errors.length > 0) throw new AggregateError(errors, 'climate: some meters failed');
  return { readings: rows.length };
}

/**
 * レモンの木のそばの温湿度計（選んだ 1 台）の今の値を読んで記録する（世話を記録した直後。`lemon` の `logCare`）。
 * 世話をした時の環境を、毎時の記録の間でも残すため。
 * 読めたときだけ書き、読めなくても投げない（世話の記録は保存できているので、その成功を温湿度の失敗で覆さない）。
 * トークンが無い・温湿度計を選んでいないときは何もしない。
 */
export async function recordLemonReading(now: Date = new Date()): Promise<void> {
  try {
    const credentials = readSwitchBotCredentials();
    const deviceId = credentials && (await repository.findLemonMeterId());
    if (!credentials || !deviceId) return;
    const status = await fetchMeterStatus(credentials, deviceId);
    await repository.insertReadings([{ deviceId, readAt: now, ...status }]);
  } catch (error) {
    console.warn('climate: failed to record the lemon meter after a care log', error);
  }
}

/** 温湿度計の一覧（名前順）と、それぞれの最新の値 */
export async function listMeters(): Promise<ClimateMeter[]> {
  const meters = await repository.findMetersWithLatest();
  return meters.map((meter) => ({
    deviceId: meter.deviceId,
    name: meter.name,
    nearLemon: meter.nearLemon,
    latest: meter.latest && toReading(meter.latest),
  }));
}

/** レモンの木のそばの温湿度計を選ぶ（null で選ばない）。家に無い温湿度計なら NotFound */
export async function setLemonMeter(deviceId: string | null): Promise<void> {
  if (!(await repository.setNearLemon(deviceId))) {
    throw new NotFoundError('温湿度計が見つかりません');
  }
}

/**
 * レモンの木のそばの温湿度計の、直近 24 時間（`LEMON_CLIMATE_HOURS`）の最低と最高。選んでいなければ null。
 * WHY 直近 24 時間（WHY NOT 今日の 0 時から）: 朝のうちは今日の値が数時間分しかなく、冷え込む夜の値が入らない。
 * 24 時間ならいつ見ても 1 日分の上下（夜の冷えと昼の乾燥）が入る。
 */
export async function getLemonClimate(now: Date = new Date()): Promise<LemonClimate | null> {
  const since = new Date(now.getTime() - LEMON_CLIMATE_HOURS * 60 * 60 * 1000);
  const row = await repository.findLemonRange(since);
  if (!row) return null;
  const { name, minTemperature, maxTemperature, minHumidity, maxHumidity } = row;
  const range =
    minTemperature !== null &&
    maxTemperature !== null &&
    minHumidity !== null &&
    maxHumidity !== null
      ? { minTemperature, maxTemperature, minHumidity, maxHumidity }
      : null;
  return { name, range };
}

/**
 * 温湿度計 1 台の推移の 1 ページ（推移の画面のグラフ）。before（省けば明日）より前の `CLIMATE_PAGE_DAYS` 日の値を時刻順に。
 * nextCursor はそのページの始まりの日で、それより前の値が無ければ null。
 * WHY 件数ではなく期間で区切る: グラフは期間で見るもので、開いたときに要る期間が 1 回の取得で揃う。
 */
export async function getReadingPage(
  deviceId: string,
  before: DateString | undefined,
  now: Date = new Date(),
): Promise<HistoryPage<ClimateReading>> {
  const end = before ?? addDays(today(now), 1);
  const from = addDays(end, -CLIMATE_PAGE_DAYS);
  const { rows, hasOlder } = await repository.findMeterReadings(
    deviceId,
    startOfDate(from),
    startOfDate(end),
  );
  return { items: rows.map(toReading), nextCursor: hasOlder ? from : null };
}

/** 温湿度計 1 台の期間の記録（MCP 用。日ごとの最低・最高と、求めれば 1 回ごとの値） */
export type MeterClimate = {
  name: string;
  nearLemon: boolean;
  daily: Omit<repository.DailyRange, 'deviceId'>[];
  readings?: ClimateReading[];
};

/**
 * 期間に記録のある温湿度計ごとの、日ごとの最低・最高（と、withReadings なら 1 回ごとの値）。名前順。
 * 日ごとの最低・最高は SQL で畳む（期間の行をすべて読まない）。
 */
export async function listClimate(
  range: DateRange,
  { withReadings }: { withReadings: boolean },
): Promise<MeterClimate[]> {
  const [meters, daily, readings] = await Promise.all([
    repository.findMetersWithLatest(),
    repository.findDailyRanges(range),
    withReadings ? repository.findReadings(range) : undefined,
  ]);
  return meters.flatMap((meter) => {
    const days = daily.filter((d) => d.deviceId === meter.deviceId);
    if (days.length === 0) return [];
    return [
      {
        name: meter.name,
        nearLemon: meter.nearLemon,
        daily: days.map(({ deviceId: _, ...day }) => day),
        ...(readings && {
          readings: readings.filter((r) => r.deviceId === meter.deviceId).map(toReading),
        }),
      },
    ];
  });
}
