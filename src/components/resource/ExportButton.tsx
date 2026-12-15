import { useState, type MouseEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../api/errorMessage';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { rememberExport } from '../../realtime/ExportDownloads';
import { Button } from '../kit/Button';
import { IconDownload } from '../kit/icons';
import { Menu } from '../kit/Menu';
import { ToastProvider, useToast } from '../kit/Overlays';
import './export-button.css';

const MENU_MIN_SPACE = 136;

type Props = {
  type: string;
  params?: object;
  filters?: object;
  permission?: string;
  align?: 'start' | 'end';
  size?: 'sm' | 'md';
};
export function ExportButton(props: Props) {
  return <ToastProvider><ExportControl {...props} /></ToastProvider>;
}

function ExportControl({ type, params, filters, permission, align = 'end', size = 'md' }: Props) {
  const { t, i18n } = useTranslation('shared');
  const { api, can } = usePermissions();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [resolvedAlign, setResolvedAlign] = useState<'start' | 'end'>(align);
  if (permission && !can(permission)) return null;
  const pickAlign = (event: MouseEvent<HTMLElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const vw = document.documentElement.clientWidth || window.innerWidth;
    if (!rect.width || !vw) {
      setResolvedAlign(align);
      return;
    }
    const leftRoom = rect.right;
    const rightRoom = vw - rect.left;
    if (align === 'end' && leftRoom < MENU_MIN_SPACE && rightRoom > leftRoom) setResolvedAlign('start');
    else if (align === 'start' && rightRoom < MENU_MIN_SPACE && leftRoom > rightRoom) setResolvedAlign('end');
    else setResolvedAlign(align);
  };
  const create = async (format: 'csv' | 'xlsx') => {
    setBusy(true);
    try {
      const result = await api.post<{ exportId: string }>('/exports', { type, params: params || {}, filters: filters || {}, format, locale: i18n.language === 'en' ? 'en' : 'vi' });
      rememberExport(result.exportId);
      toast({ title: t('exportQueued'), tone: 'ok' });
    } catch (error) {
      toast({ title: errorMessage(error), tone: 'err' });
    } finally { setBusy(false); }
  };
  return (
    <Menu
      align={resolvedAlign}
      className="pm-export-menu"
      trigger={
        <Button
          type="button"
          variant="secondary"
          size={size}
          icon
          className="pm-export-btn"
          aria-label={t('export')}
          title={t('export')}
          disabled={busy}
          onClick={pickAlign}
        >
          <IconDownload />
        </Button>
      }
      items={['csv', 'xlsx'].map(format => ({ label: format.toUpperCase(), onSelect: () => void create(format as 'csv' | 'xlsx') }))}
    />
  );
}
