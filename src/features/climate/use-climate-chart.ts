import type { ClimateReading } from '../../../shared/climate.ts';
import type { CareLog } from '../../../shared/lemon.ts';
import { useChartWindow, useLoadEarlier } from '../../lib/chart-window.ts';
import { defaultWindow, roundWindow } from './climate-chart.ts';

/** 読んだ分の最も古い時刻（どちらの記録も古い順） */
const earliestOf = (time: string | undefined) =>
  time === undefined ? undefined : new Date(time).getTime();

/**
 * 温湿度の推移のグラフの状態（`useChartWindow`）。期間は時に丸めて持つ。
 * 温湿度と世話の記録はそれぞれのページで読むので、読んでいないほうをそれぞれ読み足す。横軸が伸びるのは温湿度を読み足したとき。
 */
export function useClimateChart(
  readings: readonly ClimateReading[],
  loadEarlierReadings: (() => void) | null,
  careLogs: readonly CareLog[],
  loadEarlierCareLogs: (() => void) | null,
) {
  const earliestReading = earliestOf(readings[0]?.readAt);
  const chart = useChartWindow(() => defaultWindow(new Date()), roundWindow, earliestReading);
  useLoadEarlier(chart.window, earliestReading, loadEarlierReadings);
  useLoadEarlier(chart.window, earliestOf(careLogs[0]?.doneAt), loadEarlierCareLogs);
  return chart;
}
