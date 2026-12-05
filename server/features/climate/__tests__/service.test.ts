import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DateString } from '../../../../shared/types.ts';
import { clearTables } from '../../../lib/db/test-db.ts';
import { NotFoundError } from '../../../lib/errors.ts';
import {
  getLemonClimate,
  getReadingPage,
  listClimate,
  listMeters,
  recordReadings,
  refreshClimate,
  setLemonMeter,
} from '../service.ts';

const CREDENTIALS = { token: 'test-token', secret: 'test-secret' };
const DEC_4 = { from: '2026-12-04' as DateString, to: '2026-12-04' as DateString };
/** 2026-12-04 の JST 9:00 と 10:00 */
const AT_9 = new Date('2026-12-04T00:00:00Z');
const AT_10 = new Date('2026-12-04T01:00:00Z');

type Device = { deviceId: string; deviceName: string; deviceType: string };
const DEVICES: Device[] = [
  { deviceId: 'METER_A', deviceName: '温湿度計A', deviceType: 'MeterPro' },
  { deviceId: 'METER_B', deviceName: '温湿度計B', deviceType: 'MeterPro' },
  { deviceId: 'METER_C', deviceName: '温湿度計C', deviceType: 'MeterPro' },
  { deviceId: 'PLUG', deviceName: 'プラグ', deviceType: 'Plug Mini (JP)' },
];

/**
 * SwitchBot の API の代わり。デバイス一覧と、台ごとの状態（null の台は SwitchBot の失敗、渡さなかった台は 20℃・50%）を返し、
 * 受けた要求を残す
 */
function serve(statuses: Record<string, { temperature: number; humidity: number } | null>) {
  const requests: Request[] = [];
  const ok = (body: unknown) => Response.json({ statusCode: 100, message: 'success', body });
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string, init?: RequestInit) => {
      requests.push(new Request(input, init));
      const path = new URL(input).pathname;
      if (path === '/v1.1/devices') return ok({ deviceList: DEVICES, infraredRemoteList: [] });
      const id = /^\/v1\.1\/devices\/(\w+)\/status$/.exec(path)?.[1] ?? '';
      const status = id in statuses ? statuses[id] : { temperature: 20, humidity: 50 };
      if (status === null)
        return Response.json({ statusCode: 190, message: 'not synced', body: {} });
      return ok({ deviceId: id, ...status });
    }),
  );
  return requests;
}

describe('climate service', () => {
  beforeEach(clearTables);
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('トークンとシークレットが無ければ何もしない', async () => {
    const requests = serve({});
    expect(await refreshClimate()).toEqual({ skipped: true });
    expect(requests).toEqual([]);
  });

  it('一覧から温湿度計だけを見つけ、同じ時刻の値として記録する', async () => {
    const requests = serve({
      METER_A: { temperature: 8.4, humidity: 40 },
      METER_B: { temperature: 18.2, humidity: 35 },
      METER_C: { temperature: 20.1, humidity: 50 },
    });
    expect(await recordReadings(CREDENTIALS, AT_9)).toEqual({ readings: 3 });
    // 温湿度計でないデバイス（プラグ）の状態は読まない
    expect(requests.map((r) => new URL(r.url).pathname)).not.toContain('/v1.1/devices/PLUG/status');
    // 要求はトークンと署名を持つ
    const [first] = requests;
    expect(first?.headers.get('authorization')).toBe('test-token');
    expect(first?.headers.get('sign')).toMatch(/^[A-Z0-9+/]+=*$/);
    expect(first?.headers.get('nonce')).toBeTruthy();
    expect(first?.headers.get('t')).toMatch(/^\d{13}$/);

    expect(await listMeters()).toEqual([
      {
        deviceId: 'METER_A',
        name: '温湿度計A',
        nearLemon: false,
        latest: { readAt: AT_9.toISOString(), temperature: 8.4, humidity: 40 },
      },
      {
        deviceId: 'METER_B',
        name: '温湿度計B',
        nearLemon: false,
        latest: { readAt: AT_9.toISOString(), temperature: 18.2, humidity: 35 },
      },
      {
        deviceId: 'METER_C',
        name: '温湿度計C',
        nearLemon: false,
        latest: { readAt: AT_9.toISOString(), temperature: 20.1, humidity: 50 },
      },
    ]);
  });

  it('1 台が失敗してもほかの台は記録し、失敗は後で投げる', async () => {
    serve({
      METER_A: { temperature: 8.4, humidity: 40 },
      METER_B: null,
      METER_C: { temperature: 20, humidity: 50 },
    });
    await expect(recordReadings(CREDENTIALS, AT_9)).rejects.toThrow(AggregateError);
    const meters = await listMeters();
    expect(meters.map((m) => [m.name, m.latest?.temperature ?? null])).toEqual([
      ['温湿度計A', 8.4],
      ['温湿度計B', null],
      ['温湿度計C', 20],
    ]);
  });

  it('成功の応答でも 0℃・0% の台は値として記録せず、失敗として投げる', async () => {
    serve({
      METER_A: { temperature: 8.4, humidity: 40 },
      METER_B: { temperature: 0, humidity: 0 },
      METER_C: { temperature: 0, humidity: 0 },
    });
    await expect(recordReadings(CREDENTIALS, AT_9)).rejects.toThrow(AggregateError);
    const meters = await listMeters();
    expect(meters.map((m) => [m.name, m.latest?.temperature ?? null])).toEqual([
      ['温湿度計A', 8.4],
      ['温湿度計B', null],
      ['温湿度計C', null],
    ]);
  });

  it('0℃ でも湿度があれば、0% でも温度があれば、値として記録する', async () => {
    serve({
      METER_A: { temperature: 0, humidity: 75 },
      METER_B: { temperature: 21.3, humidity: 0 },
    });
    await recordReadings(CREDENTIALS, AT_9);
    const meters = await listMeters();
    expect(meters.map((m) => [m.name, m.latest?.temperature, m.latest?.humidity])).toEqual([
      ['温湿度計A', 0, 75],
      ['温湿度計B', 21.3, 0],
      ['温湿度計C', 20, 50],
    ]);
  });

  it('アプリで付け直した名前を追い、レモンの木のそばの 1 台を選び替えられる', async () => {
    serve({
      METER_A: { temperature: 8, humidity: 40 },
      METER_B: { temperature: 18, humidity: 35 },
    });
    await recordReadings(CREDENTIALS, AT_9);
    await setLemonMeter('METER_B');
    await setLemonMeter('METER_C');
    expect((await listMeters()).filter((m) => m.nearLemon).map((m) => m.name)).toEqual([
      '温湿度計C',
    ]);
    await setLemonMeter('METER_B');
    expect((await listMeters()).filter((m) => m.nearLemon).map((m) => m.name)).toEqual([
      '温湿度計B',
    ]);

    DEVICES[1] = { deviceId: 'METER_B', deviceName: '温湿度計D', deviceType: 'MeterPro' };
    try {
      await recordReadings(CREDENTIALS, AT_10);
    } finally {
      DEVICES[1] = { deviceId: 'METER_B', deviceName: '温湿度計B', deviceType: 'MeterPro' };
    }
    expect((await getLemonClimate(AT_10))?.name).toBe('温湿度計D');

    await setLemonMeter(null);
    expect(await getLemonClimate(AT_10)).toBeNull();
    await expect(setLemonMeter('UNKNOWN')).rejects.toThrow(NotFoundError);
  });

  it('レモンの木のそばの温湿度計の、直近 24 時間の最低と最高を返す', async () => {
    serve({ METER_B: { temperature: 3, humidity: 90 } });
    await recordReadings(CREDENTIALS, new Date('2026-12-03T00:00:00Z'));
    serve({ METER_B: { temperature: 12.1, humidity: 45 } });
    await recordReadings(CREDENTIALS, new Date('2026-12-03T01:00:00Z'));
    serve({ METER_B: { temperature: 16.8, humidity: 34 } });
    await recordReadings(CREDENTIALS, AT_9);
    await setLemonMeter('METER_B');
    // 24 時間より前（12/3 の 9:00）の値は入らない
    expect(await getLemonClimate(AT_9)).toEqual({
      name: '温湿度計B',
      range: { minTemperature: 12.1, maxTemperature: 16.8, minHumidity: 34, maxHumidity: 45 },
    });
    // 24 時間に記録が無ければ最低・最高は無い
    expect(await getLemonClimate(new Date('2026-12-06T00:00:00Z'))).toEqual({
      name: '温湿度計B',
      range: null,
    });
  });

  it('温湿度計ごとに、日ごとの最低・最高と 1 回ごとの値を返す', async () => {
    serve({ METER_B: { temperature: 16.5, humidity: 30 } });
    await recordReadings(CREDENTIALS, AT_9);
    serve({ METER_B: { temperature: 19, humidity: 45 } });
    await recordReadings(CREDENTIALS, AT_10);
    // 前の日の JST 23:00（UTC では同じ日）は 12/3 の値
    serve({ METER_B: { temperature: 12, humidity: 60 } });
    await recordReadings(CREDENTIALS, new Date('2026-12-03T14:00:00Z'));

    const lemonOnly = (meters: Awaited<ReturnType<typeof listClimate>>) =>
      meters.filter((m) => m.name === '温湿度計B');
    expect(lemonOnly(await listClimate(DEC_4, { withReadings: false }))).toEqual([
      {
        name: '温湿度計B',
        nearLemon: false,
        daily: [
          {
            date: '2026-12-04',
            minTemperature: 16.5,
            maxTemperature: 19,
            minHumidity: 30,
            maxHumidity: 45,
          },
        ],
      },
    ]);
    const [lemon] = lemonOnly(await listClimate(DEC_4, { withReadings: true }));
    expect(lemon?.readings?.map((r) => r.temperature)).toEqual([16.5, 19]);
  });

  it('1 台の推移を 14 日ずつ、古いほうへ続けて読める', async () => {
    // 12/4 9:00 と、14 日より前（11/20 9:00）・それよりさらに前（11/1 9:00）
    for (const at of ['2026-11-01T00:00:00Z', '2026-11-20T00:00:00Z', '2026-12-04T00:00:00Z']) {
      serve({});
      await recordReadings(CREDENTIALS, new Date(at));
    }
    const now = AT_10;
    const first = await getReadingPage('METER_B', undefined, now);
    // 明日（12/5）より前の 14 日: 11/21〜12/4
    expect(first).toEqual({
      items: [{ readAt: AT_9.toISOString(), temperature: 20, humidity: 50 }],
      nextCursor: '2026-11-21',
    });
    const second = await getReadingPage('METER_B', first.nextCursor ?? undefined, now);
    expect(second.items.map((r) => r.readAt)).toEqual(['2026-11-20T00:00:00.000Z']);
    expect(second.nextCursor).toBe('2026-11-07');
    const third = await getReadingPage('METER_B', second.nextCursor ?? undefined, now);
    expect(third.items.map((r) => r.readAt)).toEqual(['2026-11-01T00:00:00.000Z']);
    expect(third.nextCursor).toBeNull();
  });
});
