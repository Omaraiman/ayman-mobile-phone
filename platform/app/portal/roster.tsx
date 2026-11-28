import { useCallback, useEffect, useRef, useState } from 'react';
import type { LessonId } from '../../lib/lesson-catalog';
import { api, errorText, number, type Account, type Card, type Legacy } from './api';
import { LessonSelect } from './lesson-select';

type RosterData = { accounts: Account[]; legacy: Legacy[] };
type LessonProps = { lesson: LessonId; chooseLesson: (id: LessonId) => void };

function AccessCards({ cards, close }: { cards: Card[]; close: () => void }) {
  return <section className="access-cards panel" aria-labelledby="cards-title">
    <div className="row"><div><h3 id="cards-title">بطاقات الدخول</h3><p>اطبع البطاقات قبل إغلاقها. يظهر الرمز عند إصداره فقط.</p></div>
      <div className="tools"><button className="action primary" onClick={() => window.print()}>طباعة البطاقات</button>
        <button className="action" onClick={close}>إخفاء البطاقات</button></div>
    </div>
    <div className="credentials">{cards.map(card => <article key={card.id}>
      <strong>{card.name}</strong><dl><dt>اسم الدخول</dt><dd><bdi>{card.username}</bdi></dd><dt>رمز الدخول</dt><dd><bdi>{card.code}</bdi></dd></dl>
      <small dir="ltr">{window.location.origin}</small>
    </article>)}</div>
  </section>;
}

function LegacyLinks({ records, accounts, link, busy, lesson, chooseLesson }: LessonProps & {
  records: Legacy[]; accounts: Account[]; link: (accountId: string, studentId: string) => void; busy: boolean;
}) {
  const [record, setRecord] = useState('');
  const [account, setAccount] = useState('');
  return <details className="panel legacy">
    <summary>ربط سجلات الدروس السابقة</summary>
    <p>لو كان الطالب سلّم اختبارًا قبل استخدام الحسابات، اربط نتيجته القديمة بحسابه الحالي.</p>
    <div className="legacy-picker"><LessonSelect label="الدرس القديم" lesson={lesson} disabled={busy} onChange={id => {
      setRecord('');
      chooseLesson(id);
    }}/></div>
    {!records.length ? <p className="empty">لا توجد سجلات غير مرتبطة لهذا الدرس.</p> :
      <form className="legacy-form" onSubmit={event => {
        event.preventDefault();
        const source = records.find(item => item.id === record);
        const destination = accounts.find(item => item.id === account);
        if (source && destination && window.confirm('ربط سجل «' + source.name + '» بحساب «' + destination.name + '» (' + destination.username + ')؟')) {
          link(account, record);
          setRecord('');
        }
      }}>
        <label>السجل السابق<select value={record} required onChange={event => setRecord(event.target.value)}>
          <option value="">اختر السجل</option>
          {records.map(item => <option key={item.id} value={item.id}>{item.name} · {item.group_label || 'بلا شعبة'} · {number(item.attempt_count)} محاولة · {item.id.slice(-6)}</option>)}
        </select></label>
        <label>حساب الطالب<select value={account} required onChange={event => setAccount(event.target.value)}>
          <option value="">اختر الحساب</option>
          {accounts.map(item => <option key={item.id} value={item.id}>{item.name} · {item.username}</option>)}
        </select></label>
        <button className="action" disabled={busy || !record || !account} type="submit">ربط السجل</button>
      </form>}
  </details>;
}

function AccountName({ account }: { account: Account }) {
  return <div className="account-name"><b>{account.name}</b><small dir="ltr">{account.username}</small></div>;
}

function Search({ query, setQuery }: { query: string; setQuery: (query: string) => void }) {
  return <label>ابحث عن طالب
    <input type="search" placeholder="الاسم أو اسم الدخول" value={query} onChange={event => setQuery(event.target.value)}/>
  </label>;
}

function LessonResults({ lesson, chooseLesson, accounts, ready, query, setQuery }: LessonProps & {
  accounts: Account[]; ready: boolean; query: string; setQuery: (query: string) => void;
}) {
  const active = accounts.filter(item => !item.archived);
  const submitted = active.filter(item => item.attemptCount > 0).length;
  const visible = active.filter(item => (item.name + ' ' + item.username).includes(query.trim()));
  return <section aria-labelledby="results-title" className="section-work">
    <div className="row section-head">
      <div><h2 id="results-title">نتائج الاختبار</h2><p>اختر الدرس لعرض الطلاب الذين سلّموا ودرجاتهم.</p></div>
      <LessonSelect label="نتائج الدرس" lesson={lesson} onChange={chooseLesson}/>
    </div>
    <dl className="stats" aria-label="إحصاءات الدرس">{[
      ['طلاب الفصل', active.length], ['سلّموا الاختبار', submitted], ['لم يسلّموا', active.length - submitted],
    ].map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{ready ? number(Number(value)) : '—'}</dd></div>)}</dl>
    <div className="panel result-list">
      <div className="row list-heading">
        <h3>درجات الطلاب</h3>
        <a className="action" href={'/reports?lessonId=' + lesson}>التقارير والتنزيل <span aria-hidden="true">←</span></a>
      </div>
      <div className="filters"><Search query={query} setQuery={setQuery}/></div>
      {visible.length > 0 ? <div className="roster-list">{visible.map(item => <article key={item.id}>
        <AccountName account={item}/>
        <div className="account-score">
          <b className={'status ' + (item.latestScore == null ? 'neutral' : item.latestScore >= 16 ? 'done' : 'working')}>
            {item.latestScore == null ? 'لم يسلّم' : number(item.latestScore) + ' من ٢٠'}
          </b>
          <small>{number(item.attemptCount)} محاولة</small>
        </div>
      </article>)}</div> : <p className="empty">{!ready ? 'جارٍ تحميل النتائج…' : query ? 'لا يوجد طالب يطابق البحث.' : 'أضف الطلاب من قسم الطلاب لعرض نتائجهم هنا.'}</p>}
    </div>
  </section>;
}

export function Classroom({ lesson, chooseLesson, section }: LessonProps & { section: 'results' | 'students' }) {
  const [data, setData] = useState<(RosterData & { lesson: LessonId }) | null>(null);
  const [query, setQuery] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [adding, setAdding] = useState(false);
  const [names, setNames] = useState('');
  const namesField = useRef<HTMLTextAreaElement>(null);
  const provision = useRef({ names: '', requestId: '' });
  const [cards, setCards] = useState<Card[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [shareLink, setShareLink] = useState('');

  const refresh = useCallback(async (signal?: AbortSignal) => {
    const result = await api<RosterData>('portal/accounts?lessonId=' + lesson, undefined, signal);
    if (signal?.aborted) return;
    setData({ ...result, lesson });
    setLoadError('');
  }, [lesson]);

  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      void refresh(controller.signal).catch(err => {
        if (!controller.signal.aborted) setLoadError(errorText(err));
      });
    };
    load();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible' && section === 'results') load(); }, 30000);
    return () => { controller.abort(); clearInterval(timer); };
  }, [refresh, section]);

  useEffect(() => {
    if (adding) namesField.current?.focus();
  }, [adding]);

  async function act(job: () => Promise<void>, message: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await job();
      setNotice(message);
      await refresh().catch(err => setLoadError(errorText(err)));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function add() {
    return act(async () => {
      const list = names.split(/\r?\n/).map(name => name.trim()).filter(Boolean);
      if (!list.length) throw new Error('اكتب اسم طالب واحد على الأقل.');
      if (list.length > 50 || list.some(name => name.length < 2 || name.length > 100)) {
        throw new Error('أدخل حتى ٥٠ اسمًا في الدفعة، من حرفين إلى ١٠٠ حرف لكل اسم.');
      }
      const key = JSON.stringify(list);
      if (provision.current.names !== key) provision.current = { names: key, requestId: crypto.randomUUID() };
      const result = await api<{ cards: Card[] }>('portal/accounts', { names: list, requestId: provision.current.requestId });
      provision.current = { names: '', requestId: '' };
      setCards(result.cards);
      setNames('');
      setAdding(false);
    }, 'تم إنشاء الحسابات. بطاقات الدخول جاهزة للطباعة.');
  }

  function reset(account: Account) {
    if (!window.confirm('إصدار رمز جديد للطالب «' + account.name + '»؟ سيتوقف الرمز القديم.')) return;
    void act(async () => {
      const result = await api<{ cards: Card[] }>('portal/accounts/' + account.id + '/reset', {});
      setCards(result.cards);
    }, 'تم إصدار رمز جديد.');
  }

  function archive(account: Account) {
    if (!account.archived && !window.confirm('أرشفة حساب «' + account.name + '»؟ ستبقى درجاته محفوظة.')) return;
    void act(async () => {
      await api('portal/accounts/' + account.id + '/archive', { archived: !account.archived });
      setCards(current => current.filter(card => card.id !== account.id));
    }, account.archived ? 'تمت إعادة الحساب إلى الفصل.' : 'تمت أرشفة الحساب.');
  }

  async function copyLink() {
    const link = location.origin + '/';
    try {
      await navigator.clipboard.writeText(link);
      setShareLink('');
      setNotice('تم نسخ رابط دخول الطلاب.');
    } catch {
      setShareLink(link);
    }
  }

  const ready = data?.lesson === lesson;
  const accounts = data && (ready || section === 'students') ? data.accounts : [];
  const visible = accounts.filter(item => item.archived === showArchived && (item.name + ' ' + item.username).includes(query.trim()));
  const loadingNotice = loadError && <p className="feedback" role="alert">{loadError}
    <button className="text-action" onClick={() => void refresh().catch(err => setLoadError(errorText(err)))}>إعادة المحاولة</button>
  </p>;

  if (section === 'results') return <>
    {loadingNotice}
    <LessonResults lesson={lesson} chooseLesson={chooseLesson} accounts={accounts} ready={ready} query={query} setQuery={setQuery}/>
  </>;

  return <>
    <div className="row section-head">
      <div><h2>حسابات الطلاب</h2><p>أضف طالبًا أو جدّد بطاقة الدخول من هنا.</p></div>
      <div className="tools">
        <button className="action primary" type="button" aria-expanded={adding} aria-controls="add-students"
          onClick={() => setAdding(open => !open)}>{adding ? 'إغلاق الإضافة' : 'إضافة طلاب'}</button>
        <button className="action" type="button" onClick={() => void copyLink()}>نسخ رابط الدخول</button>
      </div>
    </div>
    {shareLink && <label className="legacy-picker">رابط دخول الطلاب
      <input dir="ltr" readOnly value={shareLink} onFocus={event => event.currentTarget.select()}/>
    </label>}
    <section className="panel add-accounts" id="add-students" hidden={!adding} aria-labelledby="add-title">
      <h3 id="add-title">طلاب جدد</h3>
      <form onSubmit={event => { event.preventDefault(); void add(); }}>
        <label>أسماء الطلاب<textarea ref={namesField} rows={4} value={names} onChange={event => setNames(event.target.value)}
          placeholder="اكتب اسمًا واحدًا في كل سطر" aria-describedby="names-hint" required/></label>
        <p id="names-hint">يمكنك إضافة حتى ٥٠ اسمًا دفعة واحدة.</p>
        <button className="action primary" type="submit" disabled={busy || !names.trim()}>إنشاء بطاقات الدخول</button>
      </form>
    </section>
    {loadingNotice}
    {error && <p className="feedback" role="alert">{error}</p>}
    {notice && <p role="status" className="success">{notice}</p>}
    {cards.length > 0 && <AccessCards cards={cards} close={() => { setCards([]); setNotice(''); }}/>}
    <section className="panel roster" aria-labelledby="students-list-title">
      <h3 id="students-list-title">قائمة الطلاب</h3>
      <div className="filters">
        <Search query={query} setQuery={setQuery}/>
        <label>الحسابات المعروضة<select value={showArchived ? 'archived' : 'active'}
          onChange={event => setShowArchived(event.target.value === 'archived')}>
          <option value="active">طلاب الفصل</option><option value="archived">الأرشيف</option>
        </select></label>
      </div>
      {visible.length > 0 ? <div className="roster-list">{visible.map(item => <article key={item.id}>
        <AccountName account={item}/>
        <div className="row-actions">
          {!item.archived && <button className="text-action" disabled={busy} onClick={() => reset(item)}>تجديد الرمز</button>}
          <button className="text-action" disabled={busy} onClick={() => archive(item)}>{item.archived ? 'إعادة إلى الفصل' : 'أرشفة'}</button>
        </div>
      </article>)}</div> : <p className="empty">{!data ? 'جارٍ تحميل الحسابات…'
        : query ? 'لا يوجد طالب يطابق البحث.' : showArchived ? 'الأرشيف فارغ.' : 'سيظهر الطلاب هنا بعد إضافة أسمائهم.'}</p>}
    </section>
    <LegacyLinks lesson={lesson} chooseLesson={chooseLesson} accounts={accounts.filter(item => !item.archived)}
      records={ready ? data.legacy : []} busy={busy} link={(accountId, studentId) => {
        void act(async () => { await api('portal/accounts/' + accountId + '/link', { studentId }); }, 'تم ربط السجل بالحساب.');
      }}/>
  </>;
}
