import { createFileRoute } from '@tanstack/react-router';
import { LemonMeterPicker } from '../../features/climate/components/LemonMeterPicker.tsx';
import { climateMetersQueryOptions, useSetLemonMeter } from '../../features/climate/queries.ts';
import { useScreenQueries } from '../../lib/screen-data.ts';
import { EmptyMessage, ListItemSkeleton, QueryView } from '../../lib/ui/QueryView.tsx';
import { SubPageBar } from '../../lib/ui/SubPageBar.tsx';

export const Route = createFileRoute('/_authenticated/lemon_/climate_/sensor')({
  component: LemonSensorPage,
});

/**
 * レモンのタブに表示するセンサー（温湿度の推移の右上の設定から開く）。温湿度計の一覧から 1 台をラジオボタンで選ぶ。
 * 選んだ 1 台の直近 24 時間の気温・湿度が、レモンの画面のタイルに出る。推移の画面で開いたときに出す 1 台にもなる。
 */
function LemonSensorPage() {
  const [metersQuery] = useScreenQueries([climateMetersQueryOptions]);
  const setLemonMeter = useSetLemonMeter();
  return (
    <>
      <SubPageBar title="レモンのタブに表示するセンサー" fallback="/lemon/climate" />
      <QueryView query={metersQuery} skeleton={<ListItemSkeleton />}>
        {(meters) =>
          meters.length === 0 ? (
            <EmptyMessage>
              温湿度計がまだありません（毎時の取り込みで SwitchBot の温湿度計を見つけます）
            </EmptyMessage>
          ) : (
            <LemonMeterPicker
              meters={meters}
              onSelect={(meter) => setLemonMeter.mutate({ deviceId: meter.deviceId })}
            />
          )
        }
      </QueryView>
    </>
  );
}
