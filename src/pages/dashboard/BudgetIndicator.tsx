import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { BudgetLevel } from '../../api/dashboardApi';
import { Badge } from '../../components/kit/Badge';
import {
  IconAlertTriangle,
  IconCheckCircle,
  IconCircleAlert,
  IconInfo,
} from '../../components/kit/icons';
import { BUDGET_LEVEL_LABEL, BUDGET_LEVEL_TONE, formatPercent } from './format';

const LEVEL_ICON: Record<BudgetLevel, ReactNode> = {
  none: <IconInfo aria-hidden="true" />,
  ok: <IconCheckCircle aria-hidden="true" />,
  warn: <IconAlertTriangle aria-hidden="true" />,
  over: <IconCircleAlert aria-hidden="true" />,
};

export function BudgetLevelBadge({
  level,
  ratio,
}: {
  level: BudgetLevel;
  ratio?: number | null;
}) {
  useTranslation('dashboard');
  return (
    <span className="pm-budget-status">
      <Badge size="sm" tone={BUDGET_LEVEL_TONE[level]} icon={LEVEL_ICON[level]} data-budget-level={level}>
        {BUDGET_LEVEL_LABEL[level]}
      </Badge>
      {ratio !== null && ratio !== undefined && (
        <span className="dtx-num pm-budget-ratio">{formatPercent(ratio)}</span>
      )}
    </span>
  );
}

export function BudgetMeter({
  level,
  ratio,
  label,
}: {
  level: BudgetLevel;
  ratio: number | null;
  label: string;
}) {
  const { t } = useTranslation('dashboard');
  if (ratio === null || level === 'none') {
    return null;
  }
  const pct = Math.max(0, Math.round(ratio * 100));
  const fillWidth = `${Math.min(100, pct)}%`;

  return (
    <div
      className="pm-budget-meter"
      data-budget-level={level}
      role="meter"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuetext={`${pct}% — ${BUDGET_LEVEL_LABEL[level]}`}
      aria-label={label}
    >
      <div className="pm-budget-meter__fill" style={{ width: fillWidth }} />
      <span className="pm-budget-meter__warn-mark" aria-hidden="true" title={t('threshold')} />
    </div>
  );
}
