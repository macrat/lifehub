import { EmptyMessage } from '../../../lib/ui/QueryView.tsx';

/** 温湿度計がまだ 1 台も無いとき（推移の画面と、レモンのタブに出す 1 台を選ぶ画面） */
export function NoMetersMessage() {
  return (
    <EmptyMessage>
      温湿度計がまだありません（毎時の取り込みで SwitchBot の温湿度計を見つけます）
    </EmptyMessage>
  );
}
