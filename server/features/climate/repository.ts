import { and, asc, desc, eq, gt, gte, lt, sql } from 'drizzle-orm';
import type { ClimateRange } from '../../../shared/climate.ts';
import { TIME_ZONE } from '../../../shared/constants.ts';
import { type DateRange, instantRange } from '../../../shared/date.ts';
import type { DateString } from '../../../shared/types.ts';
import { db, runBatch } from '../../lib/db/client.ts';
import { climateMeters, climateReadings } from './schema.ts';

export type MeterRow = typeof climateMeters.$inferSelect;
export type ReadingRow = typeof climateReadings.$inferSelect;

/**
 * 一覧で見つけた温湿度計を足し、名前を今の名前にする。名前が変わらなければ行に触らない
 * （`updated_at` は人が `near_lemon` を変えたときの日時なので、名前の追随では進めない）。
 */
export async function upsertMeters(meters: { deviceId: string; name: string }[]): Promise<void> {
  if (meters.length === 0) return;
  await db
    .insert(climateMeters)
    .values(meters)
    .onConflictDoUpdate({
      target: climateMeters.deviceId,
      set: { name: sql`excluded.name` },
      setWhere: sql`${climateMeters.name} <> excluded.name`,
    });
}

/** 値を足す。同じ温湿度計・同じ時刻の行が既にあれば（Cron の再送）足さない */
export async function insertReadings(rows: ReadingRow[]): Promise<void> {
  if (rows.length === 0) return;
  await db.insert(climateReadings).values(rows).onConflictDoNothing();
}

/**
 * 並びを DB の照合順序（環境ごとに違いうる）に任せず、`shared/sort.ts` の `compareKeys` と同じ符号位置の順にする
 */
const byName = sql`${climateMeters.name} collate "C"`;

/** 温湿度計の一覧（名前の符号位置の順） */
export async function findMeters(): Promise<MeterRow[]> {
  return db.select().from(climateMeters).orderBy(byName);
}

/**
 * 温湿度計の一覧（名前の符号位置の順）。それぞれの最新の値（まだ無ければ null）を添える。
 * 最新の値は温湿度計ごとに主キーの索引を 1 回引く（LATERAL）。値の表全体をなめずに済み、溜まった履歴の量に左右されない。
 */
export async function findMetersWithLatest(): Promise<
  (MeterRow & { latest: Omit<ReadingRow, 'deviceId'> | null })[]
> {
  const latest = db
    .select({
      readAt: climateReadings.readAt,
      temperature: climateReadings.temperature,
      humidity: climateReadings.humidity,
    })
    .from(climateReadings)
    .where(eq(climateReadings.deviceId, climateMeters.deviceId))
    .orderBy(desc(climateReadings.readAt))
    .limit(1)
    .as('latest');
  const rows = await db
    .select({
      meter: climateMeters,
      latest: { readAt: latest.readAt, temperature: latest.temperature, humidity: latest.humidity },
    })
    .from(climateMeters)
    .leftJoinLateral(latest, sql`true`)
    .orderBy(byName);
  return rows.map(({ meter, latest }) => ({ ...meter, latest }));
}

/**
 * レモンの木のそばの温湿度計を 1 台にする（null なら選ばない）。選んだ温湿度計が無ければ何も変えずに false を返す。
 * 外すのと付けるのを 1 つのトランザクションの 2 文にするのは、1 文で入れ替えると、行を更新する順によっては
 * 途中で true が 2 行になり、1 台までの索引に当たるため。
 */
export async function setNearLemon(deviceId: string | null): Promise<boolean> {
  if (deviceId === null) {
    await db
      .update(climateMeters)
      .set({ nearLemon: false, updatedAt: new Date() })
      .where(eq(climateMeters.nearLemon, true));
    return true;
  }
  const [exists] = await db
    .select({ deviceId: climateMeters.deviceId })
    .from(climateMeters)
    .where(eq(climateMeters.deviceId, deviceId));
  if (!exists) return false;
  const now = new Date();
  await runBatch((tx) => [
    tx
      .update(climateMeters)
      .set({ nearLemon: false, updatedAt: now })
      .where(and(eq(climateMeters.nearLemon, true), sql`${climateMeters.deviceId} <> ${deviceId}`)),
    tx
      .update(climateMeters)
      .set({ nearLemon: true, updatedAt: now })
      .where(and(eq(climateMeters.deviceId, deviceId), eq(climateMeters.nearLemon, false))),
  ]);
  return true;
}

/** [from, to]（両端を含む JST 暦日）の値（温湿度計ごと・時刻順） */
export async function findReadings(range: DateRange): Promise<ReadingRow[]> {
  const { from, to } = instantRange(range);
  return db
    .select()
    .from(climateReadings)
    .where(and(gte(climateReadings.readAt, from), lt(climateReadings.readAt, to)))
    .orderBy(asc(climateReadings.deviceId), asc(climateReadings.readAt));
}

/** レモンの木のそばの温湿度計のデバイス ID。選んでいなければ undefined */
export async function findLemonMeterId(): Promise<string | undefined> {
  const [row] = await db
    .select({ deviceId: climateMeters.deviceId })
    .from(climateMeters)
    .where(eq(climateMeters.nearLemon, true));
  return row?.deviceId;
}

/** 1 台の [from, to) の値（時刻順）と、from より前にも値があるか */
export async function findMeterReadings(
  deviceId: string,
  from: Date,
  to: Date,
): Promise<{ rows: ReadingRow[]; hasOlder: boolean }> {
  const ofMeter = eq(climateReadings.deviceId, deviceId);
  const [rows, older] = await Promise.all([
    db
      .select()
      .from(climateReadings)
      .where(and(ofMeter, gte(climateReadings.readAt, from), lt(climateReadings.readAt, to)))
      .orderBy(asc(climateReadings.readAt)),
    db
      .select({ deviceId: climateReadings.deviceId })
      .from(climateReadings)
      .where(and(ofMeter, lt(climateReadings.readAt, from)))
      .limit(1),
  ]);
  return { rows, hasOlder: older.length > 0 };
}

/** 1 台の 1 日（JST）の最低・最高 */
export type DailyRange = {
  deviceId: string;
  date: DateString;
  minTemperature: number;
  maxTemperature: number;
  minHumidity: number;
  maxHumidity: number;
};

/**
 * [from, to]（両端を含む JST 暦日）の値を、温湿度計ごと・JST の日ごとの最低・最高に畳む（温湿度計ごと・日付順）。
 * タイムゾーンは値で渡さずに式へ書き込む: 値で渡すと select と group by で別の引数になり、Postgres が同じ式と見なさない。
 */
export async function findDailyRanges(range: DateRange): Promise<DailyRange[]> {
  const { from, to } = instantRange(range);
  const date = sql<DateString>`to_char(${climateReadings.readAt} at time zone ${sql.raw(`'${TIME_ZONE}'`)}, 'YYYY-MM-DD')`;
  return db
    .select({
      deviceId: climateReadings.deviceId,
      date,
      minTemperature: sql`min(${climateReadings.temperature})`.mapWith(Number),
      maxTemperature: sql`max(${climateReadings.temperature})`.mapWith(Number),
      minHumidity: sql`min(${climateReadings.humidity})`.mapWith(Number),
      maxHumidity: sql`max(${climateReadings.humidity})`.mapWith(Number),
    })
    .from(climateReadings)
    .where(and(gte(climateReadings.readAt, from), lt(climateReadings.readAt, to)))
    .groupBy(climateReadings.deviceId, date)
    .orderBy(asc(climateReadings.deviceId), asc(date));
}

/**
 * レモンの木のそばの温湿度計の名前と、since より後の値の最低・最高（1 回の問い合わせで畳む）。
 * 選んでいなければ undefined、選んでいても since より後の値が無ければ range は null
 * （値の列はどれも NOT NULL なので、最低・最高は 4 つとも null か、4 つとも値がある。型は 4 つとも null を含め、
 * 最低気温で null を確かめる）。
 */
export async function findLemonRange(
  since: Date,
): Promise<{ name: string; range: ClimateRange | null } | undefined> {
  const [row] = await db
    .select({
      name: climateMeters.name,
      minTemperature: sql<number | null>`min(${climateReadings.temperature})`,
      maxTemperature: sql<number | null>`max(${climateReadings.temperature})`,
      minHumidity: sql<number | null>`min(${climateReadings.humidity})`,
      maxHumidity: sql<number | null>`max(${climateReadings.humidity})`,
    })
    .from(climateMeters)
    .leftJoin(
      climateReadings,
      and(eq(climateReadings.deviceId, climateMeters.deviceId), gt(climateReadings.readAt, since)),
    )
    .where(eq(climateMeters.nearLemon, true))
    .groupBy(climateMeters.deviceId);
  if (!row) return undefined;
  const { name, minTemperature, maxTemperature, minHumidity, maxHumidity } = row;
  return {
    name,
    range:
      minTemperature === null
        ? null
        : {
            minTemperature: Number(minTemperature),
            maxTemperature: Number(maxTemperature),
            minHumidity: Number(minHumidity),
            maxHumidity: Number(maxHumidity),
          },
  };
}
