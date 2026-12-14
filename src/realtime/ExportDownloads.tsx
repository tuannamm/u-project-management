import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../api/apiClient';
import { errorMessage } from '../api/errorMessage';
import { useToast } from '../components/kit/Overlays';
import { usePermissions } from '../permissions/PermissionsProvider';

const pending = new Map<string, number>();
export function rememberExport(id: string) { pending.set(id, Date.now()); }
export function exportNotification(payload: unknown) {
  window.dispatchEvent(new CustomEvent('pm-export-notification', { detail: payload }));
}

export function ExportDownloads() {
  const { api } = usePermissions();
  const toast = useToast();
  const { t } = useTranslation('shared');
  useEffect(() => {
    const processing = new Set<string>();
    const retries = new Map<string, number>();
    const retryTimers = new Set<number>();
    let live = true;
    const settle = async (id: string, status: string, fileName?: string, errorCode?: string) => {
      if (!pending.has(id) || processing.has(id) || !['ready', 'failed'].includes(status)) return;
      processing.add(id);
      let retrying = false;
      try {
        if (status === 'failed') {
          pending.delete(id);
          retries.delete(id);
          toast({ title: errorMessage(new ApiError({ status: 400, code: errorCode || 'EXPORT_FAILED' })), tone: 'err' });
        } else {
          const { url } = await api.get<{ url: string }>(`/exports/${encodeURIComponent(id)}/download`);
          if (!live || !pending.has(id)) return;
          const anchor = document.createElement('a');
          anchor.href = url; anchor.hidden = true; document.body.appendChild(anchor); anchor.click(); anchor.remove();
          pending.delete(id);
          retries.delete(id);
          toast({ title: t('exportDownloaded', { fileName: fileName || '' }), tone: 'ok' });
        }
      } catch (error) {
        if (!live) return;
        const attempts = retries.get(id) ?? 0;
        if (error instanceof ApiError && (error.status === 0 || error.status >= 500) && attempts < 3 && pending.has(id)) {
          retries.set(id, attempts + 1);
          retrying = true;
          const timer = window.setTimeout(() => {
            retryTimers.delete(timer);
            processing.delete(id);
            void settle(id, status, fileName, errorCode);
          }, 1000 * 2 ** attempts);
          retryTimers.add(timer);
        } else { pending.delete(id); retries.delete(id); toast({ title: errorMessage(error), tone: 'err' }); }
      }
      finally { if (!retrying) processing.delete(id); }
    };
    const onEvent = (event: Event) => {
      const payload = (event as CustomEvent).detail;
      const item = payload?.kind === 'created' ? payload.notification : payload;
      if (!item || !['export.completed', 'export.failed'].includes(item.template)) return;
      const id = item.params?.exportId || (item.link?.type === 'export' ? item.link.id : undefined);
      if (typeof id === 'string') void settle(id, item.template === 'export.completed' ? 'ready' : 'failed', item.params?.fileName, item.params?.errorCode);
    };
    window.addEventListener('pm-export-notification', onEvent);
    const timer = window.setInterval(() => {
      pending.forEach((started, id) => {
        if (Date.now() - started >= 600000) { pending.delete(id); return; }
        if (processing.has(id)) return;
        void api.get<{ status: string; fileName?: string; errorCode?: string }>(`/exports/${encodeURIComponent(id)}`)
          .then(item => settle(id, item.status, item.fileName, item.errorCode)).catch(() => undefined);
      });
    }, 3000);
    return () => { live = false; window.removeEventListener('pm-export-notification', onEvent); window.clearInterval(timer); retryTimers.forEach(window.clearTimeout); };
  }, [api, t, toast]);
  return null;
}
