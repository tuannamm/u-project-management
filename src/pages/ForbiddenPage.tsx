import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

export function ForbiddenPage() {
  const { t } = useTranslation('auth');
  return (
    <section className="card">
      <h1>{t('forbiddenTitle')}</h1>
      <p>{t('forbiddenBody')}</p>
      <Link className="btn" to="/dashboard">
        {t('toDashboard')}
      </Link>
    </section>
  );
}

export function NotFoundPage() {
  const { t } = useTranslation('auth');
  return (
    <section className="card">
      <h1>{t('notFound')}</h1>
      <Link className="btn" to="/">
        {t('toHome')}
      </Link>
    </section>
  );
}
