import { useCallback, useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { resourceApi, type AttachmentLimits, type TaskAttachment } from '../../../api/resourceApi';
import { errorMessage } from '../../../api/errorMessage';
import { Alert } from '../../../components/kit/Alert';
import { Button } from '../../../components/kit/Button';
import { Card, CardBody, CardHeader } from '../../../components/kit/Card';
import { Dialog } from '../../../components/kit/Overlays';
import { useUserNames } from '../../../hooks/useUserNames';
import { usePermissions } from '../../../permissions/PermissionsProvider';

function upload(url: string, fields: Record<string, string>, file: File, progress: (value: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const body = new FormData();
    Object.entries(fields).forEach(([key, value]) => body.append(key, value));
    body.append('file', file);
    xhr.open('POST', url);
    xhr.upload.onprogress = (event) => { if (event.lengthComputable) progress(Math.round(event.loaded / event.total * 100)); };
    xhr.onload = () => xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('upload failed'));
    xhr.onerror = () => reject(new Error('upload failed'));
    xhr.onabort = () => reject(new Error('upload failed'));
    xhr.send(body);
  });
}

export function TaskAttachments({ taskId, mayEdit, isManager, meId }: { taskId: string; mayEdit: boolean; isManager: boolean; meId?: string }) {
  const { t } = useTranslation('tasks');
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [items, setItems] = useState<TaskAttachment[]>([]);
  const [limits, setLimits] = useState<AttachmentLimits | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [deleting, setDeleting] = useState<TaskAttachment | null>(null);
  const [preview, setPreview] = useState<{ name: string; url: string } | null>(null);
  const nameOf = useUserNames(items.map((item) => item.uploadedBy));
  const refresh = useCallback(async () => { const result = await resource.listAttachments(taskId); setItems(result.items); setLimits(result.limits); }, [resource, taskId]);

  useEffect(() => {
    let active = true;
    setLimits(null);
    resource.listAttachments(taskId).then((result) => { if (active) { setItems(result.items); setLimits(result.limits); } }).catch((failure) => { if (active) setError(errorMessage(failure)); });
    return () => { active = false; };
  }, [resource, taskId]);

  async function selectFile(file: File) {
    setError(null);
    if (!limits) return;
    if (file.size > limits.maxSizeBytes || file.size === 0) { setError(t('attachmentSizeError', { max: limits.maxSizeBytes.toLocaleString() })); return; }
    if (!limits.allowedMimeTypes.includes(file.type)) { setError(t('attachmentTypeError')); return; }
    setBusy(true);
    setProgress(0);
    try {
      const prepared = await resource.prepareAttachment(taskId, file);
      await upload(prepared.upload.url, prepared.upload.fields, file, setProgress);
      await resource.confirmAttachment(taskId, prepared.fileId);
      await refresh();
    } catch (failure) { setError(errorMessage(failure)); } finally { setBusy(false); }
  }

  async function openFile(item: TaskAttachment, disposition: 'inline' | 'attachment') {
    setError(null);
    try {
      const { url } = await resource.attachmentUrl(taskId, item.fileId, disposition);
      if (disposition === 'inline') setPreview({ name: item.originalName, url });
      else { const link = document.createElement('a'); link.href = url; link.click(); }
    } catch (failure) { setError(errorMessage(failure)); }
  }

  async function remove() {
    if (!deleting) return;
    setBusy(true);
    setError(null);
    try { await resource.deleteAttachment(taskId, deleting.fileId); setDeleting(null); await refresh(); }
    catch (failure) { setError(errorMessage(failure)); } finally { setBusy(false); }
  }

  return <Card>
    <CardHeader title={t('attachments')} />
    <CardBody>
      {error && <Alert tone="err" onClose={() => setError(null)}>{error}</Alert>}
      {mayEdit && limits && <><label>{t('attachmentUpload')} <input type="file" accept={limits.allowedMimeTypes.join(',')} disabled={busy} aria-describedby="attachment-limits" onChange={(event) => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; if (file) void selectFile(file); }} /></label><p id="attachment-limits" className="hint">{t('attachmentLimits', { max: limits.maxSizeBytes.toLocaleString(), count: limits.maxFilesPerOwner, types: limits.allowedMimeTypes.join(', ') })}</p></>}
      {busy && <progress aria-label={t('attachmentProgress')} max={100} value={progress} />}
      {items.length === 0 ? <p>{t('attachmentEmpty')}</p> : <ul>{items.map((item) => <li key={item.fileId}>
        <span>{item.originalName} · {item.sizeBytes.toLocaleString()} {t('attachmentBytes')} · {nameOf(item.uploadedBy)} · {new Date(item.createdAt).toLocaleDateString()}</span>{' '}
        {limits?.inlineMimeTypes.includes(item.mimeType) && <Button size="sm" variant="secondary" onClick={() => void openFile(item, 'inline')}>{t('attachmentPreview', { name: item.originalName })}</Button>}{' '}
        <Button size="sm" variant="secondary" onClick={() => void openFile(item, 'attachment')}>{t('attachmentDownload', { name: item.originalName })}</Button>{' '}
        {(isManager || (mayEdit && meId === item.uploadedBy)) && <Button size="sm" variant="danger" disabled={busy} onClick={() => setDeleting(item)}>{t('attachmentDelete', { name: item.originalName })}</Button>}
      </li>)}</ul>}
      <Dialog title={t('attachmentDeleteTitle')} description={t('attachmentDeleteQuestion', { name: deleting?.originalName })} open={!!deleting} onOpenChange={(open) => { if (!open) setDeleting(null); }} footer={<><Button variant="secondary" onClick={() => setDeleting(null)}>{t('attachmentCancel')}</Button><Button variant="danger" disabled={busy} onClick={() => void remove()}>{t('attachmentDeleteConfirm')}</Button></>} />
      <Dialog title={preview?.name ?? ''} open={!!preview} onOpenChange={(open) => { if (!open) setPreview(null); }}>{preview && <img src={preview.url} alt={preview.name} style={{ maxWidth: '100%' }} />}</Dialog>
    </CardBody>
  </Card>;
}
