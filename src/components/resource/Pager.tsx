import { useTranslation } from 'react-i18next';
import { Button } from '../kit/Button';

/** Phân trang theo Paged<T>: trang bắt đầu từ 1. */
export function Pager({ page, limit, total, onPage }: { page: number; limit: number; total: number; onPage: (page: number) => void }) {
  const { t } = useTranslation('auth');
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <nav className="row" aria-label={t('pagerLabel')}>
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        {t('prev')}
      </Button>
      <span className="hint">
        {t('pagerInfo', { page, pages, total })}
      </span>
      <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        {t('next')}
      </Button>
    </nav>
  );
}
