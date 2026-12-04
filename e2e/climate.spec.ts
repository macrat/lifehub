import type { ClimateMeter, ClimateReading, LemonClimate } from '../shared/climate.ts';
import { rewriteJson } from './network.ts';
import { expect, test } from './test.ts';

/**
 * 温湿度計と値は Cron が SwitchBot から読んだ物を見るだけで、E2E の DB には入らない（取り込みはサーバーのテスト
 * `server/features/climate/__tests__/service.test.ts` で確かめる）。温湿度計の一覧（`climate.meters`）・レモンのタイル
 * （`climate.lemon`）・推移（`climate.readings`）の応答に差し込んで確かめる。
 */
const meter = (deviceId: string, name: string, nearLemon: boolean): ClimateMeter => ({
  deviceId,
  name,
  nearLemon,
  latest: null,
});
const METERS = [meter('METER_A', '温湿度計A', false), meter('METER_B', '温湿度計B', true)];
const LEMON: LemonClimate = {
  name: '温湿度計B',
  range: { minTemperature: 12.1, maxTemperature: 16.8, minHumidity: 34, maxHumidity: 45 },
};
const reading = (hoursAgo: number, temperature: number): ClimateReading => ({
  readAt: new Date(Date.now() - hoursAgo * 60 * 60 * 1000).toISOString(),
  temperature,
  humidity: 40,
});

test('レモンの気温・湿度のタイルは最低〜最高を出し、押すと推移が開いて温湿度計を切り替えられる', async ({
  page,
}) => {
  const asked: string[] = [];
  await rewriteJson(page, 'climate.meters', () => METERS);
  await rewriteJson(page, 'climate.lemon', () => LEMON);
  await rewriteJson(page, 'climate.readings', (input) => {
    const { deviceId } = input as { deviceId: string };
    asked.push(deviceId);
    return {
      items: [reading(2, deviceId === 'METER_A' ? 5 : 15), reading(1, 16)],
      nextCursor: null,
    };
  });
  await page.goto('/lemon');
  await expect(page.getByRole('button', { name: /気温.*12\.1〜16\.8℃/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /湿度.*34〜45%/ })).toBeVisible();

  // 開いたときはレモンのタブに出している温湿度計
  await page.getByRole('button', { name: /気温/ }).click();
  await expect(page).toHaveURL('/lemon/climate');
  await expect(page.getByRole('button', { name: '温湿度計B' })).toBeVisible();
  // グラフは ECharts が読み上げ用の説明を付ける
  await expect(page.locator('[aria-label*="気温"]')).toBeVisible();
  expect(asked).toContain('METER_B');

  // AppBar の名前からほかの温湿度計に切り替える（レモンのタブに出す温湿度計は変わらない）
  await page.getByRole('button', { name: '温湿度計B' }).click();
  await page.getByRole('menuitem', { name: '温湿度計A' }).click();
  await expect(page).toHaveURL('/lemon/climate?meter=METER_A');
  await expect(page.getByRole('button', { name: '温湿度計A' })).toBeVisible();
  await expect.poll(() => asked).toContain('METER_A');

  // 右端の設定で、レモンのタブに出している温湿度計が選ばれている
  await page.getByRole('button', { name: 'レモンのタブに表示するセンサー' }).click();
  await expect(page).toHaveURL('/lemon/climate/sensor');
  await expect(page.getByRole('radio', { name: '温湿度計B' })).toBeChecked();
  await expect(page.getByRole('radio', { name: '温湿度計A' })).not.toBeChecked();

  // 戻ると推移、もう一度戻るとレモンの画面（温湿度計の切り替えは履歴に積まない）
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(page).toHaveURL('/lemon/climate?meter=METER_A');
  await page.getByRole('button', { name: '戻る' }).click();
  await expect(page).toHaveURL('/lemon');
});
