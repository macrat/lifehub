import { z } from 'zod';

/** レモンの木のそばの温湿度計の選択（`climate.setLemonMeter`）。null で選ばない */
export const lemonMeterSchema = z.object({ deviceId: z.string().min(1).nullable() });
