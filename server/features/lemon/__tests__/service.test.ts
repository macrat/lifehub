import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { jst } from '../../../../shared/__tests__/jst.ts';
import { addDays } from '../../../../shared/date.ts';
import { newId } from '../../../../shared/id.ts';
import { dateStringSchema } from '../../../../shared/validation/common.ts';
import { type CareLogListQuery, careLogSchema } from '../../../../shared/validation/lemon.ts';
import { clearTables, createTestUser } from '../../../lib/db/test-db.ts';
import { env } from '../../../lib/env.ts';
import * as climate from '../../climate/repository.ts';
import { getStatus, listLogs, logCare, updateLog } from '../service.ts';

describe('lemon service', () => {
  let userId: string;
  beforeEach(async () => {
    await clearTables();
    userId = await createTestUser('A');
  });

  it('1 件の記録が複数の項目を進め、項目ごとに最終実施日と経過日数（JST の暦日差）を返す', async () => {
    await logCare(
      { careTypes: ['water'], doneAt: jst('2026-09-10T23:30:00'), note: null },
      { userId },
    );
    await logCare(
      // 葉水と水やりはまとめてやり、その過程で開花に気づく
      { careTypes: ['mist', 'water', 'bloom'], doneAt: jst('2026-09-12T08:00:00'), note: null },
      { userId },
    );
    await logCare(
      { careTypes: ['mist'], doneAt: jst('2026-09-13T08:00:00'), note: 'たっぷり' },
      { userId },
    );
    const status = await getStatus(jst('2026-09-14T00:10:00'));
    expect(status).toEqual([
      { careType: 'mist', lastDoneAt: jst('2026-09-13T08:00:00').toISOString(), daysSince: 1 },
      { careType: 'water', lastDoneAt: jst('2026-09-12T08:00:00').toISOString(), daysSince: 2 },
      { careType: 'fertilize', lastDoneAt: null, daysSince: null },
      { careType: 'bloom', lastDoneAt: jst('2026-09-12T08:00:00').toISOString(), daysSince: 2 },
      { careType: 'drop', lastDoneAt: null, daysSince: null },
      { careType: 'harvest', lastDoneAt: null, daysSince: null },
    ]);
  });

  it('項目を 1 つも持たない記録（メモ）はどのタイルも動かさない', async () => {
    await logCare({ careTypes: [], doneAt: jst('2026-09-13T08:00:00'), note: '新芽' }, { userId });
    const status = await getStatus(jst('2026-09-14T00:10:00'));
    expect(status.every((s) => s.lastDoneAt === null)).toBe(true);
    expect((await listLogs({})).items).toMatchObject([{ careTypes: [], note: '新芽' }]);
  });

  it('項目の並びは入力の順ではなく CARE_TYPES の順に揃う（重複も落ちる）', async () => {
    const input = careLogSchema.parse({
      careTypes: ['harvest', 'mist', 'bloom', 'mist'],
      doneAt: jst('2026-09-13T08:00:00').toISOString(),
      note: null,
    });
    expect((await logCare(input, { userId })).careTypes).toEqual(['mist', 'bloom', 'harvest']);
  });

  it('項目もメモも無い記録は DB が弾く（何も残らない記録は作れない）', async () => {
    await expect(
      logCare({ careTypes: [], doneAt: jst('2026-09-13T08:00:00'), note: null }, { userId }),
    ).rejects.toThrow();
  });

  it('記録した人を持ち、API キーで入れた記録は人の代わりにキーの名前を持つ', async () => {
    const doneAt = jst('2026-09-10T08:00:00');
    const known = await logCare({ careTypes: ['water'], doneAt, note: null }, { userId });
    const viaKey = await logCare(
      { careTypes: ['mist'], doneAt, note: null },
      { apiKeyName: '玄関のボタン' },
    );

    expect(known).toMatchObject({ createdBy: userId, apiKeyName: null });
    expect(viaKey).toMatchObject({ createdBy: null, apiKeyName: '玄関のボタン' });
    expect((await listLogs({})).items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: known.id, createdBy: userId, apiKeyName: null }),
        expect.objectContaining({ id: viaKey.id, createdBy: null, apiKeyName: '玄関のボタン' }),
      ]),
    );
  });

  it('編集した後に古い作成が送り直されても、編集は巻き戻らない', async () => {
    const id = newId();
    const input = { careTypes: ['water' as const], doneAt: jst('2026-09-10T08:00:00'), note: null };
    await logCare(input, { userId }, id);
    await updateLog(id, { ...input, note: '追肥の予定' }, userId);
    const resent = await logCare(input, { userId }, id);

    expect(resent).toMatchObject({ id, note: '追肥の予定' });
    expect((await listLogs({})).items).toMatchObject([{ id, note: '追肥の予定' }]);
  });

  it('記録を編集すると全項目が置き換わり、状態にも反映される', async () => {
    const log = await logCare(
      { careTypes: ['water'], doneAt: jst('2026-09-10T08:00:00'), note: null },
      { userId },
    );
    await updateLog(
      log.id,
      {
        careTypes: ['fertilize'],
        doneAt: jst('2026-09-12T08:00:00'),
        note: 'まちがえて水やりで記録していた',
      },
      userId,
    );

    expect((await listLogs({})).items).toEqual([
      {
        id: log.id,
        careTypes: ['fertilize'],
        doneAt: jst('2026-09-12T08:00:00').toISOString(),
        note: 'まちがえて水やりで記録していた',
        // 記録した人は編集しても変わらない
        createdBy: userId,
        apiKeyName: null,
      },
    ]);

    // 直した項目の方にだけ日付が付く（元の項目は未実施に戻る）
    const status = await getStatus(jst('2026-09-14T00:10:00'));
    expect(status).toContainEqual({
      careType: 'water',
      lastDoneAt: null,
      daysSince: null,
    });
    expect(status).toContainEqual({
      careType: 'fertilize',
      lastDoneAt: jst('2026-09-12T08:00:00').toISOString(),
      daysSince: 2,
    });
  });

  describe('記録のページ', () => {
    const on = dateStringSchema.parse;
    const log = (doneAt: string, values: Partial<Parameters<typeof logCare>[0]> = {}) =>
      logCare({ careTypes: ['water'], doneAt: jst(doneAt), note: null, ...values }, { userId });

    it('新しいほうから 1 ページを古い順で返し、JST の日の途中では切らない', async () => {
      // JST の 1/1〜2/18 に 1 日 1 件（49 件）。1/2 には 0:30 と 23:30 にもう 2 件（UTC では前日と当日）
      await Promise.all([
        ...Array.from({ length: 49 }, (_, d) => log(`${addDays(on('2026-01-01'), d)}T12:00:00`)),
        log('2026-01-02T00:30:00'),
        log('2026-01-02T23:30:00'),
      ]);

      // 新しいほうから 50 件目は 1/2 の記録。1/2 の 3 件はすべてこのページに入る
      const first = await listLogs({});
      expect(first.items).toHaveLength(50);
      expect(first.items[0]?.doneAt).toBe(jst('2026-01-02T00:30:00').toISOString());
      expect(first.items.map((l) => l.doneAt)).toEqual(first.items.map((l) => l.doneAt).sort());
      expect(first.nextCursor).toBe('2026-01-02');

      const second = await listLogs({ before: on('2026-01-02') });
      expect(second.items.map((l) => l.doneAt)).toEqual([jst('2026-01-01T12:00:00').toISOString()]);
      expect(second.nextCursor).toBeNull();
    });

    it('項目・実施日の範囲（JST の暦日、両端を含む）・メモで絞り込む', async () => {
      await log('2026-09-01T00:30:00', { careTypes: ['mist', 'water'] });
      await log('2026-09-02T23:30:00', { careTypes: ['fertilize'], note: '液肥を 100% 薄めず' });
      await log('2026-09-03T00:00:00', { careTypes: [], note: '新芽' });
      const doneAts = async (query: CareLogListQuery) =>
        (await listLogs(query)).items.map((l) => l.doneAt);
      expect(await doneAts({ kind: 'mist' })).toEqual([jst('2026-09-01T00:30:00').toISOString()]);
      expect(await doneAts({ kind: 'water' })).toHaveLength(1);
      expect(await doneAts({ since: on('2026-09-02'), until: on('2026-09-02') })).toEqual([
        jst('2026-09-02T23:30:00').toISOString(),
      ]);
      expect(await doneAts({ q: '100%' })).toHaveLength(1);
      expect(await doneAts({ q: '新芽' })).toEqual([jst('2026-09-03T00:00:00').toISOString()]);
    });
  });

  describe('世話の直後の温湿度', () => {
    /** SwitchBot の状態の応答（null なら失敗を返す）。読んだ温湿度計を残す */
    function serveStatus(status: { temperature: number; humidity: number } | null) {
      const asked: string[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (input: string) => {
          asked.push(new URL(input).pathname);
          return status
            ? Response.json({ statusCode: 100, message: 'success', body: status })
            : Response.json({ statusCode: 190, message: 'not synced', body: {} });
        }),
      );
      return asked;
    }
    const readings = async () =>
      (await climate.findMetersWithLatest()).map((m) => [m.name, m.latest?.temperature ?? null]);

    // 世話の直後に温湿度計を読む（`logCare`）のはトークンがあるときだけなので、この間だけあることにする
    // （テストのモジュールは使い回すので、vi.mock ではなく値を差し替えて戻す）
    const saved = { token: env.SWITCHBOT_TOKEN, secret: env.SWITCHBOT_SECRET };
    beforeEach(async () => {
      Object.assign(env, { SWITCHBOT_TOKEN: 'test-token', SWITCHBOT_SECRET: 'test-secret' });
      await climate.upsertMeters([
        { deviceId: 'METER_B', name: '温湿度計B' },
        { deviceId: 'METER_A', name: '温湿度計A' },
      ]);
      await climate.setNearLemon('METER_B');
    });
    afterEach(() => {
      Object.assign(env, { SWITCHBOT_TOKEN: saved.token, SWITCHBOT_SECRET: saved.secret });
      vi.unstubAllGlobals();
    });

    it('今の日時の記録なら、保存した後でレモンのタブの 1 台だけを読んで記録する', async () => {
      const asked = serveStatus({ temperature: 18.5, humidity: 40 });
      const doneAt = new Date(Date.now() - 4 * 60 * 1000);
      await logCare({ careTypes: ['water'], doneAt, note: null }, { userId });
      expect(asked).toEqual(['/v1.1/devices/METER_B/status']);
      expect(await readings()).toEqual([
        ['温湿度計A', null],
        ['温湿度計B', 18.5],
      ]);
    });

    it('5 分より前の日時で付けた記録では読まない', async () => {
      const asked = serveStatus({ temperature: 18.5, humidity: 40 });
      const doneAt = new Date(Date.now() - 6 * 60 * 1000);
      await logCare({ careTypes: ['water'], doneAt, note: null }, { userId });
      expect(asked).toEqual([]);
    });

    it('読めなくても記録の保存は成功のまま、温湿度は書かない', async () => {
      serveStatus(null);
      const log = await logCare(
        { careTypes: ['mist'], doneAt: new Date(), note: null },
        { userId },
      );
      expect((await listLogs({})).items.map((l) => l.id)).toEqual([log.id]);
      expect(await readings()).toEqual([
        ['温湿度計A', null],
        ['温湿度計B', null],
      ]);
    });

    it('SwitchBot が 0℃・0% を返したら、記録の保存は成功のまま、温湿度は書かない', async () => {
      serveStatus({ temperature: 0, humidity: 0 });
      const log = await logCare(
        { careTypes: ['water'], doneAt: new Date(), note: null },
        { userId },
      );
      expect((await listLogs({})).items.map((l) => l.id)).toEqual([log.id]);
      expect(await readings()).toEqual([
        ['温湿度計A', null],
        ['温湿度計B', null],
      ]);
    });
  });
});
