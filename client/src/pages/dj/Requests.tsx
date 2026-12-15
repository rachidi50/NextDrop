import { useDeferredValue, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Cover, Field, Loading, PageHead, Pager, Problem, Status, Table, Tabs } from '@/components/ui';
import { dateTime, dh, num } from '@/lib/format';
import { useLoad, useTitle } from '@/lib/hooks';

export default function Requests() {
  const { t } = useTranslation(), [status, setStatus] = useState(''), [q, setQ] = useState(''), [page, setPage] = useState(1), dq = useDeferredValue(q);
  const { data, error, reload } = useLoad(`/dj/requests?page=${page}${status ? `&status=${status}` : ''}${dq ? `&q=${encodeURIComponent(dq)}` : ''}`);
  useTitle(t('n.requests'));
  return <><PageHead title={t('n.requests')} sub={data && num(data.total)} /><div className="mb-5 flex flex-wrap items-end gap-4"><Field label={t('a.search')} type="search" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} className="w-full sm:w-72" /><Tabs label={t('w.status')} value={status} onChange={(v) => { setStatus(v); setPage(1); }} items={['', 'pending', 'accepted', 'up_next', 'played', 'declined'].map((s) => ({ value: s, label: t(s ? `st.${s}` : 'a.all') }))} /></div>
    {!data ? error ? <Problem text={error} retry={reload} /> : <Loading /> : <><Table rows={data.items as any[]} id={(r) => r.id} empty={t('err.NOT_FOUND')} cols={[
      { head: t('m.requests'), cell: (r) => <div className="flex items-center gap-3"><Cover src={r.track.artwork} title={r.track.title} className="size-11" /><div className="min-w-0"><p className="max-w-52 truncate font-medium sm:max-w-xs" dir="auto">{r.track.title}</p><p className="max-w-52 truncate text-sm text-dim">{r.track.artist}</p></div></div> },
      { head: t('q.event'), cell: (r) => <><p>{r.event}</p><p className="text-sm text-dim">{dateTime(r.createdAt)}</p></>, hide: true }, { head: t('v.vote'), cell: (r) => num(r.votes), end: true, hide: true }, { head: t('m.tips'), cell: (r) => (r.tipTotal ? <b>{dh(r.tipTotal)}</b> : <span className="text-dim">{t('v.free')}</span>), end: true }, { head: t('w.status'), cell: (r) => <Status s={r.status} /> }]} /><Pager page={data.page} pages={data.pages} onPage={setPage} /></>}</>;
}
