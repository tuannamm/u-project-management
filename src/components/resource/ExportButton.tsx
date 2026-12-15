import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../api/errorMessage';
import { usePermissions } from '../../permissions/PermissionsProvider';
import { rememberExport } from '../../realtime/ExportDownloads';
import { Button } from '../kit/Button';
import { IconDownload } from '../kit/icons';
import { Menu } from '../kit/Menu';
import { ToastProvider, useToast } from '../kit/Overlays';

type Props = { type: string; params?: object; filters?: object; permission?: string };
export function ExportButton(props: Props) {
  return <ToastProvider><ExportControl {...props} /></ToastProvider>;
}

function ExportControl({ type, params, filters, permission }: Props) {
  const { t, i18n } = useTranslation('shared');
  const { api, can } = usePermissions();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (permission && !can(permission)) return null;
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
  return <Menu trigger={<Button type="button" variant="secondary" icon aria-label={t('export')} title={t('export')} disabled={busy}><IconDownload /></Button>} items={['csv', 'xlsx'].map(format => ({ label: format.toUpperCase(), onSelect: () => void create(format as 'csv' | 'xlsx') }))} />;
}
