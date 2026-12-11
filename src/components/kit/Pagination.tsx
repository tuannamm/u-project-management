import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { cx } from '../cx';
import { IconChevronLeft, IconChevronRight } from './icons';
import { pageForResize, pageItems } from './pages';
import { Select } from './Select';
import { intlLocale } from '../../i18n/format';

export type PaginationProps = {
  page: number;
  total: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange?: (pageSize: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
  'aria-label'?: string;
  className?: string;
};

export function Pagination({
  page,
  total,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [10, 20, 50, 100],
  itemLabel,
  'aria-label': label,
  className,
}: PaginationProps) {
  const { t } = useTranslation('shared');
  const fmt = new Intl.NumberFormat(intlLocale());
  const item = itemLabel ?? t('row');
  const count = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), count);
  const from = total ? (current - 1) * pageSize + 1 : 0;
  const to = Math.min(current * pageSize, total);
  const go = (p: number) => {
    if (p !== current && p >= 1 && p <= count) onPageChange(p);
  };
  const arrow = (d: -1 | 1, name: string, icon: ReactNode) => {
    const off = d < 0 ? current <= 1 : current >= count;
    return (
      <button
        type="button"
        className="dtx-pager__btn"
        aria-label={name}
        aria-disabled={off || undefined}
        onClick={() => go(current + d)}
      >
        {icon}
      </button>
    );
  };
  const sizes = [...new Set([...pageSizeOptions, pageSize])].sort((a, b) => a - b);

  return (
    <nav aria-label={label ?? t('pagination')} className={cx('dtx-pager', className)}>
      <div className="dtx-pager__info">
        <span className="dtx-num" aria-live="polite">
          {total ? t('range', { from: fmt.format(from), to: fmt.format(to), total: fmt.format(total), item }) : `0 ${item}`}
        </span>
        {onPageSizeChange && (
          <span className="dtx-pager__size">
            <span aria-hidden="true">{t('perPage')}</span>
            <Select
              size="sm"
              aria-label={t('itemsPerPage', { item })}
              items={sizes.map((n) => ({ value: String(n), label: String(n) }))}
              value={String(pageSize)}
              onValueChange={(v) => {
                const n = Number(v);
                if (!n || n === pageSize) return;
                onPageSizeChange(n);
                const p = pageForResize(current, pageSize, n);
                if (p !== current) onPageChange(p);
              }}
            />
          </span>
        )}
      </div>
      <div className="dtx-pager__nav">
        {arrow(-1, t('previousPage'), <IconChevronLeft aria-hidden="true" />)}
        <ul className="dtx-pager__pages">
          {pageItems(current, count).map((p, i) =>
            p === null ? (
              <li key={`gap${i}`} className="dtx-pager__gap" aria-hidden="true">
                …
              </li>
            ) : (
              <li key={p}>
                <button
                  type="button"
                  className="dtx-pager__btn dtx-num"
                  aria-label={t('page', { number: p })}
                  aria-current={p === current ? 'page' : undefined}
                  onClick={() => go(p)}
                >
                  {fmt.format(p)}
                </button>
              </li>
            ),
          )}
        </ul>
        <span className="dtx-pager__compact dtx-num">
          {t('pageOf', { current: fmt.format(current), total: fmt.format(count) })}
        </span>
        {arrow(1, t('nextPage'), <IconChevronRight aria-hidden="true" />)}
      </div>
    </nav>
  );
}

export type CursorPaginationProps = {
  hasPrev: boolean;
  hasNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  summary?: ReactNode;
  pageLabel?: string;
  loading?: boolean;
  'aria-label'?: string;
  className?: string;
};

/** Keyset/cursor pagination matching `.dtx-pager` tokens for gateway cursor lists. */
export function CursorPagination({
  hasPrev,
  hasNext,
  onPrev,
  onNext,
  summary,
  pageLabel,
  loading = false,
  'aria-label': label,
  className,
}: CursorPaginationProps) {
  const { t } = useTranslation('shared');
  return (
    <nav aria-label={label ?? t('pagination')} className={cx('dtx-pager', className)}>
      <div className="dtx-pager__info">
        {summary && (
          <span className="dtx-num" aria-live="polite">
            {summary}
          </span>
        )}
      </div>
      <div className="dtx-pager__nav">
        <button
          type="button"
          className="dtx-pager__btn dtx-pager__btn--label"
          disabled={!hasPrev || loading}
          aria-label={t('previousPage')}
          onClick={onPrev}
        >
          <IconChevronLeft aria-hidden="true" />
          <span>{t('previous')}</span>
        </button>
        {pageLabel && <span className="dtx-pager__page-label dtx-num">{pageLabel}</span>}
        <button
          type="button"
          className="dtx-pager__btn dtx-pager__btn--label"
          disabled={!hasNext || loading}
          aria-label={t('nextPage')}
          onClick={onNext}
        >
          <span>{t('next')}</span>
          <IconChevronRight aria-hidden="true" />
        </button>
      </div>
    </nav>
  );
}
