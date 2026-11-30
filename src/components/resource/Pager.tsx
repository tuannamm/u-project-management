import { Button } from '../kit/Button';

/** Phân trang theo Paged<T>: trang bắt đầu từ 1. */
export function Pager({ page, limit, total, onPage }: { page: number; limit: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / limit));
  return (
    <nav className="row" aria-label="Phân trang">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        Trước
      </Button>
      <span className="hint">
        Trang {page} / {pages} · {total} mục
      </span>
      <Button variant="secondary" size="sm" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        Sau
      </Button>
    </nav>
  );
}
