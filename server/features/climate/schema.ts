import { sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

/**
 * 家にある SwitchBot の温湿度計。SwitchBot のデバイス一覧から見つけたものを写す（`service.ts` の `recordReadings`）。
 * 名前は SwitchBot のアプリで付けた名前で、取得のたびに追う。一覧から消えた温湿度計も、記録を残すために行を消さない。
 * SwitchBot を写しただけの行なので `created_by` などの共通の列は持たない。人が決めるのは `near_lemon` だけで、
 * それを変えたときだけ `updated_at` を進める。
 * WHY 主キーが SwitchBot のデバイス ID: 一覧の 1 台と行を突き合わせる鍵がこれしか無い。デバイス ID は MAC アドレスと
 * 同じ値に見えるので、DB の外（公開リポジトリ・MCP の出力）には出さない。
 */
export const climateMeters = pgTable(
  'climate_meters',
  {
    deviceId: text('device_id').primaryKey(),
    name: text('name').notNull(),
    /** レモンの木のそばの温湿度計か（レモンの画面に出す 1 台）。true は多くても 1 行（下の索引） */
    nearLemon: boolean('near_lemon').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [uniqueIndex('climate_meters_near_lemon').on(t.nearLemon).where(sql`${t.nearLemon}`)],
);

/**
 * 温湿度計の値の記録（毎時の Cron で 1 台 1 行）。SwitchBot は過去の値を配らないので、取った値を残すほかに履歴は無い。
 * `read_at` は LifeHub が SwitchBot から読んだ時刻（SwitchBot の状態の応答は測った時刻を持たない）。
 * 温度は ℃（0.1 刻み）、湿度は %（整数）で、どちらも SwitchBot の値のまま。
 */
export const climateReadings = pgTable(
  'climate_readings',
  {
    deviceId: text('device_id')
      .notNull()
      .references(() => climateMeters.deviceId),
    readAt: timestamp('read_at', { withTimezone: true }).notNull(),
    temperature: doublePrecision('temperature').notNull(),
    humidity: integer('humidity').notNull(),
  },
  (t) => [primaryKey({ columns: [t.deviceId, t.readAt] })],
);
