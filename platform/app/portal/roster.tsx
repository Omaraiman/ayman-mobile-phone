import { useCallback, useEffect, useRef, useState } from 'react';
import { lessons, type LessonId } from '../../lib/lesson-catalog';
import { api, errorText, number, type Account, type Card, type Legacy } from './api';

function AccessCards({ cards, close }: { cards: Card[]; close: () => void }) {
  return <section className="access-cards panel" aria-labelledby="cards-title">
    <div className="row"><div><h3 id="cards-title">بطاقات الدخول</h3><p>اطبع البطاقات الآن. يظهر الرمز عند إصداره فقط.</p></div>
      <div className="tools"><button className="action primary" onClick={() => window.print()}>طباعة البطاقات</button><button className="action" onClick={close}>إخفاء البطاقات</button></div></div>
    <div className="credentials">{cards.map(card => <article key={card.id}><strong>{card.name}</strong><dl><dt>اسم الدخول</dt><dd><bdi>{card.username}</bdi></dd><dt>رمز الدخول</dt><dd><bdi>{card.code}</bdi></dd></dl><small dir="ltr">{window.location.origin}</small></article>)}</div>
  </section>;
}

function LegacyLinks({ records, accounts, link, busy }: { records: Legacy[]; accounts: Account[]; link: (accountId: string, studentId: string) => void; busy: boolean }) {
  const [record, setRecord] = useState('');
  const [account, setAccount] = useState('');
  const active = accounts.filter(item => !item.archived);
  if (!records.length) return null;
  return <details className="panel legacy"><summary>ربط سجلات الدرس السابقة <span>({number(records.length)})</span></summary>
    <p>اختر السجل القديم والحساب الذي يخص الطالب، ثم راجع الاختيار قبل الربط.</p>
    <form className="legacy-form" onSubmit={e => {
      e.preventDefault();
      const source = records.find(item => item.id === record);
      const dest = active.find(item => item.id === account);
      if (source && dest && window.confirm('ربط سجل «' + source.name + '» بحساب «' + dest.name + '» (' + dest.username + ')؟')) link(account, record);
    }}>
      <label>السجل السابق<select value={record} required onChange={e => setRecord(e.target.value)}><option value="">اختر السجل</option>{records.map(item => <option key={item.id} value={item.id}>{item.name} · {item.group_label || 'بلا شعبة'} · {number(item.attempt_count)} محاولة · {item.id.slice(-6)}</option>)}</select></label>
      <label>حساب الطالب<select value={account} required onChange={e => setAccount(e.target.value)}><option value="">اختر الحساب</option>{active.map(item => <option key={item.id} value={item.id}>{item.name} · {item.username}</option>)}</select></label>
      <button className="action" disabled={busy || !record || !account} type="submit">ربط السجل</button>
    </form></details>;
}

export function Roster({ lesson }: { lesson: LessonId }) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [legacy, setLegacy] = useState<Legacy[]>([]);
  const [ready, setReady] = useState(false);
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [names, setNames] = useState('');
  const provision = useRef({names: '', requestId: ''});
  const [cards, setCards] = useState<Card[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const data = await api<{accounts: Account[]; legacy: Legacy[]}>('portal/accounts?lessonId=' + lesson, undefined, signal);
    setAccounts(data.accounts); setLegacy(data.legacy); setReady(true);
  }, [lesson]);
  useEffect(() => {
    const controller = new AbortController();
    const load = () => { void refresh(controller.signal).catch(err => { if (!controller.signal.aborted) setError(errorText(err)); }); };
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(); }, 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [refresh]);
  async function act(job: () => Promise<void>, msg: string) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await job(); setNotice(msg); await refresh(); }
    catch (err) { setError(errorText(err)); }
    finally { setBusy(false); }
  }
  const add = () => act(async () => {
    const list = names.split(/\r?\n/).map(cell => cell.trim()).filter(Boolean);
    if (!list.length) throw new Error('اكتب اسم طالب واحد على الأقل.');
    if (list.length > 50 || list.some(name => name.length < 2 || name.length > 100)) throw new Error('أدخل حتى ٥٠ اسمًا في الدفعة، من حرفين إلى ١٠٠ حرف لكل اسم.');
    const key = JSON.stringify(list);
    if (provision.current.names !== key) provision.current = {names: key, requestId: crypto.randomUUID()};
    const data = await api<{cards: Card[]}>('portal/accounts', { names: list, requestId: provision.current.requestId });
    provision.current = {names: '', requestId: ''};
    setCards(data.cards); setNames('');
  }, 'تم إنشاء الحسابات. بطاقات الدخول جاهزة للطباعة.');
  const reset = (account: Account) => {
    if (!window.confirm('إصدار رمز جديد للطالب «' + account.name + '»؟ سيتوقف الرمز القديم.')) return;
    void act(async () => { const data = await api<{cards: Card[]}>('portal/accounts/' + account.id + '/reset', {}); setCards(data.cards); }, 'تم إصدار رمز جديد.');
  };
  const archive = (account: Account) => {
    if (!account.archived && !window.confirm('أرشفة حساب «' + account.name + '»؟ ستبقى درجاته محفوظة.')) return;
    void act(async () => {
      await api('portal/accounts/' + account.id + '/archive', { archived: !account.archived });
      setCards(current => current.filter(card => card.id !== account.id));
    }, account.archived ? 'تمت إعادة الحساب إلى الفصل.' : 'تمت أرشفة الحساب.');
  };
  const link = (accountId: string, studentId: string) => {
    void act(async () => { await api('portal/accounts/' + accountId + '/link', {studentId}); }, 'تم ربط السجل بالحساب.');
  };
  const active = accounts.filter(item => !item.archived);
  const submitted = active.filter(item => item.attemptCount > 0);
  const visible = accounts.filter(item => (showArchived ? item.archived : !item.archived) && (item.name + ' ' + item.username).includes(query.trim()));
  return <>
    <div className="stats" aria-label="إحصاءات الدرس">{[
      ['طلاب الفصل', active.length], ['سلّموا الاختبار', submitted.length], ['بانتظار التسليم', active.length - submitted.length],
    ].map(([label, value]) => <div key={label}><span>{label}</span><b>{ready ? number(Number(value)) : '…'}</b></div>)}</div>
    <section className="panel add-accounts"><div><p className="overline">إدارة الحسابات</p><h3>أضف طلابًا إلى الفصل</h3><p>اكتب اسمًا واحدًا في كل سطر، أو الصق حتى ٥٠ اسمًا دفعة واحدة.</p></div>
      <form onSubmit={e => { e.preventDefault(); void add(); }}><label>أسماء الطلاب<textarea rows={3} value={names} onChange={e => setNames(e.target.value)} placeholder="اكتب أسماء الطلاب هنا" required/></label>
      <button className="action primary" type="submit" disabled={busy || !names.trim()}>إنشاء بطاقات الدخول</button></form>
    </section>
    {error && <p className="feedback" role="alert">{error}</p>}{notice && <p role="status" className="success">{notice}</p>}
    {cards.length > 0 && <AccessCards cards={cards} close={() => setCards([])}/>}
    <section className="panel roster"><div className="row"><div><p className="overline">{lessons[lesson].title}</p><h3>سجل الطلاب</h3></div>
      <div className="tools"><button className="action" disabled={busy} onClick={() => void act(async () => {}, 'تم تحديث السجل.')}>تحديث</button><a className="action" href={'/reports?lessonId=' + lesson}>تفاصيل المحاولات والتقارير ←</a></div></div>
      <div className="filters"><label>ابحث عن طالب<input type="search" placeholder="الاسم أو اسم الدخول" value={query} onChange={e => setQuery(e.target.value)}/></label>
        <label>الحسابات المعروضة<select value={showArchived ? 'archived' : 'active'} onChange={e => setShowArchived(e.target.value === 'archived')}><option value="active">طلاب الفصل</option><option value="archived">الأرشيف</option></select></label></div>
      {visible.length > 0 ? <div className="roster-list">{visible.map(item => <article key={item.id}>
        <div className="account-name"><b>{item.name}</b><small dir="ltr">{item.username}</small></div>
        <div className="account-score"><b>{item.latestScore == null ? (item.started ? 'بدأ الدرس' : 'بانتظار التسليم') : number(item.latestScore) + ' / ٢٠'}</b><small>{number(item.attemptCount)} محاولة</small></div>
        <div className="row-actions">{!item.archived && <button className="text-action" disabled={busy} onClick={() => reset(item)}>تجديد الرمز</button>}<button className="text-action" disabled={busy} onClick={() => archive(item)}>{item.archived ? 'إعادة إلى الفصل' : 'أرشفة'}</button></div>
      </article>)}</div> : <p className="empty">{!ready ? 'جارٍ تحميل السجل…' : query ? 'لا يوجد طالب يطابق البحث.' : showArchived ? 'الأرشيف فارغ.' : 'سيظهر طلاب الفصل هنا عند إضافة أسمائهم.'}</p>}
    </section>
    <LegacyLinks accounts={accounts} records={legacy} link={link} busy={busy}/>
  </>;
}
