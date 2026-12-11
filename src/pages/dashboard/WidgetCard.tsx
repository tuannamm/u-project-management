import type { ReactNode, RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { Alert } from '../../components/kit/Alert';
import { Badge } from '../../components/kit/Badge';
import { Button } from '../../components/kit/Button';
import { Card, CardBody, CardHeader } from '../../components/kit/Card';
import { SkeletonText } from '../../components/kit/Skeleton';
import { isoTime, relativeTime, shortTime } from '../../components/kit/time';
import { cx } from '../../components/cx';

export interface WidgetCardProps {
  title: ReactNode;
  asOf?: string | null;
  loading: boolean;
  refetching?: boolean;
  hasData: boolean;
  error: string | null;
  onRetry: () => void;
  action?: ReactNode;
  skeleton?: ReactNode;
  className?: string;
  containerRef?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}

export function WidgetCard({
  title,
  asOf,
  loading,
  refetching = false,
  hasData,
  error,
  onRetry,
  action,
  skeleton,
  className,
  containerRef,
  children,
}: WidgetCardProps) {
  const { t } = useTranslation('dashboard');
  const headerAction = (refetching || asOf || action) && (
    <>
      {refetching && (
        <Badge size="sm" tone="brand" live>
          {t('refreshing')}
        </Badge>
      )}
      {asOf && (
        <time className="pm-widget__asof" dateTime={isoTime(asOf)} title={shortTime(asOf)}>
          {relativeTime(asOf)}
        </time>
      )}
      {action}
    </>
  );

  return (
    <div ref={containerRef} className={cx('pm-widget', className)}>
      <Card className="pm-widget__card" aria-busy={loading || refetching || undefined}>
        <CardHeader title={title} action={headerAction} />
        <CardBody className="pm-widget__body">
          {error && (
            <div className="pm-widget__error">
              <Alert
                tone="err"
                title={t('dataError')}
                action={
                  <Button variant="secondary" size="sm" onClick={onRetry}>
                    {t('retry')}
                  </Button>
                }
              >
                {error}
              </Alert>
            </div>
          )}
          {loading && !hasData && (
            <div className="pm-widget__skeleton">
              {skeleton ?? <SkeletonText lines={4} label={t('loadingData')} />}
            </div>
          )}
          {hasData && children}
        </CardBody>
      </Card>
    </div>
  );
}
