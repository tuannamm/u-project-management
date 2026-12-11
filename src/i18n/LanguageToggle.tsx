import { useTranslation } from 'react-i18next';
import { Button } from '../components/kit/Button';

export function LanguageToggle() {
  const { i18n, t } = useTranslation();
  return (
    <Button variant="ghost" aria-label={t('language')} title={t('language')}
      onClick={() => void i18n.changeLanguage(i18n.language === 'vi' ? 'en' : 'vi')}>
      {i18n.language === 'vi' ? 'VI' : 'EN'}
    </Button>
  );
}
