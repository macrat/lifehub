import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DateString } from '../../../../shared/types.ts';
import { dateRangeInput } from '../time.ts';

const day = (date: string) => date as DateString;

describe('期間を読むツールの入力', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-04T03:00:00Z'));
  });
  afterEach(() => vi.useRealTimers());

  it('両方省けば今日から、past なら今日まで days 日間。片方だけなら、そこから days 日間', () => {
    const ahead = dateRangeInput(7, 31);
    const past = dateRangeInput(7, 31, { past: true });
    expect(ahead.resolve({})).toEqual({ from: '2026-12-04', to: '2026-12-10' });
    expect(past.resolve({})).toEqual({ from: '2026-11-28', to: '2026-12-04' });
    expect(past.resolve({ from: day('2026-11-01') })).toEqual({
      from: '2026-11-01',
      to: '2026-11-07',
    });
    expect(past.resolve({ to: day('2026-11-07') })).toEqual({
      from: '2026-11-01',
      to: '2026-11-07',
    });
  });
});
