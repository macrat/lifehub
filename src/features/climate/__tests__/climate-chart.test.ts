import { describe, expect, it } from 'vitest';
import type { CareLog } from '../../../../shared/lemon.ts';
import {
  axisRanges,
  chartOption,
  defaultWindow,
  roundWindow,
  tooltipText,
} from '../climate-chart.ts';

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

  it('縦軸は出している期間の値の最小と最大を、刻みの半分の余白を足して、気温は 1℃・湿度は 5% の刻みに外へ丸める', () => {
    const at = (iso: string, temperature: number, humidity: number) => ({
      readAt: iso,
      temperature,
      humidity,
    });
    const readings = [
      at('2026-11-01T00:00:00Z', -3, 90), // 期間の外
      at('2026-12-01T00:00:00Z', 9.4, 44),
      at('2026-12-02T00:00:00Z', 16.2, 51),
    ];
    const window = {
      start: new Date('2026-11-30T00:00:00Z').getTime(),
      end: new Date('2026-12-03T00:00:00Z').getTime(),
    };
    expect(axisRanges(readings, window)).toEqual({
      yAxis: [
        { min: 8, max: 17 },
        { min: 40, max: 55 },
      ],
    });
    // 値がちょうど刻みの上でも、線が上端・下端に接しないよう 1 刻み外へ広がる
    expect(
      axisRanges([at('2026-12-01T00:00:00Z', 10, 45), at('2026-12-02T00:00:00Z', 16, 50)], window),
    ).toEqual({
      yAxis: [
        { min: 9, max: 17 },
        { min: 40, max: 55 },
      ],
    });
    // 期間に値が無ければ読んだ値すべての範囲
    expect(axisRanges(readings, { start: 0, end: 1 }).yAxis[0]).toEqual({
      min: 'dataMin',
      max: 'dataMax',
    });
  });
});
