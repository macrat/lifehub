import { lemonMeterSchema } from '../../../shared/validation/climate.ts';
import { procedure, router } from '../../lib/trpc.ts';
import * as service from './service.ts';

export const climateRouter = router({
  /** 温湿度計の一覧と最新の値（レモンの木のそばの 1 台を選ぶ画面） */
  meters: procedure.query(() => service.listMeters()),
  /** レモンの木のそばの温湿度計を選ぶ */
  setLemonMeter: procedure.input(lemonMeterSchema).mutation(async ({ input }) => {
    await service.setLemonMeter(input.deviceId);
  }),
  /** レモンの木のそばの温湿度計の、直近 24 時間の最低と最高（レモン画面のタイル）。選んでいなければ null */
  lemon: procedure.query(() => service.getLemonClimate()),
});
