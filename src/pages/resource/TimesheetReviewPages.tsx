import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { errorMessage } from '../../api/errorMessage';
import { resourceApi, type Timesheet, type TimesheetStatus } from '../../api/resourceApi';
import { Button } from '../../components/kit/Button';
import { DataTable } from '../../components/kit/DataTable';
import { Pager } from '../../components/resource/Pager';
import { TIMESHEET_STATUS_LABEL } from '../../components/resource/labels';
import { EntriesTable, TimesheetStatusBadge, WeekSummary } from '../../components/resource/TimesheetParts';
import { useEntryLabels } from '../../hooks/useEntryLabels';
import { useLoad } from '../../hooks/useLoad';
import { useMeId } from '../../hooks/useMe';
import { useUserNames } from '../../hooks/useUserNames';
import { formatDate, formatMinutes } from '../../lib/week';
import { usePermissions } from '../../permissions/PermissionsProvider';

const LIMIT = 10;

/** Hàng đợi duyệt (timesheets:read-all): mặc định các bảng đã gửi chờ duyệt. */
export function TimesheetReviewListPage() {
  const { api } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const [status, setStatus] = useState<TimesheetStatus | ''>('submitted');
  const [page, setPage] = useState(1);
  const load = useCallback(() => resource.listTimesheets({ status: status || undefined, page, limit: LIMIT }), [resource, status, page]);
  const { data, error, loading, reload } = useLoad(load);
  const nameOf = useUserNames(data?.items.map((t) => t.userId) ?? []);

  return (
    <section className="card">
      <div className="row">
        <h1>Duyệt chấm công</h1>
        <select
          aria-label="Lọc theo trạng thái"
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value as TimesheetStatus | '');
          }}
        >
          <option value="">Mọi trạng thái</option>
          {(Object.keys(TIMESHEET_STATUS_LABEL) as TimesheetStatus[]).map((s) => (
            <option key={s} value={s}>
              {TIMESHEET_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </div>
      {error && (
        <p role="alert">
          {error}{' '}
          <Button variant="secondary" size="sm" onClick={reload}>
            Thử lại
          </Button>
        </p>
      )}
      {loading && !data && <p role="status">Đang tải…</p>}
      {data && (
        <>
          <DataTable
            caption="Bảng chấm công"
            rows={data.items}
            rowKey={(t) => t.id ?? `${t.userId}-${t.weekStart}`}
            empty="Không có bảng chấm công nào."
            columns={[
              { key: 'user', header: 'Nhân viên', render: (t) => (t.id ? <Link to={`/timesheet-review/${t.id}`}>{nameOf(t.userId)}</Link> : nameOf(t.userId)) },
              { key: 'week', header: 'Tuần', render: (t) => `${formatDate(t.weekStart)} – ${formatDate(t.weekEnd)}` },
              { key: 'status', header: 'Trạng thái', render: (t) => <TimesheetStatusBadge status={t.status} /> },
              { key: 'total', header: 'Tổng', align: 'right', render: (t) => formatMinutes(t.totalMinutes) },
              { key: 'submitted', header: 'Gửi lúc', render: (t) => (t.submittedAt ? new Date(t.submittedAt).toLocaleString('vi-VN') : '—') },
            ]}
          />
          <Pager page={data.page} limit={data.limit} total={data.total} onPage={setPage} />
        </>
      )}
    </section>
  );
}

/** Một bảng chấm công: bản ghi, tổng, và duyệt / từ chối (cần ghi chú) / mở lại. Không bao giờ duyệt bảng của chính mình. */
export function TimesheetReviewDetailPage() {
  const { timesheetId = '' } = useParams();
  const { api, can } = usePermissions();
  const resource = useMemo(() => resourceApi(api), [api]);
  const meId = useMeId();
  const load = useCallback(() => resource.getTimesheet(timesheetId), [resource, timesheetId]);
  const { data: sheet, error, reload } = useLoad(load);
  const labels = useEntryLabels(sheet?.entries ?? []);
  const nameOf = useUserNames([sheet?.userId, sheet?.reviewedBy]);
  const [actionError, setActionError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);

  if (error) return <p role="alert">{error}</p>;
  if (!sheet) return <p role="status">Đang tải…</p>;

  const own = sheet.userId === meId;
  const mayReview = can('timesheets:approve') && !own;

  async function run(action: () => Promise<Timesheet>) {
    setActionError(null);
    try {
      await action();
      setRejecting(false);
      reload();
    } catch (failure) {
      setActionError(errorMessage(failure));
    }
  }

  return (
    <section className="card">
      <p className="eyebrow">
        <Link to="/timesheet-review">← Duyệt chấm công</Link>
      </p>
      <div className="row">
        <h1>
          {nameOf(sheet.userId)} · {formatDate(sheet.weekStart)} – {formatDate(sheet.weekEnd)}
        </h1>
        <TimesheetStatusBadge status={sheet.status} />
      </div>
      {sheet.reviewedBy && (
        <p className="hint">
          {sheet.status === 'rejected' ? 'Từ chối' : 'Xử lý'} bởi {nameOf(sheet.reviewedBy)}
          {sheet.reviewNote ? ` — “${sheet.reviewNote}”` : ''}
        </p>
      )}
      <WeekSummary weekStart={sheet.weekStart} dailyMinutes={sheet.dailyMinutes} totalMinutes={sheet.totalMinutes} />
      <EntriesTable entries={sheet.entries ?? []} projectLabel={labels.project} taskLabel={labels.task} />
      {actionError && <p role="alert">{actionError}</p>}
      {own && can('timesheets:approve') && <p className="hint">Bạn không thể duyệt hoặc mở lại bảng chấm công của chính mình.</p>}
      {mayReview && sheet.id && (
        <div className="actions" role="group" aria-label="Duyệt">
          {sheet.status === 'submitted' && (
            <>
              <Button size="sm" onClick={() => void run(() => resource.approveTimesheet(sheet.id as string))}>
                Duyệt
              </Button>
              <Button size="sm" variant="danger" aria-expanded={rejecting} onClick={() => setRejecting((open) => !open)}>
                Từ chối
              </Button>
            </>
          )}
          {sheet.status === 'approved' && (
            <Button size="sm" variant="secondary" onClick={() => void run(() => resource.reopenTimesheet(sheet.id as string))}>
              Mở lại
            </Button>
          )}
        </div>
      )}
      {mayReview && rejecting && sheet.id && <RejectForm onSubmit={(note) => run(() => resource.rejectTimesheet(sheet.id as string, note))} onCancel={() => setRejecting(false)} />}
    </section>
  );
}

function RejectForm({ onSubmit, onCancel }: { onSubmit: (note: string) => void; onCancel: () => void }) {
  const [note, setNote] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit(note.trim());
  }
  return (
    <form className="form panel" aria-label="Từ chối bảng chấm công" onSubmit={submit}>
      <label>
        Lý do từ chối (bắt buộc)
        <textarea required maxLength={500} rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className="actions">
        <Button type="submit" size="sm" variant="danger" disabled={!note.trim()}>
          Xác nhận từ chối
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel}>
          Hủy
        </Button>
      </div>
    </form>
  );
}
