import { Copy, ExternalLink, MonitorPlay, Pencil, Play, Plus, QrCode, Trash2, CopyPlus } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { btn, Button, Confirm, Cover, Empty, Field, Loading, Modal, PageHead, Problem, Select, Status } from '@/components/ui';
import { errText, post, send, uploadFile } from '@/lib/api';
import { CITIES } from '@/lib/cities';
import { dateTime, dh, num, toLocalInput } from '@/lib/format';
import { useAction, useLoad, useTitle } from '@/lib/hooks';
import { useApp } from '@/lib/store';

export default function Events() {
  const { t } = useTranslation(), nav = useNavigate(), { data, error, reload } = useLoad('/dj/events'), { busy, run } = useAction(), toast = useApp((s) => s.toast), [edit, setEdit] = useState<any>(null), [del, setDel] = useState<any>(null);
  useTitle(t('n.events'));
  const copy = async (url: string) => { try { await navigator.clipboard.writeText(url); } catch { const a = document.createElement('textarea'); a.value = url; document.body.append(a); a.select(); document.execCommand('copy'); a.remove(); } toast(t('a.copied')); };
  const tool = 'grid size-11 place-items-center rounded-full text-mute transition hover:bg-white/10 hover:text-white [&_svg]:size-5';
  return (
    <><PageHead title={t('n.events')} sub={data?.quota.max != null ? String(t('e.quota', data.quota)) : undefined}><Button onClick={() => setEdit({})}><Plus className="size-5" />{t('e.new')}</Button></PageHead>
      {!data ? error ? <Problem text={error} retry={reload} /> : <Loading /> : !data.items.length ? <Empty title={t('e.empty')}><p className="mb-5">{t('e.emptyD')}</p><Button onClick={() => setEdit({})}>{t('e.new')}</Button></Empty> : (
        <ul className="divide-y divide-line border-y border-line">{data.items.map((e: any) => { const path = new URL(e.url).pathname; return (
          <li key={e.id} className="flex flex-wrap items-center gap-x-5 gap-y-3 py-5"><Cover src={e.coverUrl} title={e.name} className="h-16 w-24" /><div className="min-w-0 flex-1 basis-52"><h2 className="truncate text-xl">{e.name}</h2><p className="text-sm text-mute">{e.venue}, {e.city}</p><p className="text-sm text-dim">{dateTime(e.startsAt)}</p></div>
            <div className="min-w-28"><Status s={e.status} />{e.status !== 'scheduled' && <p className="num mt-1 text-sm text-mute">{e.stats.net != null && `${dh(e.stats.net)}, `}{num(e.stats.requests)} {t('m.requests').toLowerCase()}</p>}</div>
            <div className="flex flex-wrap items-center gap-0.5">{e.status === 'live' && <Link to="/app/live" className={btn('tip', 'sm')}>{t('e.open')}</Link>}{e.status === 'scheduled' && <Button size="sm" busy={busy === `s${e.id}`} onClick={() => run(async () => { await post(`/dj/events/${e.id}/start`); nav('/app/live'); }, { key: `s${e.id}` })}><Play className="size-4 fill-current" />{t('e.start!')}</Button>}
              <Link to={`/app/qr?event=${e.id}`} className={tool} aria-label={t('n.qr')} title={t('n.qr')}><QrCode /></Link>{e.status !== 'ended' && <><button type="button" className={tool} aria-label={t('a.copy')} title={t('a.copy')} onClick={() => copy(e.url)}><Copy /></button><a href={path} target="_blank" rel="noreferrer" className={tool} aria-label={t('e.guest')} title={t('e.guest')}><ExternalLink /></a><a href={path.replace('/event/', '/screen/')} target="_blank" rel="noreferrer" className={tool} aria-label={t('e.screen')} title={t('e.screen')}><MonitorPlay /></a><button type="button" className={tool} aria-label={t('a.edit')} title={t('a.edit')} onClick={() => setEdit(e)}><Pencil /></button></>}
              <button type="button" className={tool} aria-label={t('e.dup')} title={t('e.dup')} onClick={() => run(async () => { await post(`/dj/events/${e.id}/duplicate`); await reload(); }, { ok: t('e.dupOk') })}><CopyPlus /></button>{e.status !== 'live' && !e.stats.tips && <button type="button" className={tool} aria-label={t('a.delete')} title={t('a.delete')} onClick={() => setDel(e)}><Trash2 /></button>}</div></li>); })}</ul>)}
      {edit && <Editor event={edit} onClose={() => { setEdit(null); void reload(); }} onSaved={() => { setEdit(null); void reload(); toast(t('a.saved')); }} />}
      <Confirm open={!!del} onClose={() => setDel(null)} danger title={t('e.delT')} body={<><p className="text-white">{del?.name}</p><p>{t('e.delD')}</p></>} yes={t('a.delete')} onYes={() => run(async () => { await send('DELETE', `/dj/events/${del.id}`); setDel(null); await reload(); })} /></>
  );
}
function Editor({ event: e, onClose, onSaved }: { event: any; onClose(): void; onSaved(): void }) {
  const { t } = useTranslation(), me = useApp((s) => s.me)!, [busy, setBusy] = useState(false), [err, setErr] = useState<string | null>(null), [file, setFile] = useState<File | null>(null), savedId = useRef<string | undefined>(e.id); // kept when only the cover fails, so saving again does not create a second event
  const soon = () => { const d = new Date(); d.setDate(d.getDate() + 1); return `${toLocalInput(d).slice(0, 10)}T22:00`; };
  const submit = async (ev: FormEvent<HTMLFormElement>) => {
    ev.preventDefault(); setBusy(true); setErr(null);
    const b = Object.fromEntries([...new FormData(ev.currentTarget)].filter(([k]) => k !== 'cover'));
    try { const saved = savedId.current ? await send('PATCH', `/dj/events/${savedId.current}`, b) : await post('/dj/events', b); savedId.current = saved.id; if (file) await uploadFile(`/dj/images/cover?eventId=${saved.id}`, file); onSaved(); } catch (x) { setErr(errText(x)); setBusy(false); }
  };
  return <Modal open onClose={onClose} title={t(e.id ? 'e.editT' : 'e.new')}><form onSubmit={submit} className="space-y-4"><Field label={t('e.name')} name="name" required minLength={2} maxLength={80} defaultValue={e.name} /><div className="grid grid-cols-1 gap-4 sm:grid-cols-2"><Field label={t('e.venue')} name="venue" required minLength={2} maxLength={80} defaultValue={e.venue} /><Select label={t('e.city')} name="city" defaultValue={e.city ?? me.dj!.city}>{CITIES.map((c) => <option key={c}>{c}</option>)}</Select><Field label={t('e.start')} name="startsAt" type="datetime-local" required hint={t('e.tz')} defaultValue={e.startsAt ? toLocalInput(e.startsAt) : soon()} /><Field label={t('e.end')} name="endsAt" type="datetime-local" defaultValue={e.endsAt ? toLocalInput(e.endsAt) : ''} /></div>{me.plan!.features.covers ? <Field label={t('e.cover')} name="cover" type="file" accept="image/jpeg,image/png,image/webp" className="[&_input]:py-2.5 [&_input]:text-sm" onChange={(x) => setFile(x.target.files?.[0] ?? null)} /> : <p className="text-sm text-dim">{t('e.coverLocked')}</p>}{err && <p role="alert" className="rounded-xl bg-bad/15 p-3 text-bad">{err}</p>}<div className="flex justify-end gap-3 pt-2"><Button variant="quiet" onClick={onClose}>{t('a.cancel')}</Button><Button type="submit" busy={busy}>{t('a.save')}</Button></div></form></Modal>;
}
