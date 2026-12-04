import ArrowDropDownIcon from '@mui/icons-material/ArrowDropDown';
import Button from '@mui/material/Button';
import type { ClimateMeter } from '../../../../shared/climate.ts';
import { ActionMenu } from '../../../lib/ui/ActionMenu.tsx';

type Props = {
  meters: readonly ClimateMeter[];
  /** 出している温湿度計 */
  selected: ClimateMeter;
  /** 選んだ温湿度計のデバイス ID */
  onSelect: (deviceId: string) => void;
};

/**
 * 推移の画面の AppBar の、出している温湿度計の名前と ▼。押すとほかの温湿度計を選べるメニューが開く。
 * 名前は SwitchBot のアプリで付けた名前のまま。ここで選んでも、レモンのタブに出す温湿度計は変わらない。
 */
export function MeterMenu({ meters, selected, onSelect }: Props) {
  return (
    <ActionMenu
      button={(open) => (
        <Button
          color="inherit"
          endIcon={<ArrowDropDownIcon />}
          onClick={open}
          sx={{ minWidth: 0, typography: 'subtitle1', textTransform: 'none' }}
        >
          {selected.name}
        </Button>
      )}
      actions={meters.map((meter) => ({
        label: meter.name,
        selected: meter.deviceId === selected.deviceId,
        onClick: () => onSelect(meter.deviceId),
      }))}
    />
  );
}
