import { queryOptions } from '@tanstack/react-query';
import type { LemonClimate } from '../../../shared/climate.ts';
import { api } from '../../lib/api.ts';

/**
 * レモンの木のそばの温湿度計の、直近 24 時間の最低と最高（レモン画面のタイル）。選んでいなければ null。
 * 書き込みは無く、値は毎時の Cron でしか変わらないので、画面に入ったときに取り直すだけにする（既定の `staleTime`）。
 */
export const lemonClimateQueryOptions = queryOptions({
  queryKey: ['climate', 'lemon'],
  queryFn: ({ signal }): Promise<LemonClimate | null> =>
    api.climate.lemon.query(undefined, { signal }),
});
