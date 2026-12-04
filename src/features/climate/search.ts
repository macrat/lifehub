import { z } from 'zod';
import type { ClimateMeter } from '../../../shared/climate.ts';

/**
 * 温湿度の推移の画面の検索パラメータ。出している温湿度計（AppBar のメニューで選んだ 1 台のデバイス ID）。
 * 省けば `meterToShow` の既定の 1 台。読めない値は省いたのと同じにする。
 */
export const climateSearchSchema = z.object({
  meter: z.string().min(1).optional().catch(undefined),
});

/**
 * 推移の画面に出す温湿度計: メニューで選んだ 1 台、無ければレモンのタブに出している 1 台、それも無ければ一覧の先頭
 * （一覧は名前の符号位置の順なので、どれが先頭に来るかは名前しだい）。温湿度計が 1 台も無ければ undefined
 */
export function meterToShow(
  meters: readonly ClimateMeter[],
  deviceId: string | undefined,
): ClimateMeter | undefined {
  return (
    meters.find((meter) => meter.deviceId === deviceId) ??
    meters.find((meter) => meter.nearLemon) ??
    meters[0]
  );
}
