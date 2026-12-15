import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../../api/apiClient';
import { resourceApi, type TaskComment } from '../../../api/resourceApi';
import { cx } from '../../../components/cx';
import { Alert } from '../../../components/kit/Alert';
import { Avatar } from '../../../components/kit/Avatar';
import { Button } from '../../../components/kit/Button';
import { useEscapeLayer } from '../../../components/kit/escapeStack';
import { IconPencil, IconTrash } from '../../../components/kit/icons';
import { Dialog } from '../../../components/kit/Overlays';
import { Skeleton, SkeletonText } from '../../../components/kit/Skeleton';
import { resourceErrorMessage } from '../../../components/resource/resourceError';
import { usePermissions } from '../../../permissions/PermissionsProvider';
import { formatCommentRelativeTime, formatTaskDateTime, isoTime } from './taskDate';
import './task-detail.css';

export const COMMENT_MAX_LENGTH = 5000;
export const COMMENT_WARN_THRESHOLD = 4500;
export const COMMENT_PAGE_LIMIT = 50;

export function commentCharLength(value: string): number {
  return Array.from(value.trim()).length;
}

function isConcurrencyConflict(failure: unknown): boolean {
  return (
    failure instanceof ApiError &&
    (failure.code === 'CONCURRENT_UPDATE' ||
      failure.code === 'CONFLICT' ||
      (failure.status === 409 && !failure.code))
  );
}

function compareComments(a: TaskComment, b: TaskComment): number {
  const timeA = Date.parse(a.createdAt);
  const timeB = Date.parse(b.createdAt);
  if (Number.isFinite(timeA) && Number.isFinite(timeB) && timeA !== timeB) {
    return timeA - timeB;
  }
  if (a.createdAt !== b.createdAt) {
    return a.createdAt < b.createdAt ? -1 : 1;
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function mergeComments(existing: TaskComment[], incoming: TaskComment[]): TaskComment[] {
  const byId = new Map<string, TaskComment>();
  for (const item of existing) {
    const current = byId.get(item.id);
    if (!current || item.version >= current.version) byId.set(item.id, item);
  }
  for (const item of incoming) {
    const current = byId.get(item.id);
    if (!current || item.version >= current.version) byId.set(item.id, item);
  }
  return Array.from(byId.values()).sort(compareComments);
}

function syncTextareaHeight(node: HTMLTextAreaElement | null) {
  if (!node) return;
  node.style.height = 'auto';
  node.style.height = `${Math.min(node.scrollHeight, 220)}px`;
}

export function TaskComments({ taskId }: { taskId: string }) {
  const { t } = useTranslation('tasks');
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const headingId = useId();
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const editTextareaRef = useRef<HTMLTextAreaElement>(null);
  const itemRefs = useRef(new Map<string, HTMLLIElement | null>());
  const aliveRef = useRef(true);
  const taskIdRef = useRef(taskId);
  taskIdRef.current = taskId;

  const [items, setItems] = useState<TaskComment[]>([]);
  const [hasNext, setHasNext] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);

  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [pendingScrollId, setPendingScrollId] = useState<string | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [deleting, setDeleting] = useState<TaskComment | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [listActionError, setListActionError] = useState<string | null>(null);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const fetchInitial = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    setLoadMoreError(null);
    try {
      const page = await resource.listComments(taskId, { limit: COMMENT_PAGE_LIMIT });
      if (!aliveRef.current || taskIdRef.current !== taskId) return;
      setItems(mergeComments([], page.items));
      setHasNext(page.pageInfo.hasNext);
      setNextCursor(page.pageInfo.nextCursor);
    } catch (failure) {
      if (!aliveRef.current || taskIdRef.current !== taskId) return;
      setLoadError(resourceErrorMessage(failure) || t('commentLoadError'));
    } finally {
      if (aliveRef.current && taskIdRef.current === taskId) setLoading(false);
    }
  }, [resource, taskId, t]);

  const refreshComment = useCallback(
    async (targetId: string) => {
      let cursor: string | undefined;
      const seenCursors = new Set<string>();
      try {
        while (aliveRef.current && taskIdRef.current === taskId) {
          const page = await resource.listComments(taskId, {
            ...(cursor ? { cursor } : {}),
            limit: 100,
          });
          if (!aliveRef.current || taskIdRef.current !== taskId) return;
          const latest = page.items.find((item) => item.id === targetId);
          if (latest) {
            setItems((prev) => mergeComments(prev, [latest]));
            return;
          }
          if (!page.pageInfo.hasNext || !page.pageInfo.nextCursor) return;
          if (seenCursors.has(page.pageInfo.nextCursor)) return;
          seenCursors.add(page.pageInfo.nextCursor);
          cursor = page.pageInfo.nextCursor;
        }
      } catch (failure) {
        if (!aliveRef.current || taskIdRef.current !== taskId) return;
        setLoadMoreError(resourceErrorMessage(failure));
      }
    },
    [resource, taskId],
  );

  useEffect(() => {
    setItems([]);
    setHasNext(false);
    setNextCursor(null);
    setLoading(true);
    setLoadError(null);
    setLoadMoreError(null);
    setDraft('');
    setSending(false);
    setSendError(null);
    setPendingScrollId(null);
    setEditingId(null);
    setEditDraft('');
    setSavingEdit(false);
    setEditError(null);
    setDeleting(null);
    setDeletingBusy(false);
    setListActionError(null);
    void fetchInitial();
  }, [fetchInitial]);

  useEffect(() => {
    syncTextareaHeight(composerRef.current);
  }, [draft]);

  useEffect(() => {
    syncTextareaHeight(editTextareaRef.current);
  }, [editDraft, editingId]);

  useEffect(() => {
    if (!pendingScrollId) return;
    const node = itemRefs.current.get(pendingScrollId);
    if (node && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    setPendingScrollId(null);
  }, [pendingScrollId, items]);

  const cancelEdit = useCallback(() => {
    if (savingEdit) return;
    setEditingId(null);
    setEditDraft('');
    setEditError(null);
  }, [savingEdit]);

  useEscapeLayer(editingId !== null && !savingEdit, cancelEdit);

  const draftLen = commentCharLength(draft);
  const draftBlank = draftLen === 0;
  const draftTooLong = draftLen > COMMENT_MAX_LENGTH;

  const editLen = commentCharLength(editDraft);
  const editBlank = editLen === 0;
  const editTooLong = editLen > COMMENT_MAX_LENGTH;

  async function handleLoadMore() {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const page = await resource.listComments(taskId, {
        cursor: nextCursor,
        limit: COMMENT_PAGE_LIMIT,
      });
      if (!aliveRef.current) return;
      setItems((prev) => mergeComments(prev, page.items));
      setHasNext(page.pageInfo.hasNext);
      setNextCursor(page.pageInfo.nextCursor);
    } catch (failure) {
      if (!aliveRef.current) return;
      setLoadMoreError(resourceErrorMessage(failure));
    } finally {
      if (aliveRef.current) setLoadingMore(false);
    }
  }

  async function sendComment() {
    const trimmed = draft.trim();
    if (!trimmed || commentCharLength(trimmed) > COMMENT_MAX_LENGTH || sending) return;
    setSending(true);
    setSendError(null);
    try {
      const created = await resource.addComment(taskId, trimmed);
      if (!aliveRef.current) return;
      setItems((prev) => mergeComments(prev, [created]));
      setDraft('');
      setPendingScrollId(created.id);
    } catch (failure) {
      if (!aliveRef.current) return;
      setSendError(resourceErrorMessage(failure));
    } finally {
      if (aliveRef.current) setSending(false);
    }
  }

  function onComposerSubmit(event: FormEvent) {
    event.preventDefault();
    void sendComment();
  }

  function onComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void sendComment();
    }
  }

  function startEdit(comment: TaskComment) {
    setEditingId(comment.id);
    setEditDraft(comment.body ?? '');
    setEditError(null);
    setListActionError(null);
  }

  async function saveEdit(comment: TaskComment) {
    const trimmed = editDraft.trim();
    if (!trimmed || commentCharLength(trimmed) > COMMENT_MAX_LENGTH || savingEdit) return;
    setSavingEdit(true);
    setEditError(null);
    try {
      const updated = await resource.editComment(taskId, comment.id, trimmed, comment.version);
      if (!aliveRef.current) return;
      setItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setEditingId(null);
      setEditDraft('');
    } catch (failure) {
      if (!aliveRef.current) return;
      if (isConcurrencyConflict(failure)) {
        setEditError(t('commentConflict'));
        void refreshComment(comment.id);
      } else {
        setEditError(resourceErrorMessage(failure));
      }
    } finally {
      if (aliveRef.current) setSavingEdit(false);
    }
  }

  function onEditKeyDown(comment: TaskComment, event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelEdit();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      void saveEdit(comment);
    }
  }

  async function confirmDelete() {
    if (!deleting || deletingBusy) return;
    const target = deleting;
    setDeletingBusy(true);
    setListActionError(null);
    try {
      const deletedComment = await resource.deleteComment(taskId, target.id, target.version);
      if (!aliveRef.current) return;
      setItems((prev) => prev.map((item) => (item.id === deletedComment.id ? deletedComment : item)));
      setDeleting(null);
    } catch (failure) {
      if (!aliveRef.current) return;
      setDeleting(null);
      if (isConcurrencyConflict(failure)) {
        setListActionError(t('commentConflict'));
        void refreshComment(target.id);
      } else {
        setListActionError(resourceErrorMessage(failure));
      }
    } finally {
      if (aliveRef.current) setDeletingBusy(false);
    }
  }

  return (
    <section className="pm-task-section pm-comments" aria-labelledby={headingId}>
      <div className="pm-task-section__head">
        <h2 id={headingId} className="pm-task-section__title">
          {t('comments')}
        </h2>
        {!loading && !loadError && (
          <span className="pm-comments__count dtx-num">
            ({t('commentsLoaded', { count: items.length })})
          </span>
        )}
      </div>

      {listActionError && (
        <Alert tone="err" onClose={() => setListActionError(null)}>
          {listActionError}
        </Alert>
      )}

      {loading && (
        <div className="pm-comments-skeleton" aria-busy="true" aria-label={t('commentsLoading')}>
          {[0, 1].map((idx) => (
            <div key={idx} className="pm-comments-skeleton__row">
              <Skeleton width={28} height={28} radius={999} />
              <div className="pm-comments-skeleton__body">
                <Skeleton width={140} height={12} />
                <SkeletonText lines={2} />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && loadError && (
        <Alert
          tone="err"
          action={
            <Button variant="secondary" size="sm" onClick={() => void fetchInitial()}>
              {t('retry')}
            </Button>
          }
        >
          {loadError}
        </Alert>
      )}

      {!loading && !loadError && items.length === 0 && (
        <p className="pm-task-empty">{t('commentsEmpty')}</p>
      )}

      {!loading && !loadError && items.length > 0 && (
        <ol className="pm-comment-list">
          {items.map((comment) => {
            const isEditing = editingId === comment.id;
            const showActions = !comment.deleted && !isEditing && (comment.canEdit || comment.canDelete);
            const authorLabel = comment.authorName || comment.authorId;
            return (
              <li
                key={comment.id}
                ref={(node) => {
                  if (node) itemRefs.current.set(comment.id, node);
                  else itemRefs.current.delete(comment.id);
                }}
                className={cx('pm-comment-item', comment.deleted && !isEditing && 'pm-comment-item--deleted')}
              >
                <Avatar size="sm" shape="circle" name={authorLabel} decorative />
                <div className="pm-comment-item__body">
                  <div className="pm-comment-item__head">
                    <span className="pm-comment-item__author">{authorLabel}</span>
                    <time
                      className="pm-comment-item__time"
                      dateTime={isoTime(comment.createdAt)}
                      title={formatTaskDateTime(comment.createdAt)}
                    >
                      {formatCommentRelativeTime(comment.createdAt)}
                    </time>
                    {!comment.deleted && comment.editedAt && (
                      <span
                        className="pm-comment-item__edited"
                        title={t('commentEditedAt', { time: formatTaskDateTime(comment.editedAt) })}
                      >
                        ({t('commentEdited')})
                      </span>
                    )}
                    {showActions && (
                      <div className="pm-comment-item__actions">
                        {comment.canEdit && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon
                            aria-label={t('commentEditAria', { author: authorLabel })}
                            title={t('commentEdit')}
                            onClick={() => startEdit(comment)}
                          >
                            <IconPencil size={14} />
                          </Button>
                        )}
                        {comment.canDelete && (
                          <Button
                            size="sm"
                            variant="ghost"
                            icon
                            className="pm-comment-item__delete"
                            aria-label={t('commentDeleteAria', { author: authorLabel })}
                            title={t('commentDelete')}
                            onClick={() => setDeleting(comment)}
                          >
                            <IconTrash size={14} />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>

                  {isEditing ? (
                    <form
                      className="pm-comment-edit"
                      onSubmit={(event) => {
                        event.preventDefault();
                        void saveEdit(comment);
                      }}
                    >
                      {editError && (
                        <Alert tone="err" onClose={() => setEditError(null)}>
                          {editError}
                        </Alert>
                      )}
                      <textarea
                        ref={editTextareaRef}
                        rows={2}
                        aria-label={t('commentEditInput')}
                        data-invalid={editTooLong ? '' : undefined}
                        aria-invalid={editTooLong || undefined}
                        className="dtx-input dtx-textarea pm-comment-textarea"
                        value={editDraft}
                        disabled={savingEdit}
                        onChange={(event) => {
                          setEditDraft(event.target.value);
                          if (editError) setEditError(null);
                        }}
                        onKeyDown={(event) => onEditKeyDown(comment, event)}
                      />
                      <div className="pm-comment-edit__foot">
                        <div className="pm-comment-edit__status">
                          {editTooLong && (
                            <span className="pm-comment-error" role="alert">
                              {t('commentTooLong', { max: COMMENT_MAX_LENGTH })}
                            </span>
                          )}
                          {(editLen >= COMMENT_WARN_THRESHOLD || editTooLong) && (
                            <span className={cx('pm-comment-counter dtx-num', editTooLong && 'pm-comment-counter--over')}>
                              {editLen} / {COMMENT_MAX_LENGTH}
                            </span>
                          )}
                        </div>
                        <div className="pm-comment-edit__buttons">
                          <Button type="button" variant="ghost" size="sm" disabled={savingEdit} onClick={cancelEdit}>
                            {t('cancel')}
                          </Button>
                          <Button type="submit" size="sm" disabled={savingEdit || editBlank || editTooLong}>
                            {t(savingEdit ? 'saving' : 'save')}
                          </Button>
                        </div>
                      </div>
                    </form>
                  ) : comment.deleted ? (
                    <p className="pm-comment-item__deleted-text">{t('commentDeleted')}</p>
                  ) : (
                    <p className="pm-comment-item__text">{comment.body}</p>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      )}

      {loadMoreError && (
        <Alert
          tone="err"
          onClose={() => setLoadMoreError(null)}
          action={
            <Button variant="secondary" size="sm" onClick={() => void handleLoadMore()}>
              {t('retry')}
            </Button>
          }
        >
          {loadMoreError}
        </Alert>
      )}

      {!loading && !loadError && hasNext && nextCursor && (
        <div className="pm-comment-load-more">
          <Button variant="secondary" size="sm" disabled={loadingMore} onClick={() => void handleLoadMore()}>
            {t(loadingMore ? 'commentsLoadingMore' : 'commentsLoadMore')}
          </Button>
        </div>
      )}

      <form className="pm-comment-composer" onSubmit={onComposerSubmit}>
        {sendError && (
          <Alert
            tone="err"
            onClose={() => setSendError(null)}
            action={
              <Button
                variant="secondary"
                size="sm"
                disabled={sending || draftBlank || draftTooLong}
                onClick={() => void sendComment()}
              >
                {t('retry')}
              </Button>
            }
          >
            {sendError}
          </Alert>
        )}
        <textarea
          ref={composerRef}
          rows={2}
          aria-label={t('commentInputLabel')}
          placeholder={t('commentPlaceholder')}
          data-invalid={draftTooLong ? '' : undefined}
          aria-invalid={draftTooLong || undefined}
          className="dtx-input dtx-textarea pm-comment-textarea"
          value={draft}
          disabled={sending}
          onChange={(event) => {
            setDraft(event.target.value);
            if (sendError) setSendError(null);
          }}
          onKeyDown={onComposerKeyDown}
        />
        <div className="pm-comment-composer__foot">
          <div className="pm-comment-composer__meta">
            {draftTooLong ? (
              <span className="pm-comment-error" role="alert">
                {t('commentTooLong', { max: COMMENT_MAX_LENGTH })}
              </span>
            ) : (
              <span className="pm-comment-hint">{t('commentShortcutHint')}</span>
            )}
          </div>
          <div className="pm-comment-composer__actions">
            {(draftLen >= COMMENT_WARN_THRESHOLD || draftTooLong) && (
              <span className={cx('pm-comment-counter dtx-num', draftTooLong && 'pm-comment-counter--over')}>
                {draftLen} / {COMMENT_MAX_LENGTH}
              </span>
            )}
            <Button type="submit" size="sm" disabled={sending || draftBlank || draftTooLong}>
              {t(sending ? 'commentSending' : 'commentSend')}
            </Button>
          </div>
        </div>
      </form>

      <Dialog
        open={Boolean(deleting)}
        onOpenChange={(open) => {
          if (!open && !deletingBusy) setDeleting(null);
        }}
        title={t('commentDeleteTitle')}
        description={t('commentDeleteQuestion')}
        footer={
          <>
            <Button variant="ghost" size="sm" disabled={deletingBusy} onClick={() => setDeleting(null)}>
              {t('cancel')}
            </Button>
            <Button variant="danger" size="sm" disabled={deletingBusy} onClick={() => void confirmDelete()}>
              {t('commentDeleteConfirm')}
            </Button>
          </>
        }
      />
    </section>
  );
}
