/** 温度（℃）と湿度（%）の、ある期間の最低と最高 */
type ClimateRange = {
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
