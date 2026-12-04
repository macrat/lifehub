import { useEffect, useMemo, useState } from 'react';
import type { ClimateReading } from '../../../shared/climate.ts';
import type { CareLog } from '../../../shared/lemon.ts';
import { type ChartWindow, needsEarlier } from '../../lib/chart-window.ts';
import { defaultWindow, roundWindow } from './climate-chart.ts';

/** 読んだ分の最も古い時刻（どちらの記録も古い順） */
const earliestOf = (time: string | undefined) =>
  time === undefined ? undefined : new Date(time).getTime();

/**
 * 温湿度の推移のグラフの状態: 出している期間と、古いほうの読み足し。期間はここだけが持ち、読み足しの判断が読む。
 * グラフの操作（ドラッグでの移動、ピンチ・ホイールでの拡大縮小）で変わると、グラフから知らせが来る。
 * 温湿度と世話の記録はそれぞれのページで読むので、出している期間の始まりの手前まで読んでいないほうを読み足す
 * （`needsEarlier`）。過去へ動かし続けると、温湿度を読み足した分だけ横軸が伸びて、さらに過去へ動かせる。
 */
export function useClimateChart(
  readings: readonly ClimateReading[],
  loadEarlierReadings: (() => void) | null,
  careLogs: readonly CareLog[],
  loadEarlierCareLogs: (() => void) | null,
) {
  const [initial] = useState(() => defaultWindow(new Date()));
  const [window, setWindow] = useState(initial);
  const earliestReading = earliestOf(readings[0]?.readAt);
  const earliestCareLog = earliestOf(careLogs[0]?.doneAt);

  useEffect(() => {
    if (loadEarlierReadings && needsEarlier(window, earliestReading)) loadEarlierReadings();
  }, [loadEarlierReadings, window, earliestReading]);
  useEffect(() => {
    if (loadEarlierCareLogs && needsEarlier(window, earliestCareLog)) loadEarlierCareLogs();
  }, [loadEarlierCareLogs, window, earliestCareLog]);

  // 横軸: 読んだ最も古い値か最初の期間の始まりの早いほうから、開いた時刻まで（変わるのは古いほうを読み足したときだけ）
  const axis = useMemo(
    () => ({
      start: Math.min(initial.start, earliestReading ?? initial.start),
      end: initial.end,
    }),
    [initial, earliestReading],
  );

  return {
    window,
    axis,
    /** グラフの操作で期間が変わったとき */
    onWindowChange: (next: ChartWindow) => {
      const rounded = roundWindow(next);
      setWindow((prev) =>
        prev.start === rounded.start && prev.end === rounded.end ? prev : rounded,
      );
    },
  };
}
