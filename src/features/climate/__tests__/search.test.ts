import { describe, expect, it } from 'vitest';
import type { ClimateMeter } from '../../../../shared/climate.ts';
import { meterToShow } from '../search.ts';

const meter = (deviceId: string, nearLemon = false): ClimateMeter => ({
  deviceId,
  name: deviceId,
  nearLemon,
  latest: null,
});

describe('推移の画面に出す温湿度計', () => {
  it('選んだ 1 台、無ければレモンのタブの 1 台、それも無ければ一覧の先頭', () => {
    const meters = [meter('A'), meter('B', true), meter('C')];
    expect(meterToShow(meters, 'C')?.deviceId).toBe('C');
    expect(meterToShow(meters, undefined)?.deviceId).toBe('B');
    // 家に無い温湿度計を選んでいたら（消えた・URL を書き換えた）、選んでいないのと同じ
    expect(meterToShow(meters, 'GONE')?.deviceId).toBe('B');
    expect(meterToShow([meter('A'), meter('C')], undefined)?.deviceId).toBe('A');
    expect(meterToShow([], undefined)).toBeUndefined();
  });
});
