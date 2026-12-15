import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { errorMessage } from '../../../api/errorMessage';
import { resourceApi, type AttachmentLimits, type TaskAttachment } from '../../../api/resourceApi';
import { cx } from '../../../components/cx';
import { Alert } from '../../../components/kit/Alert';
import { Button } from '../../../components/kit/Button';
import { Counter } from '../../../components/kit/Badge';
import { IconDownload, IconTrash } from '../../../components/kit/icons';
import { Dialog } from '../../../components/kit/Overlays';
import { useUserNames } from '../../../hooks/useUserNames';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import {
  attachmentCategory,
  formatAllowedTypes,
  formatFileSize,
  type AttachmentCategory,
} from './attachmentFormat';
import { formatTaskDate } from './taskDate';
import './task-detail.css';

const CATEGORY_TONE: Record<AttachmentCategory, string> = {
  image: 'dtx-tone-brand',
  pdf: 'dtx-tone-err',
  word: 'dtx-tone-brand',
  excel: 'dtx-tone-ok',
  powerpoint: 'dtx-tone-warn',
  text: 'dtx-tone-neutral',
  csv: 'dtx-tone-ok',
  zip: 'dtx-tone-violet',
  other: 'dtx-tone-neutral',
};

function UploadCloudIcon() {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 13v8" />
      <path d="M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242" />
      <path d="m8 17 4-4 4 4" />
    </svg>
  );
}

function EyeIcon() {
  return (
    <svg width={15} height={15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}

function CategoryIcon({ category }: { category: AttachmentCategory }) {
  if (category === 'image') {
    return (
      <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect width="18" height="18" x="3" y="3" rx="2" ry="2" />
        <circle cx="9" cy="9" r="2" />
        <path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
      </svg>
    );
  }
  if (category === 'excel' || category === 'csv') {
    return (
      <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
        <path d="M14 2v4a2 2 0 0 0 2 2h4" />
        <path d="M8 13h2" />
        <path d="M14 13h2" />
        <path d="M8 17h2" />
        <path d="M14 17h2" />
      </svg>
    );
  }
  if (category === 'zip') {
    return (
      <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        <path d="m3.3 7 8.7 5 8.7-5" />
        <path d="M12 22V12" />
      </svg>
    );
  }
  return (
    <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" />
      <path d="M14 2v4a2 2 0 0 0 2 2h4" />
      <path d="M10 9H8" />
      <path d="M16 13H8" />
      <path d="M16 17H8" />
    </svg>
  );
}

function upload(url: string, fields: Record<string, string>, file: File, progress: (value: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const body = new FormData();
    Object.entries(fields).forEach(([key, value]) => body.append(key, value));
    body.append('file', file);
    xhr.open('POST', url);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) progress(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('upload failed')));
    xhr.onerror = () => reject(new Error('upload failed'));
    xhr.onabort = () => reject(new Error('upload failed'));
    xhr.send(body);
  });
}

export function TaskAttachments({
  taskId,
  mayEdit,
  isManager,
  meId,
}: {
  taskId: string;
  mayEdit: boolean;
  isManager: boolean;
  meId?: string;
}) {
  const { t } = useTranslation('tasks');
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const headingId = useId();
  const limitsId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  const [items, setItems] = useState<TaskAttachment[]>([]);
  const [limits, setLimits] = useState<AttachmentLimits | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadingName, setUploadingName] = useState('');
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [deleting, setDeleting] = useState<TaskAttachment | null>(null);
  const [preview, setPreview] = useState<{ name: string; url: string } | null>(null);

  const nameOf = useUserNames(items.map((item) => item.uploadedBy));
  const isBusy = uploading || deletingBusy;

  const refresh = useCallback(async () => {
    const result = await resource.listAttachments(taskId);
    setItems(result.items);
    setLimits(result.limits);
  }, [resource, taskId]);

  useEffect(() => {
    let active = true;
    dragDepthRef.current = 0;
    setItems([]);
    setLimits(null);
    setError(null);
    setUploading(false);
    setUploadingName('');
    setDeletingBusy(false);
    setProgress(0);
    setDragging(false);
    resource
      .listAttachments(taskId)
      .then((result) => {
        if (active) {
          setItems(result.items);
          setLimits(result.limits);
        }
      })
      .catch((failure) => {
        if (active) setError(errorMessage(failure));
      });
    return () => {
      active = false;
    };
  }, [resource, taskId]);

  async function selectFile(file: File) {
    setError(null);
    if (!limits) return;
    if (file.size > limits.maxSizeBytes || file.size === 0) {
      setError(t('attachmentSizeError', { max: formatFileSize(limits.maxSizeBytes) }));
      return;
    }
    if (!limits.allowedMimeTypes.includes(file.type)) {
      setError(t('attachmentTypeError'));
      return;
    }
    setUploading(true);
    setUploadingName(file.name);
    setProgress(0);
    try {
      const prepared = await resource.prepareAttachment(taskId, file);
      await upload(prepared.upload.url, prepared.upload.fields, file, setProgress);
      await resource.confirmAttachment(taskId, prepared.fileId);
      await refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setUploading(false);
      setUploadingName('');
    }
  }

  async function openFile(item: TaskAttachment, disposition: 'inline' | 'attachment') {
    setError(null);
    try {
      const { url } = await resource.attachmentUrl(taskId, item.fileId, disposition);
      if (disposition === 'inline') {
        setPreview({ name: item.originalName, url });
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.click();
      }
    } catch (failure) {
      setError(errorMessage(failure));
    }
  }

  async function remove() {
    if (!deleting) return;
    setDeletingBusy(true);
    setError(null);
    try {
      await resource.deleteAttachment(taskId, deleting.fileId);
      setDeleting(null);
      await refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setDeletingBusy(false);
    }
  }

  function handleDragEnter(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (isBusy) return;
    dragDepthRef.current += 1;
    setDragging(true);
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (isBusy) return;
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    dragDepthRef.current = 0;
    setDragging(false);
    if (isBusy) return;
    const file = event.dataTransfer?.files?.[0];
    if (file) void selectFile(file);
  }

  return (
    <section className="pm-task-section pm-attachments" aria-labelledby={headingId}>
      <div className="pm-task-section__head">
        <h2 id={headingId} className="pm-task-section__title">
          {t('attachments')}
        </h2>
        {items.length > 0 && <Counter>{items.length}</Counter>}
      </div>

      {error && (
        <Alert tone="err" onClose={() => setError(null)}>
          {error}
        </Alert>
      )}

      {mayEdit && limits && (
        <div>
          <input
            ref={inputRef}
            className="dtx-sr"
            type="file"
            accept={limits.allowedMimeTypes.join(',')}
            disabled={isBusy}
            aria-label={t('attachmentUpload')}
            aria-describedby={limitsId}
            onChange={(event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void selectFile(file);
            }}
          />
          <div
            data-testid="attachment-dropzone"
            className={cx('pm-dropzone', dragging && 'pm-dropzone--active', isBusy && 'pm-dropzone--disabled')}
            onClick={() => {
              if (!isBusy) inputRef.current?.click();
            }}
            onDragEnter={handleDragEnter}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            <span className="pm-dropzone__icon">
              <UploadCloudIcon />
            </span>
            <div className="pm-dropzone__prompt">
              <span>{t('attachmentDropPrompt')}</span>
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={isBusy}
                onClick={(event) => {
                  event.stopPropagation();
                  inputRef.current?.click();
                }}
              >
                {t('attachmentUpload')}
              </Button>
            </div>
            <div id={limitsId} className="pm-dropzone__meta">
              <p>{t('attachmentLimitsSummary', { max: formatFileSize(limits.maxSizeBytes), count: limits.maxFilesPerOwner })}</p>
              <p>{t('attachmentAllowedTypes', { types: formatAllowedTypes(limits.allowedMimeTypes, t) })}</p>
            </div>
          </div>
        </div>
      )}

      {uploading && (
        <div className="pm-attachment-progress">
          <div className="pm-attachment-progress__row">
            <span className="pm-attachment-progress__name">{t('attachmentUploading', { name: uploadingName })}</span>
            <span className="dtx-num">{progress}%</span>
          </div>
          <progress className="pm-progress" aria-label={t('attachmentProgress')} max={100} value={progress} />
        </div>
      )}

      {items.length === 0 ? (
        <p className="pm-task-empty">{t('attachmentEmpty')}</p>
      ) : (
        <ul className="pm-attachment-list">
          {items.map((item) => {
            const category = attachmentCategory(item.mimeType);
            const canPreview = Boolean(limits?.inlineMimeTypes.includes(item.mimeType));
            const canDeleteItem = isManager || (mayEdit && meId === item.uploadedBy);
            return (
              <li key={item.fileId} className="pm-attachment-item">
                <span className={cx('pm-attachment-item__icon', CATEGORY_TONE[category])} aria-hidden="true">
                  <CategoryIcon category={category} />
                </span>
                <div className="pm-attachment-item__info">
                  <span className="pm-attachment-item__name" title={item.originalName}>
                    {item.originalName}
                  </span>
                  <div className="pm-attachment-item__meta">
                    <span className="dtx-num">{formatFileSize(item.sizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{nameOf(item.uploadedBy)}</span>
                    <span aria-hidden="true">·</span>
                    <time dateTime={item.createdAt}>{formatTaskDate(item.createdAt)}</time>
                  </div>
                </div>
                <div className="pm-attachment-item__actions">
                  {canPreview && (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon
                      aria-label={t('attachmentPreview', { name: item.originalName })}
                      title={t('attachmentPreviewShort')}
                      onClick={() => void openFile(item, 'inline')}
                    >
                      <EyeIcon />
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    icon
                    aria-label={t('attachmentDownload', { name: item.originalName })}
                    title={t('attachmentDownloadShort')}
                    onClick={() => void openFile(item, 'attachment')}
                  >
                    <IconDownload size={15} />
                  </Button>
                  {canDeleteItem && (
                    <Button
                      size="sm"
                      variant="ghost"
                      icon
                      className="pm-attachment-item__delete"
                      disabled={isBusy}
                      aria-label={t('attachmentDelete', { name: item.originalName })}
                      title={t('attachmentDeleteShort')}
                      onClick={() => setDeleting(item)}
                    >
                      <IconTrash size={15} />
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        title={t('attachmentDeleteTitle')}
        description={t('attachmentDeleteQuestion', { name: deleting?.originalName })}
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open) setDeleting(null);
        }}
        footer={
          <>
            <Button variant="ghost" size="sm" onClick={() => setDeleting(null)}>
              {t('attachmentCancel')}
            </Button>
            <Button variant="danger" size="sm" disabled={isBusy} onClick={() => void remove()}>
              {t('attachmentDeleteConfirm')}
            </Button>
          </>
        }
      />

      <Dialog
        title={preview?.name ?? ''}
        open={Boolean(preview)}
        onOpenChange={(open) => {
          if (!open) setPreview(null);
        }}
      >
        {preview && <img src={preview.url} alt={preview.name} className="pm-attachment-preview-img" />}
      </Dialog>
    </section>
  );
}
