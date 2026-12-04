import { startOfDate, startOfDay, today } from '../../../shared/date.ts';
import type { MoneyBalance } from '../../../shared/money.ts';
import { type ChartWindow, useChartWindow, useLoadEarlier } from '../../lib/chart-window.ts';
import { usePatchSearch } from '../../lib/search.ts';
import { defaultWindow } from './balance-chart.ts';

/** 日に丸める（表示も読み足しの判断も日で足りる） */
const roundToDay = ({ start, end }: ChartWindow): ChartWindow => {
  const day = (time: number) => startOfDay(new Date(time)).getTime();
  return { start: day(start), end: day(end) };
};

/**
 * 残高の推移のグラフの状態（`useChartWindow`）。期間はグラフ・AppBar の期間の表示・読み足しの判断が読み、日に丸めて持つ。
 * balances は日の古い順。
 */
export function useBalanceChart(
  balances: readonly MoneyBalance[],
  loadEarlier: (() => void) | null,
) {
  const first = balances[0]?.on;
  const earliest = first === undefined ? undefined : startOfDate(first).getTime();
  const chart = useChartWindow(() => defaultWindow(today()), roundToDay, earliest);
  useLoadEarlier(chart.window, earliest, loadEarlier);
  return chart;
}

/**
 * 出す口座の選び直し（絞り込みの欄）。選んだ口座は URL（accounts）にあり、並びはいつも口座の順（names）にそろえる。
 * 選び直しは履歴に積まない（戻るでお金の画面へ戻れるように）
 */
export function useBalanceAccounts(selected: readonly string[], names: readonly string[]) {
  const patchSearch = usePatchSearch();
  return (name: string, checked: boolean) =>
    patchSearch(
      { accounts: names.filter((n) => (n === name ? checked : selected.includes(n))) },
      { replace: true },
    );
}
