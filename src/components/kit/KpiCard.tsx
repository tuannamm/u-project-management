import type { ReactNode } from 'react';
import { cx } from '../cx';
import type { Tone } from './Badge';

export type KpiCardProps = {
  label: string;
  badge?: ReactNode;
  value: ReactNode;
  unit?: ReactNode;
  viz?: ReactNode;
  caption?: ReactNode;
  captionIcon?: ReactNode;
  tone?: Tone;
};

export function KpiCard({ label, badge, value, unit, viz, caption, captionIcon, tone = 'brand' }: KpiCardProps) {
  return (
    <div className="dtx-card dtx-kpi">
      <div className="dtx-kpi__top">
        <span className="dtx-kpi__label">{label}</span>
        {badge}
      </div>
      <span className="dtx-kpi__value">
        {value}
        {unit && <small>{unit}</small>}
      </span>
      <div className="dtx-kpi__viz">{viz}</div>
      <div className={cx('dtx-kpi__cap', `dtx-tone-${tone}`)}>
        {captionIcon}
        <span>{caption}</span>
      </div>
    </div>
  );
}
