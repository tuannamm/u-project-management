import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { useAuth } from './AuthProvider';

/**
 * Giữ nội dung cho đến khi đã đăng nhập. Chưa có phiên thì AuthProvider đã chuyển sang trang đăng nhập,
 * nên ở đây chỉ còn: chờ (loading), báo lỗi kết nối Keycloak, hoặc hiện nội dung.
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { status } = useAuth();
  const { t } = useTranslation('auth');

  if (status === 'loading') return <p role="status">{t('redirecting')}</p>;
  if (status === 'error') {
    return (
      <section className="card">
        <h1>{t('serverDownTitle')}</h1>
        <p>{t('serverDownBody')}</p>
        <button type="button" className="btn primary" onClick={() => window.location.reload()}>
          {t('retry')}
        </button>
      </section>
    );
  }
  return <>{children}</>;
}
