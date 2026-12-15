import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../api/apiClient';
import { dlqApi, type DlqDetail, type DlqFilter, type DlqJob, type DlqMessage, type DlqResult } from '../../api/dlqApi';
import { Badge } from '../../components/kit/Badge';
import { Button } from '../../components/kit/Button';
import { Alert } from '../../components/kit/Alert';
import { Card } from '../../components/kit/Card';
import { DateRangePicker, type DateRange } from '../../components/kit/DatePicker';
import { Input } from '../../components/kit/Field';
import { Dialog, Drawer } from '../../components/kit/Overlays';
import { formatDateTime } from '../../i18n/format';
import { usePermissions } from '../../permissions/PermissionsProvider';
import '../resource/project/resource-pages.css';
import './dlq.css';

type Action = { kind: 'redrive' | 'discard'; ids: string[] } | { kind: 'bulk'; filter: DlqFilter };
const statuses = ['parked', 'exhausted', 'redriving', 'redriven', 'discarded'];
const actionable = (status: string) => status === 'parked' || status === 'exhausted';
const empty = { dlq: '', sourceQueue: '', type: '', status: '' };
const tone = (status: string) => status === 'exhausted' ? 'err' : status === 'parked' ? 'warn' : status === 'redriving' ? 'brand' : status === 'redriven' ? 'ok' : 'neutral';
/** Local calendar day + wall-clock time → instant. `to` covers its whole last second so the backend's inclusive `$lte` matches what the user typed. */
export function boundary(day: string, time: string, end: boolean): Date {
  const [y, m, d] = day.split('-').map(Number);
  const [hh = 0, mm = 0, ss = 0] = time.split(':').map(Number);
  return new Date(y, m - 1, d, hh, mm, ss, end ? 999 : 0);
}

export function DeadLettersPage() {
  const { t } = useTranslation('dlq');
  const { api } = usePermissions();
  const client = useMemo(() => dlqApi(api), [api]);
  const [draft, setDraft] = useState(empty);
  const [range, setRange] = useState<DateRange>({ from: null, to: null });
  const [times, setTimes] = useState({ from: '00:00:00', to: '23:59:59' });
  const [rangeError, setRangeError] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filter, setFilter] = useState<DlqFilter>({});
  const [rows, setRows] = useState<DlqMessage[]>([]);
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof client.summary>>>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [detail, setDetail] = useState<DlqDetail | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [note, setNote] = useState('');
  const [results, setResults] = useState<DlqResult[]>([]);
  const [job, setJob] = useState<DlqJob | null>(null);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const listGeneration = useRef(0);
  const message = (failure: unknown) => failure instanceof ApiError && failure.status === 403 ? t('forbidden') : failure instanceof ApiError && failure.code === 'PAYLOAD_NOT_READY' ? t('payloadNotReady') : failure instanceof ApiError && failure.code === 'INVALID_STATUS' ? t('invalidStatus') : t('error');
  useEffect(() => {
    const generationRef = listGeneration;
    const generation = ++generationRef.current;
    setBusy(true); setError(null); setSelected([]);
    Promise.all([client.summary(), client.list({ ...filter, limit: 50 })]).then(([stats, page]) => {
      if (generation === listGeneration.current) { setSummary(stats); setRows(page.items); setCursor(page.nextCursor); }
    }).catch(e => { if (generation === listGeneration.current) setError(e); }).finally(() => { if (generation === listGeneration.current) setBusy(false); });
    return () => { if (generation === generationRef.current) generationRef.current++; };
  }, [client, filter, revision]);
  const jobId = job?.jobId;
  useEffect(() => {
    if (!jobId) return undefined;
    let active = true;
    let timer: number;
    let delay = 2000;
    const poll = async () => {
      try {
        const next = await client.job(jobId);
        if (!active) return;
        setJob(next); setRetrying(false); delay = 2000;
        if (next.finishedAt || ['completed', 'failed', 'cancelled', 'done'].includes(next.status)) return;
      } catch {
        if (!active) return;
        setRetrying(true); delay = Math.min(delay * 2, 10000);
      }
      timer = window.setTimeout(poll, delay);
    };
    timer = window.setTimeout(poll, delay);
    return () => { active = false; window.clearTimeout(timer); };
  }, [client, jobId]);
  const more = async () => { if (!cursor) return; const generation = listGeneration.current; setBusy(true); try { const page = await client.list({ ...filter, limit: 50, cursor }); if (generation === listGeneration.current) { setRows(r => [...r, ...page.items]); setCursor(page.nextCursor); } } catch (e) { if (generation === listGeneration.current) setError(e); } finally { if (generation === listGeneration.current) setBusy(false); } };
  const openDetail = async (id: string) => { try { setDetail(await client.get(id)); } catch (e) { setError(e); } };
  const confirmBulk = () => {
    const { dlq, sourceQueue, type, from, to } = filter;
    setAction({ kind: 'bulk', filter: { ...(dlq && { dlq }), ...(sourceQueue && { sourceQueue }), ...(type && { type }), ...(from && { from }), ...(to && { to }) } });
  };
  const run = async () => {
    if (!action) return; setBusy(true); setError(null);
    try {
      if (action.kind === 'bulk') { const started = await client.start(action.filter); setRetrying(false); setJob({ ...started, status: 'running', done: 0, failed: 0, startedAt: new Date().toISOString() }); }
      else { const response = await client.act(action.kind, action.ids, action.kind === 'discard' ? note.trim() : undefined); setResults(response.results); setDetail(null); setRevision(v => v + 1); }
      setAction(null); setNote('');
    } catch (e) { setError(e); setAction(null); } finally { setBusy(false); }
  };
  const update = (name: keyof typeof empty, value: string) => setDraft(d => ({ ...d, [name]: value }));
  const apply = (e: FormEvent) => {
    e.preventDefault();
    const from = range.from ? boundary(range.from, times.from || '00:00:00', false) : null;
    const to = range.to ? boundary(range.to, times.to || '23:59:59', true) : null;
    if (from && to && from > to) { setRangeError(true); return; }
    setRangeError(false); setFiltersOpen(false); listGeneration.current++; setSelected([]);
    setFilter({ ...Object.fromEntries(Object.entries(draft).filter(([, value]) => value)), ...(from && { from: from.toISOString() }), ...(to && { to: to.toISOString() }) });
  };
  const toggle = (id: string) => setSelected(s => s.includes(id) ? s.filter(x => x !== id) : s.length < 100 ? [...s, id] : s);
  const resultText = useCallback((result: DlqResult) => { const code = typeof result.error === 'string' ? result.error : result.error?.code; return code === 'PAYLOAD_NOT_READY' ? t('payloadNotReady') : code === 'INVALID_STATUS' ? t('invalidStatus') : result.error || ['error', 'failed'].includes(result.status) ? t('error') : t('success'); }, [t]);
  const eligible = rows.filter(row => actionable(row.status));
  const autoRedrive = (row: DlqMessage) => <>{t('autoCount', { count: row.autoRedriveCount })} · {row.nextAutoRedriveAt ? t('nextAuto', { date: formatDateTime(row.nextAutoRedriveAt) }) : t('noNextAuto')}</>;
  const statusLabel = (status: string) => statuses.includes(status) ? t(status) : status;
  const activeFilters = ['dlq', 'sourceQueue', 'type', 'status', 'from', 'to'].filter(k => filter[k as keyof DlqFilter]).length;
  const selectedAll = eligible.length > 0 && eligible.every(r => selected.includes(r.id));
  const queueStats = action?.kind === 'bulk' ? summary.find(s => s.dlq === action.filter.dlq) : undefined;
  return <div className="pm-page dlq-page">
    <header className="dlq-head"><h1>{t('title')}</h1></header>
    {error != null && <Alert tone="err">{message(error)}</Alert>}
    {summary.length > 0 && <section className="dlq-summary" aria-label={t('summary')}>{summary.map(s => <Card key={s.dlq} className="dlq-card">
      <h2 className="dlq-card__title">{s.dlq}</h2>
      <p className="dlq-card__meta">{t('sourceQueue')}: {s.sourceQueue}</p>
      <div className="dlq-stats">
        <p className="dlq-stat" data-tone="warn">{t('parked')}: {s.parked}</p>
        <p className="dlq-stat" data-tone="err">{t('exhausted')}: {s.exhausted}</p>
      </div>
      <p className="dlq-card__meta">{t('oldest')}: {s.oldestParkedAt ? formatDateTime(s.oldestParkedAt) : '—'}</p>
    </Card>)}</section>}
    <Card className="dlq-card">
    <button type="button" className="dlq-filters-toggle" aria-expanded={filtersOpen} aria-controls="dlq-filters" onClick={() => setFiltersOpen(o => !o)}>
      <span>{t('filters')}</span>
      {activeFilters > 0 && <Badge tone="brand" size="sm">{t('activeFilters', { count: activeFilters })}</Badge>}
      <span aria-hidden="true" className="dlq-filters-toggle__chev">{filtersOpen ? '▴' : '▾'}</span>
    </button>
    <form id="dlq-filters" onSubmit={apply} className="dlq-filters" data-open={filtersOpen || undefined} aria-label={t('filters')}>
      {(['dlq', 'sourceQueue', 'type'] as const).map(key => <label key={key} className="dtx-field"><span className="dtx-field__label">{t(key === 'dlq' ? 'queue' : key)}</span><Input type="text" value={draft[key]} onChange={e => update(key, e.target.value)} /></label>)}
      <label className="dtx-field"><span className="dtx-field__label">{t('status')}</span><select className="dtx-input" value={draft.status} onChange={e => update('status', e.target.value)}><option value="">{t('all')}</option>{statuses.map(s => <option key={s} value={s}>{t(s)}</option>)}</select></label>
      <div className="dlq-when">
      <DateRangePicker className="dlq-range" label={t('dateRange')} value={range} onValueChange={r => { setRange(r); setRangeError(false); }} error={rangeError ? t('invalidRange') : undefined} />
      <label className="dtx-field"><span className="dtx-field__label">{t('fromTime')}</span><Input type="time" step={1} value={times.from} onChange={e => { setTimes(v => ({ ...v, from: e.target.value })); setRangeError(false); }} /></label>
      <label className="dtx-field"><span className="dtx-field__label">{t('toTime')}</span><Input type="time" step={1} value={times.to} onChange={e => { setTimes(v => ({ ...v, to: e.target.value })); setRangeError(false); }} /></label>
      </div>
      <Button type="submit" className="dlq-apply">{t('filter')}</Button>
    </form></Card>
    <div className="dlq-actions" role="toolbar" aria-label={t('actions')}>
      <Button disabled={!selected.length || busy} onClick={() => setAction({ kind: 'redrive', ids: selected })}>{t('selectedRedrive')}</Button>
      <Button variant="danger" disabled={!selected.length || busy} onClick={() => setAction({ kind: 'discard', ids: selected })}>{t('selectedDiscard')}</Button>
      <Button variant="secondary" disabled={busy || !!job} onClick={confirmBulk}>{t('bulk')}</Button>
      <span className="dlq-hint">{t('limit')}</span>
    </div>
    {busy && <p role="status" className="dlq-hint">{t('loading')}</p>}
    <Card className="dlq-table" aria-busy={busy}>
      <div className="dlq-scroll" role="region" aria-label={t('title')} tabIndex={0}>
      <table><caption className="dlq-sr">{t('title')}</caption><thead><tr><th scope="col"><input type="checkbox" aria-label={t('selectAll')} checked={selectedAll} disabled={!eligible.length} onChange={e => setSelected(e.target.checked ? Array.from(new Set([...selected, ...eligible.map(r => r.id)])).slice(0, 100) : selected.filter(id => !rows.some(r => r.id === id)))} /></th>{['message', 'queue', 'sourceQueue', 'type', 'status', 'autoRedrive', 'time', 'actions'].map(k => <th scope="col" key={k}>{t(k)}</th>)}</tr></thead>
      <tbody>{rows.map(row => <tr key={row.id} data-selected={selected.includes(row.id) || undefined}>
        <td><input type="checkbox" checked={selected.includes(row.id)} disabled={!actionable(row.status)} aria-label={t('select', { id: row.id })} onChange={() => toggle(row.id)} /></td>
        <td><button type="button" className="dlq-link" onClick={() => void openDetail(row.id)}>{row.messageId || row.id}</button></td>
        <td>{row.dlq}</td><td>{row.sourceQueue}</td><td>{row.type || '—'}</td>
        <td><Badge tone={tone(row.status)}>{statusLabel(row.status)}</Badge></td>
        <td className="dlq-muted">{autoRedrive(row)}</td>
        <td className="dlq-nowrap">{formatDateTime(row.parkedAt)}</td>
        <td><div className="dlq-row-actions"><Button size="sm" variant="secondary" disabled={!actionable(row.status)} onClick={() => setAction({ kind: 'redrive', ids: [row.id] })}>{t('redrive')}</Button><Button size="sm" variant="danger" disabled={!actionable(row.status)} onClick={() => setAction({ kind: 'discard', ids: [row.id] })}>{t('discard')}</Button></div></td>
      </tr>)}</tbody></table>
      </div>
      {!busy && !rows.length && <p className="dlq-empty">{t('empty')}</p>}
    </Card>
    {cursor && <Button variant="secondary" disabled={busy} onClick={() => void more()}>{t('loadMore')}</Button>}
    {results.length > 0 && <Card className="dlq-card"><section aria-live="polite"><h2 className="dlq-card__title">{t('results')}</h2><ul className="dlq-list">{results.map(r => <li key={r.id}>{r.id}: {resultText(r)}</li>)}</ul></section></Card>}
    {job && <Card className="dlq-card"><section aria-live="polite"><h2 className="dlq-card__title">{t('job')}</h2><p>{t('matched', { count: job.matched })}</p><p>{job.status} · {t('progress', { done: job.done, matched: job.matched, failed: job.failed })}</p>{retrying && <p className="dlq-warn">{t('retrying')}</p>}<Button variant="secondary" onClick={() => { setJob(null); setRetrying(false); }}>{t('close')}</Button></section></Card>}
    <Drawer title={t('detail')} open={!!detail} onOpenChange={open => { if (!open) setDetail(null); }}>{detail && <div className="dlq-detail">
      <p><Badge tone={tone(detail.status)}>{statusLabel(detail.status)}</Badge></p>
      <p>{t('autoRedrive')}: {autoRedrive(detail)}</p>
      <p>{t('reason')}: {detail.deathReason || '—'}</p>
      <p>{t('lastError')}: {detail.lastError || '—'}</p>
      <h3>{t('payload')}</h3><pre>{detail.payload == null ? detail.payloadRaw || '—' : JSON.stringify(detail.payload, null, 2)}</pre>
      <h3>{t('headers')}</h3><pre>{JSON.stringify(detail.headers ?? {}, null, 2)}</pre>
      <h3>{t('history')}</h3><ul className="dlq-list">{(detail.history ?? []).map((h, i) => <li key={i}>{h.action} · {h.actorId === 'system:auto-redrive' ? t('automatic') : h.actorName || h.actorId} · {formatDateTime(h.at)} {h.note && `· ${h.note}`}</li>)}</ul>
      <div className="dlq-row-actions"><Button disabled={!actionable(detail.status)} onClick={() => setAction({ kind: 'redrive', ids: [detail.id] })}>{t('redrive')}</Button><Button variant="danger" disabled={!actionable(detail.status)} onClick={() => setAction({ kind: 'discard', ids: [detail.id] })}>{t('discard')}</Button></div>
    </div>}</Drawer>
    <Dialog title={t('confirm')} open={!!action} onOpenChange={open => { if (!open) setAction(null); }} footer={<><Button variant="secondary" onClick={() => setAction(null)}>{t('cancel')}</Button><Button disabled={busy} onClick={() => void run()}>{t('confirm')}</Button></>}>{action && <>
      <p><strong>{t(action.kind === 'bulk' ? 'bulk' : action.kind)}</strong></p>
      <p>{action.kind === 'bulk' ? t('confirmBulk') : t('confirmItems', { count: action.ids.length })}</p>
      {action.kind === 'bulk' && <><dl className="dlq-dl">{(['dlq', 'sourceQueue', 'type', 'from', 'to'] as const).map(key => <div key={key}><dt>{t(key === 'dlq' ? 'queue' : key)}</dt><dd>{action.filter[key] ? (key === 'from' || key === 'to' ? formatDateTime(action.filter[key]!) : action.filter[key]) : t('all')}</dd></div>)}</dl>{queueStats && <p>{t('queueContext', { count: queueStats.parked, exhausted: queueStats.exhausted })}</p>}</>}
      {action.kind === 'discard' && <label className="dtx-field"><span className="dtx-field__label">{t('note')}</span><textarea className="dtx-input dlq-note" value={note} onChange={e => setNote(e.target.value)} /></label>}
    </>}</Dialog>
  </div>;
}
