import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../api/errorMessage';
import { ApiError } from '../../api/apiClient';
import { exportApi } from '../../api/exportApi';
import { Alert, Button, Card, CursorPagination, DataTable } from '../../components/kit';
import { useLoad } from '../../hooks/useLoad';
import { usePermissions } from '../../permissions/PermissionsProvider';

export function ExportsPage() {
  const { t, i18n } = useTranslation('shared');
  const { api } = usePermissions();
  const service = useMemo(() => exportApi(api), [api]);
  const [cursors, setCursors] = useState<string[]>([]);
  const [failure, setFailure] = useState('');
  const cursor = cursors[cursors.length - 1];
  const load = useCallback(() => service.list({ limit: 20, cursor }), [service, cursor]);
  const { data, error, loading, reload } = useLoad(load);
  useEffect(() => {
    if (!data?.items.some(item => item.status === 'queued' || item.status === 'running')) return undefined;
    const timer = window.setInterval(reload, 5000);
    return () => window.clearInterval(timer);
  }, [data, reload]);
  const download = async (id: string) => {
    try {
      setFailure('');
      const { url } = await service.download(id);
      window.location.assign(url);
    } catch (err) { setFailure(errorMessage(err)); }
  };
  const time = (value: string) => new Date(value).toLocaleString(i18n.language === 'en' ? 'en-US' : 'vi-VN');
  return <div className="pm-page"><div className="pm-page-head"><h1>{t('exportsTitle')}</h1></div><Card>
    {(error || failure) && <Alert tone="err">{error || failure}</Alert>}
    <DataTable caption={t('exportsTitle')} loading={loading && !data} rows={data?.items || []} rowKey={item => item.exportId} empty={t('exportsEmpty')} columns={[
      { key: 'type', header: t('exportType'), render: item => `${item.type} (${item.format.toUpperCase()})` },
      { key: 'status', header: t('exportStatus'), render: item => <>{t(`exportStatus_${item.status}`)}{item.errorCode && <div>{errorMessage(new ApiError({ status: 400, code: item.errorCode }))}</div>}</> },
      { key: 'rows', header: t('exportRows'), render: item => item.rowCount ?? '—' },
      { key: 'size', header: t('exportSize'), render: item => item.sizeBytes == null ? '—' : `${item.sizeBytes.toLocaleString()} B` },
      { key: 'created', header: t('exportCreated'), render: item => time(item.createdAt) },
      { key: 'expires', header: t('exportExpires'), render: item => time(item.expiresAt) },
      { key: 'download', header: '', render: item => item.status === 'ready' ? <Button size="sm" onClick={() => void download(item.exportId)}>{t('exportDownload')}</Button> : null },
    ]} />
    {data && <CursorPagination hasPrev={cursors.length > 0} hasNext={!!data.pageInfo.hasNext && !!data.pageInfo.nextCursor} loading={loading} onPrev={() => setCursors(s => s.slice(0, -1))} onNext={() => { const next = data.pageInfo.nextCursor; if (next) setCursors(s => [...s, next]); }} />}
  </Card></div>;
}
