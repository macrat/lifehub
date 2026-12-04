import {
  climateReadingsQuerySchema,
  lemonMeterSchema,
} from '../../../shared/validation/climate.ts';
import { procedure, router } from '../../lib/trpc.ts';
import * as service from './service.ts';

export const climateRouter = router({
  /** 温湿度計の一覧と最新の値（推移の画面のセンサーの切り替えと、レモンのタブに出す 1 台を選ぶ画面） */
  meters: procedure.query(() => service.listMeters()),
  /** レモンの木のそばの温湿度計を選ぶ */
  setLemonMeter: procedure.input(lemonMeterSchema).mutation(async ({ input }) => {
    await service.setLemonMeter(input.deviceId);
  }),
  /** 温湿度計 1 台の推移の 1 ページ（`CLIMATE_PAGE_DAYS` 日。before を省けば最新） */
  readings: procedure
    .input(climateReadingsQuerySchema)
    .query(({ input }) => service.getReadingPage(input.deviceId, input.before)),
  /** レモンの木のそばの温湿度計の、直近 24 時間の最低と最高（レモン画面のタイル）。選んでいなければ null */
  lemon: procedure.query(() => service.getLemonClimate()),
});
