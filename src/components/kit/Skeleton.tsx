import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../cx';

const mq =
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;

/** True when the OS asks for reduced motion. */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => {
      if (!mq) return () => undefined;
      mq.addEventListener?.('change', cb);
      return () => mq.removeEventListener?.('change', cb);
    },
    () => !!mq?.matches,
    () => false,
  );
}

/** Placeholder block with shimmer. Match the final content's size so nothing shifts (CLS). */
export function Skeleton({
  width = '100%',
  height = 10,
  radius,
  className,
}: {
  width?: number | string;
  height?: number | string;
  radius?: number;
  className?: string;
}) {
  return <span className={cx('dtx-skeleton', className)} style={{ width, height, borderRadius: radius }} aria-hidden="true" />;
}

export function SkeletonText({ lines = 3, label }: { lines?: number; label?: string }) {
  const { t } = useTranslation('shared');
  const widths = ['40%', '100%', '70%', '85%', '60%'];
  return (
    <div className="dtx-skeleton-stack" role="status" aria-label={label ?? t('loadingShort')}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} width={widths[i % widths.length]} height={i === 0 ? 14 : 10} />
      ))}
    </div>
  );
}
