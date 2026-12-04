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
