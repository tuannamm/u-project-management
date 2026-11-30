import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { cx } from '../cx';

/** Liên kết trong SPA nhưng trông như Button của kit (kit Button dùng <a href> sẽ tải lại cả trang). */
export function LinkButton({ to, children, variant = 'primary', size }: { to: string; children: ReactNode; variant?: 'primary' | 'secondary' | 'ghost'; size?: 'sm' }) {
  return (
    <Link to={to} className={cx('dtx-btn', `dtx-btn--${variant}`, size && `dtx-btn--${size}`)}>
      {children}
    </Link>
  );
}
