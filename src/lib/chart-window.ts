import { useEffect, useMemo, useState } from 'react';

/**
 * グラフ（ECharts の時間軸）の期間。グラフの部品（`lib/ui/use-echarts.ts`）と、期間を持つ機能の側（口座の推移・温湿度の推移）が使う。
 */

/** グラフに出している期間（時間軸の値。時刻の数） */
export type ChartWindow = { start: number; end: number };

/**
 * 古いほうを読み足す境目: 出している期間の始まりから、期間の長さの半分より手前まで読んでいなければ読み足す。
 * 過去へ動かし続けると、読み足した分だけ軸が伸びて、さらに過去へ動かせる
 */
export function needsEarlier(window: ChartWindow, earliest: number | undefined): boolean {
  return earliest === undefined || earliest > window.start - (window.end - window.start) / 2;
}

/**
 * 推移のグラフの期間の状態。期間はここだけが持ち、グラフ・表示・読み足しの判断が読む。
 * グラフの操作（ピンチ・ホイールでの拡大縮小、ドラッグでの移動）で変わると、グラフから `onWindowChange` に知らせが来る。
 * 期間は `round` で丸めて持ち、丸めた値が変わらない知らせでは描き直さない（操作の間は知らせが 1 秒に何十回も来る）。
 * 横軸は、読んだ最も古い値（`earliest`）か最初の期間の始まりの早いほうから、開いたときの期間の終わりまで
 * （変わるのは古いほうを読み足したときだけ）。
 */
export function useChartWindow(
  initialWindow: () => ChartWindow,
  round: (window: ChartWindow) => ChartWindow,
  earliest: number | undefined,
) {
  const [initial] = useState(initialWindow);
  const [window, setWindow] = useState(initial);
  const axis = useMemo(
    () => ({ start: Math.min(initial.start, earliest ?? initial.start), end: initial.end }),
    [initial, earliest],
  );
  return {
    window,
    axis,
    /** グラフの操作で期間が変わったとき */
    onWindowChange: (next: ChartWindow) => {
      const rounded = round(next);
      setWindow((prev) =>
        prev.start === rounded.start && prev.end === rounded.end ? prev : rounded,
      );
    },
  };
}

/**
 * 出している期間の始まりの手前まで読んでいなければ、古いほうのページを続けて読み足す（`needsEarlier`）。
 * 記録を別々のページで読むグラフは、記録ごとに呼ぶ
 */
export function useLoadEarlier(
  window: ChartWindow,
  earliest: number | undefined,
  loadEarlier: (() => void) | null,
) {
  useEffect(() => {
    if (loadEarlier && needsEarlier(window, earliest)) loadEarlier();
  }, [loadEarlier, window, earliest]);
}
