import { describe, expect, it } from 'vitest';
import { needsEarlier } from '../chart-window.ts';

describe('グラフの期間', () => {
  it('出している期間の始まりより、期間の長さの半分手前まで読んでいなければ古いほうを読み足す', () => {
    const at = (date: string) => new Date(date).getTime();
    const window = { start: at('2026-07-06'), end: at('2026-10-06') };
    expect(needsEarlier(window, at('2026-07-07'))).toBe(true);
    expect(needsEarlier(window, at('2026-05-01'))).toBe(false);
    expect(needsEarlier(window, undefined)).toBe(true);
  });
});
