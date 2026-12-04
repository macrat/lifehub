import { compareKeys } from './sort.ts';

/** 温度（℃）と湿度（%）の、ある期間の最低と最高 */
export type ClimateRange = {
  minTemperature: number;
  maxTemperature: number;
  minHumidity: number;
  maxHumidity: number;
};

/**
 * レモンの木のそばの温湿度計の、直近 24 時間の最低と最高（レモン画面の気温・湿度のタイル）。
 * 24 時間に記録が無ければ range は null。
 */
export type LemonClimate = { name: string; range: ClimateRange | null };

/** 直近の最低・最高を数える時間（レモン画面のタイル） */
export const LEMON_CLIMATE_HOURS = 24;

/** 温湿度計の 1 回の値（`readAt` は LifeHub が SwitchBot から読んだ時刻。ISO 8601） */
export type ClimateReading = { readAt: string; temperature: number; humidity: number };

/** 時刻の古い順（推移の 1 ページの中の並び。`HistoryPage` は古い順） */
export function sortClimateReadings(readings: ClimateReading[]): ClimateReading[] {
  return readings.toSorted((a, b) => compareKeys(a.readAt, b.readAt));
}

/** 温湿度計 1 台（推移の画面のセンサーの切り替えと、レモンのタブに出す 1 台を選ぶ画面の一覧の 1 行） */
export type ClimateMeter = {
  deviceId: string;
  name: string;
  nearLemon: boolean;
  /** 最新の値。まだ 1 度も読めていなければ null */
  latest: ClimateReading | null;
};

/** 推移の画面を開いたときに出す期間（日） */
export const CLIMATE_WINDOW_DAYS = 7;

/**
 * 推移の 1 ページの日数。開いたときに要る期間（最初に出す 1 週間と、その半分手前までの先読み）が 1 回の取得で揃う長さ。
 * 1 台で 1 日 24 件ほどなので、1 ページは 300 件あまり
 */
export const CLIMATE_PAGE_DAYS = CLIMATE_WINDOW_DAYS * 2;
