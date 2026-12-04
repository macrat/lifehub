import { describe, expect, it } from 'vitest';
import type { CareLog } from '../../../../shared/lemon.ts';
import { chartOption, defaultWindow, roundWindow, tooltipText } from '../climate-chart.ts';

const HOUR = 60 * 60 * 1000;
const log = (doneAt: string, careTypes: CareLog['careTypes']): CareLog => ({
  id: doneAt,
  careTypes,
  doneAt,
  note: careTypes.length === 0 ? 'メモ' : null,
  createdBy: null,
  apiKeyName: null,
});

describe('温湿度の推移のグラフ', () => {
  it('開いたときは今までの 1 週間を出し、操作で動かした期間は時に丸めて持つ', () => {
    const now = new Date('2026-12-04T01:23:45Z');
    expect(defaultWindow(now)).toEqual({
      start: now.getTime() - 7 * 24 * HOUR,
      end: now.getTime(),
    });
    expect(roundWindow({ start: now.getTime(), end: now.getTime() + HOUR })).toEqual({
      start: new Date('2026-12-04T01:00:00Z').getTime(),
      end: new Date('2026-12-04T02:00:00Z').getTime(),
    });
  });

  it('押した時刻と、そのときの気温・湿度を出す', () => {
    expect(tooltipText({ readAt: '2026-12-02T19:00:00Z', temperature: 9.4, humidity: 44 })).toBe(
      '12/3 04:00<br>気温 9.4℃<br>湿度 44%',
    );
  });

  it('世話の記録は 1 件を 1 本の線にして上下のグラフに通し、項目の無い記録（メモ）は線を引かない', () => {
    const option = chartOption({
      readings: [],
      careLogs: [
        log('2026-12-01T00:00:00Z', ['mist', 'fertilize']),
        log('2026-12-02T00:00:00Z', []),
      ],
      axis: { start: 0, end: 1 },
      mode: 'light',
      lineColor: 'gray',
      icons: null,
    });
    const series = Array.isArray(option.series) ? option.series : [];
    const marks = series.map((s) => s.markLine?.data);
    expect(marks).toEqual([
      [{ xAxis: new Date('2026-12-01T00:00:00Z').getTime(), name: 'mist fertilize' }],
      [{ xAxis: new Date('2026-12-01T00:00:00Z').getTime(), name: 'mist fertilize' }],
    ]);
  });
});
