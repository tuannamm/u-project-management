import { useId, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { EmptyState } from './EmptyState';
import { useBoxWidth } from './XYChart';
import { niceScale } from './xy-scale';
import { intlLocale } from '../../i18n/format';

/** Area sparkline scaled to its own min/max. */
export function Sparkline({ data, label }: { data: number[]; label?: string }) {
  if (data.length === 0) return null;
  const min = Math.min(...data);
  const max = Math.max(...data);
  const span = max - min || 1;
  const pts =
    data.length === 1
      ? '0,14 100,14'
      : data.map((v, i) => `${(i * 100) / (data.length - 1)},${(26 - ((v - min) / span) * 24).toFixed(1)}`).join(' ');
  return (
    <svg
      className="dtx-spark"
      viewBox="0 0 100 28"
      preserveAspectRatio="none"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <polyline points={`0,28 ${pts} 100,28`} fill="var(--dtx-tone-brand-bg)" stroke="none" />
      <polyline
        points={pts}
        fill="none"
        stroke="var(--dtx-primary)"
        strokeWidth="1.6"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

/** Linear bar against a target marker. min/max set the visible scale. */
export function TargetBar({
  value,
  target,
  min = 0,
  max = 100,
  label,
}: {
  value: number;
  target: number;
  min?: number;
  max?: number;
  label: string;
}) {
  const span = max - min || 1;
  const pct = (v: number) => `${Math.max(0, Math.min(100, ((v - min) / span) * 100))}%`;
  return (
    <div className="dtx-target" role="img" aria-label={label}>
      <i style={{ width: pct(value) }} />
      <u style={{ left: pct(target) }} />
    </div>
  );
}

export type Segment = { value: number; color: string; label: string };

/** Proportional split (Tremor category bar). Tiny non-zero segments keep a visible minimum width. */
export function CategoryBar({ segments, legend }: { segments: Segment[]; legend?: boolean }) {
  const label = segments.map((s) => `${s.value} ${s.label}`).join(', ');
  const activeSegments = segments.filter((s) => s.value > 0);

  return (
    <div>
      {activeSegments.length === 0 ? (
        <div className="dtx-catbar dtx-catbar--empty" role="img" aria-label={label} />
      ) : (
        <div className="dtx-catbar" role="img" aria-label={label}>
          {activeSegments.map((s) => (
            <i key={s.label} style={{ flex: s.value, minWidth: 6, background: s.color }} />
          ))}
        </div>
      )}
      {legend && (
        <div className="dtx-legend" style={{ marginTop: 8 }}>
          {segments.map((s) => (
            <span key={s.label} style={{ '--k': s.color } as CSSProperties}>
              {s.label}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Thin progress meter (queues, uploads). value: 0–100. */
export function Meter({ value, label }: { value: number; label: string }) {
  const clamped = Math.max(0, Math.min(100, value));
  return (
    <div className="dtx-meter" role="meter" aria-valuenow={value} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <i style={{ width: `${clamped}%` }} />
    </div>
  );
}

export type Series = { name: string; color: string; data: number[] };

const CHAR = 6.6;

/** Stacked column chart; one scale drives bars, gridlines and labels, with accessible title/desc and sr-only table. */
export function StackedBarChart({
  labels,
  series,
  max,
  step,
  height = 220,
  label,
  description,
  format,
}: {
  labels: string[];
  series: Series[];
  max?: number;
  step?: number;
  height?: number;
  label: string;
  description?: string;
  format?: Intl.NumberFormatOptions;
}) {
  const id = useId();
  const { t } = useTranslation('shared');
  const titleId = `${id}-title`;
  const descId = `${id}-desc`;
  const [box, width] = useBoxWidth();

  if (!labels.length || !series.length) {
    return <EmptyState size="sm" title={t('noData')} />;
  }

  const locale = intlLocale();
  const full = new Intl.NumberFormat(locale, format);
  const short = new Intl.NumberFormat(locale, { notation: 'compact', ...format });
  const totals = labels.map((_, i) => series.reduce((sum, s) => sum + (s.data[i] ?? 0), 0));
  const highest = Math.max(0, ...totals);
  const scale = niceScale(0, highest, { min: 0, max });
  const top = max ?? (scale.max > 0 ? scale.max : 1);
  const ticks =
    step && step > 0
      ? Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => +(i * step).toPrecision(12))
      : scale.ticks;
  const tickText = ticks.map((v) => short.format(v));

  const W = width || 640;
  const H = height;
  const L = Math.max(44, Math.max(...tickText.map((t) => t.length)) * CHAR + 14);
  const R = 8;
  const T = 10;
  const bw = (W - L - R) / labels.length;
  // Cột hẹp: "T2 07/12" xuống hai dòng; vẫn không vừa thì bỏ bớt nhãn.
  const fits = (lines: string[]) => Math.max(...lines.map((t) => t.length)) * CHAR + 4 <= bw;
  const wrap = !fits(labels);
  const lines = labels.map((lab) => (wrap ? lab.split(' ') : [lab]));
  const every = Math.max(1, Math.ceil((Math.max(...lines.flat().map((t) => t.length)) * CHAR + 4) / bw));
  const B = 12 + 14 * Math.max(...lines.map((l) => l.length));
  const y = (v: number) => T + (H - T - B) * (1 - v / top);

  return (
    <div ref={box}>
      <svg
        className="dtx-chart"
        viewBox={`0 0 ${W} ${H}`}
        height={H}
        role="img"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
      >
        <title id={titleId}>{label}</title>
        {description && <desc id={descId}>{description}</desc>}
        {ticks.map((v, idx) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--dtx-border)" />
            <text x={L - 8} y={y(v) + 4} textAnchor="end">
              {tickText[idx]}
            </text>
          </g>
        ))}
        {labels.map((lab, i) => {
          const x = L + i * bw + bw * 0.2;
          const w = bw * 0.6;
          let acc = 0;
          return (
            <g key={lab}>
              {series.map((s) => {
                const val = s.data[i] ?? 0;
                const y0 = y(acc);
                const y1 = y(acc + val);
                acc += val;
                const barH = Math.max(0, y0 - y1 - (val > 0 ? 1 : 0));
                return (
                  <rect
                    key={s.name}
                    x={x}
                    y={y1}
                    width={w}
                    height={barH}
                    rx="2"
                    fill={s.color}
                    style={{ animationDelay: `${i * 40}ms` }}
                  >
                    <title>{`${lab}: ${full.format(val)} ${s.name}`}</title>
                  </rect>
                );
              })}
              {i % every === 0 && (
                <text textAnchor="middle">
                  {lines[i].map((line, row) => (
                    <tspan key={row} x={x + w / 2} y={H - B + 18 + row * 14}>
                      {line}
                    </tspan>
                  ))}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="dtx-legend">
        {series.map((s) => (
          <span key={s.name} style={{ '--k': s.color } as CSSProperties}>
            {s.name}
          </span>
        ))}
      </div>
      <div className="dtx-sr">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <td />
              {series.map((s) => (
                <th key={s.name} scope="col">
                  {s.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {labels.map((lab, i) => (
              <tr key={lab}>
                <th scope="row">{lab}</th>
                {series.map((s) => (
                  <td key={s.name}>{full.format(s.data[i] ?? 0)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
