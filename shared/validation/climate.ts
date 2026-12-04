import { z } from 'zod';
import { cursorShape } from './common.ts';

/** レモンの木のそばの温湿度計の選択（`climate.setLemonMeter`）。null で選ばない */
export const lemonMeterSchema = z.object({ deviceId: z.string().min(1).nullable() });

/** 温湿度計 1 台の推移の 1 ページ（`climate.readings`。`cursorShape`） */
export const climateReadingsQuerySchema = z.object({
  deviceId: z.string().min(1),
  ...cursorShape,
});
