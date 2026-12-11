import { useTranslation } from 'react-i18next';
import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { takeReturnTo } from '../auth/returnTo';

/** Keycloak chuyển người dùng về đây kèm mã; keycloak-js đã đổi mã lấy token trong AuthProvider. */
export function CallbackPage() {
  const { status } = useAuth();
  const { t } = useTranslation('auth');
  const navigate = useNavigate();

  useEffect(() => {
    if (status === 'authenticated') navigate(takeReturnTo(), { replace: true });
  }, [status, navigate]);

  if (status === 'error') return <p role="alert">{t('callbackError')}</p>;
  return <p role="status">{t('callbackLoading')}</p>;
}
