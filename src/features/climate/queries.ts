import { queryOptions } from '@tanstack/react-query';
import type { ClimateMeter, ClimateReading, LemonClimate } from '../../../shared/climate.ts';
import { toDateString } from '../../../shared/date.ts';
import { api, write } from '../../lib/api.ts';
import type { HistorySource } from '../../lib/history.ts';
import { useOptimisticMutation } from '../../lib/mutation.ts';

const CLIMATE_QUERY_KEY = ['climate'] as const;

/**
 * レモンの木のそばの温湿度計の、直近 24 時間の最低と最高（レモン画面のタイル）。選んでいなければ null。
 * 値は毎時の Cron でしか変わらないので、画面に入ったときに取り直すだけにする（既定の `staleTime`）。
 */
export const lemonClimateQueryOptions = queryOptions({
  queryKey: [...CLIMATE_QUERY_KEY, 'lemon'],
  queryFn: ({ signal }): Promise<LemonClimate | null> =>
    api.climate.lemon.query(undefined, { signal }),
});

/** 温湿度計の一覧（名前の符号位置の順）。推移の画面のセンサーの切り替えと、レモンのタブに出す 1 台を選ぶ画面 */
export const climateMetersQueryOptions = queryOptions({
  queryKey: [...CLIMATE_QUERY_KEY, 'meters'],
  queryFn: ({ signal }): Promise<ClimateMeter[]> => api.climate.meters.query(undefined, { signal }),
});

/** 温湿度計 1 台の推移（`src/lib/history.ts`。推移の画面が `useScreenHistory` で購読し、グラフが古いほうを読み足す） */
export const climateReadingHistory: HistorySource<ClimateReading, { deviceId: string }> = {
  key: [...CLIMATE_QUERY_KEY, 'readings'],
  fetch: ({ deviceId }, before, signal) =>
    api.climate.readings.query({ deviceId, before }, { signal }),
  dayOf: (reading) => toDateString(new Date(reading.readAt)),
  sort: (readings) => readings.toSorted((a, b) => a.readAt.localeCompare(b.readAt)),
  oldestFirst: true,
};

/**
 * レモンのタブに出す温湿度計を選ぶ。一覧の印を先に付け替え、タイルの値は送った後の取り直しで揃える
 * （直近 24 時間の最低・最高は手元に無い値から決まる）
 */
export function useSetLemonMeter() {
  return useOptimisticMutation<{ deviceId: string }>({
    request: write.climate.setLemonMeter,
    keys: [CLIMATE_QUERY_KEY],
    apply: (client, { deviceId }) => {
      client.setQueryData(climateMetersQueryOptions.queryKey, (meters) =>
        meters?.map((meter) => ({ ...meter, nearLemon: meter.deviceId === deviceId })),
      );
    },
  });
}
