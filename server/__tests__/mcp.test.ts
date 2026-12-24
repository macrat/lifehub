import { beforeEach, describe, expect, it } from 'vitest';
import { addDays, today } from '../../shared/date.ts';
import { newId } from '../../shared/id.ts';
import { climateMeters, climateReadings } from '../features/climate/schema.ts';
import { grantConsent, TEST_CLIENT_ID } from '../features/mcp-clients/__tests__/fixtures.ts';
import { moneyRecords } from '../features/money/schema.ts';
import { db } from '../lib/db/client.ts';
import { resetUsers } from '../lib/db/test-db.ts';
import { serveMcp } from '../mcp.ts';
import { call, connect, type Day, type Entry, fail, readDays, run } from './mcp-client.ts';

describe('MCP server', () => {
  let userId: string;
  let otherId: string;
  beforeEach(async () => {
    ({ userId, partnerId: otherId } = await resetUsers());
  });

  it('タイムラインを中心にしたツールを、説明と性質（読むだけか）付きで公開する', async () => {
    const client = await connect(userId);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(
      [
        'get_overview',
        'read_timeline',
        'delete_entry',
        'add_event',
        'update_event',
        'set_task_done',
        'add_expense',
        'update_expense',
        'log_lemon_care',
        'update_lemon_log',
        'add_memo',
        'update_memo',
        'get_weather',
        'get_temperature_humidity',
      ].sort(),
    );
    for (const tool of tools) {
      expect(tool.description, tool.name).toBeTruthy();
      // 入力の最上位はオブジェクト（anyOf にしない）
      expect(tool.inputSchema.type, tool.name).toBe('object');
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(
        ['get_overview', 'read_timeline', 'get_weather', 'get_temperature_humidity'].includes(
          tool.name,
        ),
      );
    }
    expect(tools.find((t) => t.name === 'delete_entry')?.annotations?.destructiveHint).toBe(true);
    expect(client.getInstructions()).toContain('get_overview');
    // 説明が名前で指すツール（snake_case。add_* は接頭辞）は、どれも公開している（改名したツールを指し残さない）
    const texts = tools.map((t) => `${t.description} ${JSON.stringify(t.inputSchema)}`);
    for (const [ref] of [client.getInstructions(), ...texts]
      .join(' ')
      .matchAll(/\b[a-z]+(?:_[a-z*]+)+/g)) {
      const matches = (name: string) =>
        ref.endsWith('*') ? name.startsWith(ref.slice(0, -1)) : name === ref;
      expect(
        tools.some((t) => matches(t.name)),
        ref,
      ).toBe(true);
    }
  });

  it('一覧の変化を購読されても、接続を開いたまま保たずに応答を終える', async () => {
    const consentId = await grantConsent(userId, TEST_CLIENT_ID);
    const response = await serveMcp(
      new Request('http://localhost/api/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json, text/event-stream',
          'mcp-protocol-version': '2026-07-28',
          'mcp-method': 'subscriptions/listen',
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'subscriptions/listen',
          params: {
            notifications: {
              toolsListChanged: true,
              promptsListChanged: true,
              resourcesListChanged: true,
            },
            _meta: {
              'io.modelcontextprotocol/protocolVersion': '2026-07-28',
              'io.modelcontextprotocol/clientInfo': { name: 'test', version: '0.0.0' },
              'io.modelcontextprotocol/clientCapabilities': {},
            },
          },
        }),
      }),
      { userId, clientId: TEST_CLIENT_ID, consentId },
    );
    // 開いたままなら text() が終わらず、テストが時間切れで落ちる
    expect(await response.text()).toContain('"resultType":"complete"');
  });

  it('get_overview は今日・ユーザーの名前と自分・今日と明日の日・レモンの状況を返す', async () => {
    const client = await connect(userId);
    const overview = await call<{
      today: string;
      now: string;
      users: { name: string; isMe: boolean }[];
      days: Day[];
      expenseSettlements: unknown[];
      lemon: { careType: string }[];
    }>(client, 'get_overview');
    expect(overview.today).toBe(today());
    expect(overview.now).toMatch(/\+09:00$/);
    expect(overview.users.map((u) => [u.name, u.isMe])).toEqual([
      ['A', true],
      ['B', false],
    ]);
    expect(overview.days.map((d) => d.date)).toEqual([today(), addDays(today(), 1)]);
    expect(overview.expenseSettlements).toEqual([]);
    expect(overview.lemon.map((s) => s.careType)).toContain('water');
  });

  describe('立替', () => {
    it('名前と "shared" で記録し、日付を省くと今日、記録した後の精算を返す', async () => {
      const client = await connect(userId);
      const result = await call<{ entry: Entry; settlements: unknown[] }>(client, 'add_expense', {
        amount: 1000,
        description: 'スーパー',
        paidFor: 'shared',
      });
      expect(result.entry).toMatchObject({
        date: today(),
        paidBy: 'A',
        paidFor: 'shared',
        amount: 1000,
      });
      expect(result.settlements).toEqual([{ payer: 'shared', payee: 'A', amount: 1000 }]);

      const updated = await call<{ entry: Entry; settlements: unknown[] }>(
        client,
        'update_expense',
        { ref: result.entry.ref, amount: 2000 },
      );
      expect(updated.entry).toMatchObject({ amount: 2000, description: 'スーパー' });
      expect(updated.settlements).toEqual([{ payer: 'shared', payee: 'A', amount: 2000 }]);
      expect(await fail(client, 'update_expense', { ref: result.entry.ref, paidFor: 'me' })).toBe(
        'From と To に同じ相手は選べません',
      );

      // 精算は、払った側から受け取った側への立替として記録する（共有口座からの引き出しは paidBy が "shared"）
      const settled = await call<{ entry: Entry; settlements: unknown[] }>(client, 'add_expense', {
        amount: 2000,
        description: '精算',
        paidBy: 'shared',
        paidFor: 'me',
      });
      expect(settled.entry).toMatchObject({ paidBy: 'shared', paidFor: 'A' });
      expect(settled.settlements).toEqual([]);
    });

    it('知らない人の名前は、選べる名前を文で返す', async () => {
      const client = await connect(userId);
      const message = await fail(client, 'add_expense', {
        amount: 100,
        description: 'パン',
        paidFor: 'C',
      });
      expect(message).toContain('"A"');
      expect(message).toContain('"B"');
    });

    it('種類の違う ref を渡すと、何の ref かを文で返す', async () => {
      const client = await connect(userId);
      const memo = await call<Entry>(client, 'add_memo', { body: 'ねじ' });
      expect(await fail(client, 'update_expense', { ref: memo.ref, amount: 1 })).toContain('メモ');
    });
    it('取り込んだ入出金は expense として account 付きで読め、ref を持たない（直せない）', async () => {
      const client = await connect(userId);
      await db.insert(moneyRecords).values({
        id: newId(),
        sourceId: 'mf-1',
        account: 'テスト銀行',
        occurredOn: today(),
        originalDescription: '振込 タロウ',
        description: 'タロウ の入金',
        amount: 50_000,
        fromUserId: userId,
        toUserId: null,
      });
      const [day] = await readDays(client, { from: today(), to: today(), types: ['expense'] });
      const [entry] = day?.entries ?? [];
      expect(entry).toEqual({
        type: 'expense',
        date: today(),
        account: 'テスト銀行',
        amount: 50_000,
        description: 'タロウ の入金',
        paidBy: 'A',
        paidFor: 'shared',
      });
    });
  });

  describe('レモン・メモ', () => {
    it('世話の日時を省くと今で、直すと省いた項目は今のまま', async () => {
      const client = await connect(userId);
      const log = await call<Entry>(client, 'log_lemon_care', { careTypes: ['water', 'mist'] });
      expect(log).toMatchObject({ careTypes: ['mist', 'water'], by: 'A' });
      expect(log.at).toMatch(new RegExp(`^${today()}T`));

      const updated = await call<Entry>(client, 'update_lemon_log', { ref: log.ref, note: '新芽' });
      expect(updated).toMatchObject({ careTypes: ['mist', 'water'], note: '新芽', at: log.at });
      const retyped = await call<Entry>(client, 'update_lemon_log', {
        ref: log.ref,
        careTypes: ['water'],
      });
      expect(retyped).toMatchObject({ careTypes: ['water'], note: '新芽', at: log.at });
      expect(await fail(client, 'log_lemon_care', { careTypes: [] })).toContain('メモ');
    });

    it('メモは書いた本人だけが直せ、タイムラインで q で探せる', async () => {
      const client = await connect(userId);
      const memo = await call<Entry>(client, 'add_memo', { body: '洗剤が切れそう' });
      expect(memo).toMatchObject({ type: 'memo', body: '洗剤が切れそう', by: 'A', via: 'MCP' });

      const other = await connect(otherId);
      expect(await fail(other, 'update_memo', { ref: memo.ref, body: '別' })).toContain('ほかの人');
      await call(client, 'update_memo', { ref: memo.ref, body: '洗剤を買う' });
      const days = await readDays(client, { q: '洗剤', from: addDays(today(), -30), to: today() });
      expect(days.flatMap((d) => d.entries.map((e) => e.body))).toEqual(['洗剤を買う']);

      await run(client, 'delete_entry', { ref: memo.ref });
      expect(await readDays(client, { q: '洗剤', from: today(), to: today() })).toEqual([]);
    });

    it('メモには書いた MCP クライアントの登録の名前を残す', async () => {
      await grantConsent(userId, 'claude', { name: 'Claude' });
      const memo = await call<Entry>(await connect(userId, 'claude'), 'add_memo', { body: 'ねじ' });
      expect(memo).toMatchObject({ by: 'A', via: 'Claude' });
    });
  });

  it('get_weather は期間の天気を日ごとに返し、期間が長すぎれば文で返す', async () => {
    const client = await connect(userId);
    const weather = await call<{ days: unknown[] }>(client, 'get_weather');
    expect(weather.days).toEqual([]);
    expect(await fail(client, 'get_weather', { from: '2030-01-01', to: '2030-03-01' })).toContain(
      '31',
    );
  });

  it('get_temperature_humidity は温湿度計ごとに日ごとの最低・最高を返し、レモンの木のそばの 1 台に印を付ける', async () => {
    await db.insert(climateMeters).values([
      { deviceId: 'METER_B', name: '温湿度計B', nearLemon: true },
      { deviceId: 'METER_A', name: '温湿度計A' },
    ]);
    const at = (hour: number) =>
      new Date(`${today()}T${String(hour).padStart(2, '0')}:00:00+09:00`);
    await db.insert(climateReadings).values([
      { deviceId: 'METER_B', readAt: at(6), temperature: 15.300000001, humidity: 30 },
      { deviceId: 'METER_B', readAt: at(14), temperature: 19.2, humidity: 42 },
    ]);
    const client = await connect(userId);
    const result = await call<{ meters: unknown[] }>(client, 'get_temperature_humidity', {
      readings: true,
    });
    expect(result.meters).toEqual([
      {
        name: '温湿度計B',
        nearLemonTree: true,
        daily: [{ date: today(), tempMin: 15.3, tempMax: 19.2, humidityMin: 30, humidityMax: 42 }],
        readings: [
          { at: `${today()}T06:00+09:00`, temp: 15.3, humidity: 30 },
          { at: `${today()}T14:00+09:00`, temp: 19.2, humidity: 42 },
        ],
      },
    ]);
    expect(
      await fail(client, 'get_temperature_humidity', {
        from: addDays(today(), -7),
        to: today(),
        readings: true,
      }),
    ).toContain('7 日');
  });
});
