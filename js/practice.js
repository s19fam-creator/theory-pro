// Theory Pro – תרגול לפי נושאים, תרגול חכם, מחברת טעויות ומנוע סשן תרגול עם משוב מיידי
import * as store from './storage.js';
import * as data from './data.js';
import * as ui from './ui.js';
import * as al from './adaptive-learning.js';
import * as game from './gamification.js';

const { esc, icon } = ui;
const COUNTS = [5, 10, 15, 20, 30, 0];       // 0 = ללא הגבלה
let session = null;                          // סשן פעיל בזיכרון (נשמר גם ב-sessionStorage)

try { session = JSON.parse(sessionStorage.getItem('theorypro:session') || 'null'); } catch { session = null; }
const persistSession = () => { try { sessionStorage.setItem('theorypro:session', JSON.stringify(session)); } catch {} };

// ---------- יצירת סשן ----------
export function startSession({ ids, title, mode = 'practice', reasons = null, category = null, unlimited = false, origin = '#/practice' }, navigate) {
  const valid = ids.filter(id => data.getQuestion(id));
  if (!valid.length) { ui.toast('לא נמצאו שאלות מתאימות'); return; }
  session = { id: Date.now(), title, mode, category, origin, unlimited, queue: valid, reasons, index: 0, results: [], requeued: [], startedAt: Date.now(), answered: null, order: {} };
  persistSession();
  store.set('lastSession', { title, mode, category, at: Date.now(), href: origin });
  navigate('#/session', { force: true });
}

export function filterQuestions({ category = null, sub = null, onlyNew = false, onlyMistakes = false, onlyImages = false }) {
  const progress = store.get('progress');
  return data.pool().filter(q => {
    if (category && q.category !== category) return false;
    if (sub && !matchesSub(q, sub)) return false;
    const p = progress[q.id];
    if (onlyNew && p && p.attempts) return false;
    if (onlyMistakes && !al.isActiveMistake(p)) return false;
    if (onlyImages && !q.imageUrl) return false;
    return true;
  });
}

// תת-נושאים: בתמרורים – חלקי לוח התמרורים הרשמי (לפי התמרור המקושר לשאלה); בשאר הנושאים – תיוג אוטומטי לפי מילות מפתח
const isSignsCat = c => c && c.id === 'signs' && data.signParts().length;
export const subtopics = c => (isSignsCat(c) ? data.signParts().map(p => p.title) : c.subcategories);
function matchesSub(q, sub) {
  const part = q.category === 'תמרורים' && data.signParts().find(p => p.title === sub);
  if (part) return data.questionSignParts(q.id).includes(part.part);
  return q.tags.includes(sub) || q.subcategory === sub;
}

// ---------- מרכז התרגול ----------
export function renderHub(view) {
  const sum = al.summarize();
  const weak = al.weakCategories(sum);
  const last = store.get('lastSession');
  view.innerHTML = `<div class="view">
    <div class="page-head"><div><h1 tabindex="-1">תרגול</h1><p>משוב מיידי על כל תשובה · שאלות רשמיות בלבד</p></div></div>
    <div class="grid grid-2-lg">
      <a class="card card-link card-accent" style="--accent:var(--primary)" href="#/practice/smart">
        <div class="row"><span class="qa-icon" style="width:40px;height:40px;border-radius:11px;display:grid;place-items:center;background:var(--primary-soft);color:var(--primary-strong)">${icon('sparkles')}</span>
        <div class="grow"><h2 style="margin:0">תרגול חכם</h2><p class="small muted" style="margin:0">תמהיל אישי: טעויות, שאלות חדשות, נושאים חלשים ורענון</p></div>${icon('chevron-left')}</div>
      </a>
      <a class="card card-link card-accent" style="--accent:var(--error)" href="#/mistakes">
        <div class="row"><span class="qa-icon" style="width:40px;height:40px;border-radius:11px;display:grid;place-items:center;background:var(--error-soft);color:var(--error)">${icon('notebook-pen')}</span>
        <div class="grow"><h2 style="margin:0">מחברת טעויות</h2><p class="small muted" style="margin:0">${sum.activeMistakes} טעויות פעילות · ${sum.due} שאלות לחזרה</p></div>${icon('chevron-left')}</div>
      </a>
    </div>
    ${last ? `<div class="banner info section">${icon('history')}<div class="grow"><b>המשך מאיפה שעצרת:</b> ${esc(last.title)}</div><a class="btn btn-sm btn-primary" href="${esc(last.href || '#/practice')}">המשך</a></div>` : ''}
    <section class="section">
      <div class="section-title"><h2>תרגול לפי נושאים</h2></div>
      <div class="grid grid-2-lg">
        ${data.categories().map(c => {
          const s = sum.byCat[c.key] || { total: 0, attempted: 0, attempts: 0, correct: 0 };
          const acc = s.attempts ? Math.round((s.correct / s.attempts) * 100) : null;
          return `<a class="card card-link card-accent" style="--accent:var(--cat-${c.id})" href="#/practice/setup?cat=${encodeURIComponent(c.id)}">
            <div class="row between"><h3 style="margin:0">${esc(c.label)}</h3><span class="badge">${s.total} שאלות</span></div>
            <p class="xs muted" style="margin:4px 0 8px">${esc(isSignsCat(c) ? 'לפי חלקי לוח התמרורים הרשמי' : c.subcategories.join(' · '))}</p>
            ${ui.bar((s.attempted / (s.total || 1)) * 100, `var(--cat-${c.id})`)}
            <div class="row between xs muted" style="margin-top:6px"><span>כיסוי ${ui.pct(s.attempted, s.total)}%</span><span>הצלחה ${acc == null ? '—' : acc + '%'}</span></div>
          </a>`;
        }).join('')}
      </div>
      <a class="btn btn-outline btn-block section" href="#/practice/setup">${icon('shuffle')}תרגול חופשי מכל הנושאים</a>
    </section>
    ${weak[0] && weak[0].accuracy != null ? `<div class="banner warn section">${icon('lightbulb')}<div class="grow">הנושא החלש ביותר כרגע: <b>${esc(data.catLabel(weak[0].key))}</b> (${Math.round(weak[0].accuracy)}% הצלחה)</div><a class="btn btn-sm btn-outline" href="#/practice/setup?cat=${data.category(weak[0].key).id}">לתרגול</a></div>` : ''}
  </div>`;
  ui.refreshIcons(view);
}

// ---------- הגדרת תרגול לפי נושא ----------
export function renderSetup(view, { query, navigate }) {
  const cat = query.cat ? data.category(query.cat) : null;
  const st = { category: cat?.key || null, sub: null, count: 10, onlyNew: false, onlyMistakes: query.filter === 'mistakes', onlyImages: false };
  const draw = () => {
    const c = st.category ? data.category(st.category) : null;
    const available = filterQuestions(st).length;
    view.innerHTML = `<div class="view">
      <div class="page-head"><div><a class="small" href="#/practice">${icon('arrow-right', 'style="width:14px;height:14px"')} חזרה לתרגול</a><h1 tabindex="-1" style="margin-top:6px">${c ? esc(c.label) : 'תרגול חופשי'}</h1><p>בחרו נושא, כמות שאלות ומסננים</p></div></div>
      <div class="card stack">
        <div class="field"><span class="label" id="lbl-cat">נושא</span>
          <div class="chips" role="group" aria-labelledby="lbl-cat">
            <button class="chip" data-cat="" aria-pressed="${!st.category}">כל הנושאים</button>
            ${data.categories().map(x => `<button class="chip" data-cat="${esc(x.key)}" aria-pressed="${st.category === x.key}"><span class="cat-dot" style="--dot:var(--cat-${x.id})"></span>${esc(x.label)}</button>`).join('')}
          </div></div>
        ${c ? `<div class="field"><span class="label" id="lbl-sub">תת-נושא <span class="xs muted">(${isSignsCat(c) ? 'חלקי לוח התמרורים הרשמי, לפי התמרור שבשאלה' : 'סיווג אוטומטי לפי מילות מפתח'})</span></span>
          <div class="chips" role="group" aria-labelledby="lbl-sub">
            <button class="chip" data-sub="" aria-pressed="${!st.sub}">הכל</button>
            ${subtopics(c).map(s => `<button class="chip" data-sub="${esc(s)}" aria-pressed="${st.sub === s}">${esc(s)} <span class="xs">(${filterQuestions({ ...st, sub: s }).length})</span></button>`).join('')}
          </div></div>` : ''}
        <div class="field"><span class="label" id="lbl-count">מספר שאלות</span>
          <div class="segmented" role="group" aria-labelledby="lbl-count">
            ${COUNTS.map(n => `<button data-count="${n}" aria-pressed="${st.count === n}">${n || 'ללא הגבלה'}</button>`).join('')}
          </div></div>
        <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="label">מסננים</legend>
          <label class="check"><input type="checkbox" data-flag="onlyNew" ${st.onlyNew ? 'checked' : ''}> שאלות חדשות בלבד (שטרם נענו)</label>
          <label class="check"><input type="checkbox" data-flag="onlyMistakes" ${st.onlyMistakes ? 'checked' : ''}> טעויות פעילות בלבד</label>
          <label class="check"><input type="checkbox" data-flag="onlyImages" ${st.onlyImages ? 'checked' : ''}> שאלות עם תמונה בלבד</label>
        </fieldset>
        <div class="banner ${available ? 'info' : 'warn'}" aria-live="polite">${icon(available ? 'info' : 'triangle-alert')}<div class="grow">${available ? `${available} שאלות תואמות. ${st.count && st.count < available ? `ייבחרו ${st.count} באקראי.` : ''}` : 'אין שאלות שתואמות למסננים שנבחרו.'}</div></div>
        <button class="btn btn-primary btn-block" id="btn-go" ${available ? '' : 'disabled'}>${icon('play')}התחלת תרגול</button>
      </div>
    </div>`;
    ui.refreshIcons(view);
  };
  view.onclick = e => {
    const t = e.target.closest('[data-cat],[data-sub],[data-count],#btn-go');
    if (!t) return;
    if (t.dataset.cat !== undefined) { st.category = t.dataset.cat || null; st.sub = null; }
    else if (t.dataset.sub !== undefined) st.sub = t.dataset.sub || null;
    else if (t.dataset.count !== undefined) st.count = +t.dataset.count;
    else if (t.id === 'btn-go') {
      const qs = ui.shuffle(filterQuestions(st));
      const ids = (st.count ? qs.slice(0, st.count) : qs).map(q => q.id);
      const c = st.category ? data.category(st.category) : null;
      const title = [c ? c.label : 'תרגול חופשי', st.sub].filter(Boolean).join(' – ');
      startSession({ ids, title, mode: st.onlyMistakes ? 'mistakes' : 'practice', category: st.category, unlimited: !st.count, origin: `#/practice/setup${c ? `?cat=${c.id}` : ''}` }, navigate);
      return;
    }
    draw();
    view.querySelector(`[aria-pressed="true"]`) && t.focus?.();
  };
  view.onchange = e => { const f = e.target.dataset.flag; if (f) { st[f] = e.target.checked; draw(); view.querySelector(`[data-flag="${f}"]`)?.focus(); } };
  draw();
}

// ---------- תרגול חכם ----------
export function renderSmart(view, { navigate }) {
  let n = 20;
  const sum = al.summarize();
  const draw = () => {
    const preview = al.buildSmartSet(n);
    const counts = Object.fromEntries(al.SMART_MIX.map(m => [m.key, preview.filter(p => p.reason === m.key).length]));
    view.innerHTML = `<div class="view">
      <div class="page-head"><div><a class="small" href="#/practice">${icon('arrow-right', 'style="width:14px;height:14px"')} חזרה לתרגול</a><h1 tabindex="-1" style="margin-top:6px">תרגול חכם</h1><p>סט מותאם אישית לפי ההתקדמות שלך – ללא כפילויות</p></div></div>
      <div class="card stack">
        <div class="field"><span class="label" id="lbl-n">גודל הסט</span>
          <div class="segmented" role="group" aria-labelledby="lbl-n">${[10, 20, 30].map(x => `<button data-n="${x}" aria-pressed="${n === x}">${x} שאלות</button>`).join('')}</div></div>
        <div class="table-wrap"><table class="table"><caption class="sr-only">הרכב הסט</caption><thead><tr><th>מקור</th><th class="num">יעד</th><th class="num">בסט זה</th></tr></thead><tbody>
          ${al.SMART_MIX.map(m => `<tr><td>${esc(m.label)}</td><td class="num">${Math.round(m.weight * 100)}%</td><td class="num">${counts[m.key]}</td></tr>`).join('')}
        </tbody></table></div>
        <p class="xs muted">כשאין מספיק שאלות בקבוצה מסוימת (למשל בתחילת הדרך אין טעויות), הסט מושלם מקבוצות אחרות. המשקלים מוצעים לכיול.</p>
        ${sum.attempted === 0 ? `<div class="banner info">${icon('info')}<div class="grow">עדיין לא תרגלת – הסט הראשון יורכב משאלות חדשות ויעזור לאבחן את הנושאים החלשים.</div></div>` : ''}
        <button class="btn btn-primary btn-block" id="btn-go">${icon('sparkles')}התחלת תרגול חכם</button>
      </div>
    </div>`;
    ui.refreshIcons(view);
    view.querySelector('#btn-go').onclick = () => startSession({ ids: preview.map(p => p.id), reasons: Object.fromEntries(preview.map(p => [p.id, p.reason])), title: 'תרגול חכם', mode: 'smart', origin: '#/practice/smart' }, navigate);
  };
  view.onclick = e => { const b = e.target.closest('[data-n]'); if (b) { n = +b.dataset.n; draw(); } };
  draw();
}

// ---------- סשן תרגול (משוב מיידי) ----------
export function renderSession(view, { navigate }) {
  if (!session) { view.innerHTML = `<div class="view">${ui.emptyState('dumbbell', 'אין תרגול פעיל', 'בחרו תרגול כדי להתחיל', '<a class="btn btn-primary" href="#/practice">לתרגול</a>')}</div>`; ui.refreshIcons(view); return; }
  document.body.classList.add('focus-mode');
  const s = session;
  const shuffleOn = store.get('settings').shuffleAnswers !== false;
  let qStart = Date.now();

  const finished = () => s.index >= s.queue.length;

  const draw = () => {
    if (finished()) return drawSummary();
    const qid = s.queue[s.index];
    const q = data.getQuestion(qid);
    if (!s.order[qid]) { s.order[qid] = ui.answerOrder(q, shuffleOn); persistSession(); }
    const p = al.getProgress(qid);
    const level = al.LEVELS[al.statusOf(p)];
    const reason = s.reasons?.[qid];
    const isRepeat = s.requeued.includes(qid) && s.queue.indexOf(qid) < s.index;
    const ans = s.answered;
    const correctCount = s.results.filter(r => r.correct).length;
    view.innerHTML = `
      <div class="exam-bar">
        <button class="btn btn-sm btn-ghost" id="btn-exit" aria-label="סיום התרגול">${icon('x')}סיום</button>
        <b class="small">${esc(s.title)}</b>
        <span style="flex:1"></span>
        <span class="badge">${s.index + 1}${s.unlimited ? '' : ` / ${s.queue.length}`}</span>
        <span class="badge success">${icon('check')}${correctCount}</span>
        <span class="badge error">${icon('x')}${s.results.length - correctCount}</span>
      </div>
      <div class="view" style="max-width:760px">
        ${s.unlimited ? '' : `<div style="margin-bottom:12px">${ui.bar((s.index / s.queue.length) * 100)}</div>`}
        <article class="q-card" aria-labelledby="qtext">
          ${ui.questionMeta(q, `${reason ? `<span class="badge info">${icon('sparkles')}${esc(al.reasonLabel(reason))}</span>` : ''}${isRepeat ? `<span class="badge warn">${icon('rotate-ccw')}חזרה על טעות</span>` : ''}<span class="badge">${icon(level.icon)}${esc(level.label)}</span>`)}
          <h1 class="q-text" id="qtext" tabindex="-1">${esc(q.question)}</h1>
          ${ui.questionImage(q)}
          ${ui.answersHTML(q, s.order[qid], { mode: ans ? 'reveal' : 'pick', selected: ans?.answerId })}
          <div aria-live="assertive">${ans ? `<div class="feedback ${ans.correct ? 'ok' : 'bad'}">${icon(ans.correct ? 'circle-check' : 'circle-x')}<div>${ans.correct ? 'נכון!' : 'לא נכון.'} ${ans.correct ? '' : `התשובה הנכונה: <b>${esc(q.answers.find(a => a.id === q.correctAnswerId).text)}</b>`}${ans.xp ? ` <span class="xp-pill">+${ans.xp} XP</span>` : ''}${!ans.correct && ans.requeued ? '<div class="xs" style="margin-top:4px">השאלה תחזור בהמשך התרגול.</div>' : ''}</div></div>` : ''}</div>
          ${ans ? ui.explanationHTML(q) : ''}
          ${ans ? ui.sourceNote(q) : ''}
        </article>
        <div class="exam-actions">
          ${ans ? `<button class="btn btn-primary btn-block" id="btn-next">${s.index + 1 >= s.queue.length ? 'לסיכום' : 'לשאלה הבאה'}${icon('chevron-left')}</button>` : `<span class="xs muted">בחרו תשובה (מקשים <kbd>1</kbd>–<kbd>4</kbd>)</span>`}
        </div>
      </div>`;
    ui.refreshIcons(view);
    if (ans) view.querySelector('#btn-next')?.focus(); else view.querySelector('#qtext')?.focus();
  };

  const answer = aid => {
    if (s.answered || finished()) return;
    const qid = s.queue[s.index];
    const q = data.getQuestion(qid);
    const correct = aid === q.correctAnswerId;
    const timeMs = Date.now() - qStart;
    const { becameLearned } = al.recordAttempt(qid, { correct, answerId: aid, timeMs, mode: s.mode });
    const xp = game.onAnswer({ correct, becameLearned });
    store.logActivity({ answered: 1, correct: correct ? 1 : 0, seconds: Math.min(timeMs, 300000) / 1000, xp, mode: s.mode === 'smart' ? 'smart' : s.mode === 'mistakes' ? 'mistakes' : 'topic', category: s.mode === 'practice' ? q.category : null });
    let requeued = false;
    // טעות: חזרה בהמשך התרגול (פעם אחת לכל שאלה בסשן)
    if (!correct && !s.requeued.includes(qid)) {
      const pos = Math.min(s.queue.length, s.index + 4);
      s.queue.splice(pos, 0, qid);
      s.requeued.push(qid);
      requeued = true;
    }
    s.results.push({ qid, correct, answerId: aid, timeMs });
    s.answered = { answerId: aid, correct, xp, requeued };
    persistSession();
    ui.announce(correct ? 'תשובה נכונה' : 'תשובה שגויה');
    draw();
    game.check();
  };

  const next = () => {
    s.index++;
    s.answered = null;
    delete s.order[s.queue[s.index]];
    qStart = Date.now();
    persistSession();
    draw();
  };

  const drawSummary = () => {
    const total = s.results.length;
    const correct = s.results.filter(r => r.correct).length;
    const wrongIds = [...new Set(s.results.filter(r => !r.correct).map(r => r.qid))];
    const secs = Math.round((Date.now() - s.startedAt) / 1000);
    const xp = s.results.length ? store.get('activity')[store.dayKey()]?.xp : 0;
    view.innerHTML = `<div class="view" style="max-width:760px">
      <div class="page-head"><div><h1 tabindex="-1">סיכום תרגול</h1><p>${esc(s.title)}</p></div></div>
      <div class="grid grid-3">
        <div class="kpi"><div class="kpi-label">${icon('list-checks')}נענו</div><div class="kpi-value">${total}</div></div>
        <div class="kpi"><div class="kpi-label">${icon('target')}הצלחה</div><div class="kpi-value">${ui.pct(correct, total)}%</div><div class="kpi-sub">${correct} נכונות</div></div>
        <div class="kpi"><div class="kpi-label">${icon('timer')}זמן</div><div class="kpi-value">${ui.fmtDuration(secs)}</div></div>
      </div>
      ${wrongIds.length ? `<section class="section"><h2>שאלות שטעית בהן</h2><div class="list">${wrongIds.map(id => { const q = data.getQuestion(id); return `<div class="list-item">${icon('circle-x', 'style="color:var(--error);width:20px;height:20px;flex:none"')}<div class="grow"><div class="title small">${esc(q.question)}</div><div class="xs muted">תשובה נכונה: ${esc(q.answers.find(a => a.id === q.correctAnswerId).text)}</div></div></div>`; }).join('')}</div></section>` : `<div class="banner success section">${icon('party-popper')}<div class="grow">כל התשובות נכונות – כל הכבוד!</div></div>`}
      <div class="row section">
        <a class="btn btn-primary" href="${esc(s.origin || '#/practice')}">${icon('rotate-ccw')}תרגול נוסף</a>
        ${wrongIds.length ? `<button class="btn btn-outline" id="btn-retry">${icon('dumbbell')}תרגול הטעויות (${wrongIds.length})</button>` : ''}
        <a class="btn btn-ghost" href="#/home">${icon('house')}למסך הבית</a>
      </div>
      <p class="xs muted">היום צברת ${xp || 0} XP.</p>
    </div>`;
    ui.refreshIcons(view);
    document.body.classList.remove('focus-mode');
    view.querySelector('#btn-retry')?.addEventListener('click', () => startSession({ ids: wrongIds, title: 'תרגול טעויות מהסשן', mode: 'mistakes', origin: '#/mistakes' }, navigate));
    session = null;
    persistSession();
  };

  const exit = async () => {
    if (s.results.length && !finished()) {
      s.queue = s.queue.slice(0, s.answered ? s.index + 1 : s.index);
      s.index = s.queue.length;
      s.answered = null;
      draw();
    } else { session = null; persistSession(); navigate(s.origin || '#/practice'); }
  };

  view.onclick = e => {
    const a = e.target.closest('[data-answer]'); if (a && !a.disabled) return answer(a.dataset.answer);
    if (e.target.closest('#btn-next')) return next();
    if (e.target.closest('#btn-exit')) return exit();
  };
  view.onkeydown = e => {
    if (e.altKey || e.ctrlKey || e.metaKey || !session) return;
    const qid = s.queue[s.index];
    if (/^[1-4]$/.test(e.key) && !s.answered && qid) { const aid = s.order[qid]?.[+e.key - 1]; if (aid) { e.preventDefault(); answer(aid); } }
    else if (e.key === 'Enter' && s.answered && !e.target.closest('button')) { e.preventDefault(); next(); }
  };
  draw();
  return () => { document.body.classList.remove('focus-mode'); view.onkeydown = null; };
}

export const hasSession = () => !!session;

// ---------- מחברת טעויות ----------
export function renderMistakes(view, { navigate }) {
  const st = { tab: 'active', cat: '', sort: 'due' };
  const draw = () => {
    const all = al.mistakesList();
    const now = Date.now();
    let list = all.filter(({ p }) => st.tab === 'all' || (st.tab === 'active' ? al.isActiveMistake(p) : p.learned));
    if (st.cat) list = list.filter(({ q }) => q.category === st.cat);
    list.sort((a, b) => st.sort === 'wrong' ? b.p.wrongAttempts - a.p.wrongAttempts : st.sort === 'recent' ? (b.p.lastWrongAt || 0) - (a.p.lastWrongAt || 0) : (a.p.nextReview || 0) - (b.p.nextReview || 0));
    const active = all.filter(({ p }) => al.isActiveMistake(p));
    const dueActive = active.filter(({ p }) => al.isDue(p, now));
    view.innerHTML = `<div class="view">
      <div class="page-head"><div><h1 tabindex="-1">מחברת טעויות</h1><p>שאלה מסומנת כנלמדה רק לאחר הצלחה חוזרת (שתי תשובות נכונות ברצף). ההיסטוריה נשמרת.</p></div></div>
      <div class="grid grid-3">
        <div class="kpi"><div class="kpi-label">${icon('circle-alert')}טעויות פעילות</div><div class="kpi-value">${active.length}</div></div>
        <div class="kpi"><div class="kpi-label">${icon('clock')}לחזרה עכשיו</div><div class="kpi-value">${dueActive.length}</div></div>
        <div class="kpi"><div class="kpi-label">${icon('badge-check')}נלמדו</div><div class="kpi-value">${all.filter(x => x.p.learned).length}</div></div>
      </div>
      <div class="row section">
        <button class="btn btn-primary" id="btn-practice-all" ${active.length ? '' : 'disabled'}>${icon('dumbbell')}תרגול כל הטעויות הפעילות</button>
        ${dueActive.length ? `<button class="btn btn-outline" id="btn-practice-due">${icon('clock')}רק אלה שהגיע זמנן (${dueActive.length})</button>` : ''}
      </div>
      <div class="row section" style="gap:10px">
        <div class="segmented" role="group" aria-label="תצוגה">${[['active', 'פעילות'], ['learned', 'נלמדו'], ['all', 'הכל']].map(([k, l]) => `<button data-tab="${k}" aria-pressed="${st.tab === k}">${l}</button>`).join('')}</div>
        <select class="select" style="width:auto" id="sel-cat" aria-label="סינון לפי נושא"><option value="">כל הנושאים</option>${data.categories().map(c => `<option value="${esc(c.key)}" ${st.cat === c.key ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}</select>
        <select class="select" style="width:auto" id="sel-sort" aria-label="מיון"><option value="due" ${st.sort === 'due' ? 'selected' : ''}>לפי מועד חזרה</option><option value="wrong" ${st.sort === 'wrong' ? 'selected' : ''}>הכי הרבה טעויות</option><option value="recent" ${st.sort === 'recent' ? 'selected' : ''}>טעות אחרונה</option></select>
      </div>
      <div class="list section">
        ${list.length ? list.map(({ q, p }) => {
          const lvl = al.LEVELS[al.statusOf(p, now)];
          const wrongText = p.lastWrongAnswer ? q.answers.find(a => a.id === p.lastWrongAnswer)?.text : null;
          return `<details class="mistake">
            <summary>${icon(p.learned ? 'badge-check' : 'circle-alert', `style="width:20px;height:20px;flex:none;color:${p.learned ? 'var(--success)' : 'var(--error)'}"`)}
              <div class="grow"><div class="title" style="font-weight:700">${esc(q.question)}</div>
              <div class="row xs muted" style="margin-top:4px"><span class="cat-dot" style="--dot:${data.catVar(q.category)}"></span>${esc(data.catLabel(q.category))} · ${p.wrongAttempts} טעויות · ${esc(lvl.label)} · ${p.learned ? 'נלמדה' : `חזרה ${ui.fmtRelative(p.nextReview)}`}</div></div>
              ${icon('chevron-down', 'class="chev"')}</summary>
            <div class="body">
              ${ui.questionImage(q)}
              ${ui.answersHTML(q, null, { mode: 'reveal', selected: p.lastWrongAnswer })}
              <div class="stat-grid">
                <div>ניסיונות<b>${p.attempts}</b></div><div>נכונות<b>${p.correctAttempts}</b></div><div>טעויות<b>${p.wrongAttempts}</b></div>
                <div>רצף נכונות<b>${p.correctStreak}</b></div><div>רמת שליטה<b>${esc(lvl.label)} (${p.masteryScore})</b></div>
                <div>ניסיון אחרון<b>${ui.fmtDate(p.lastAttempt, true)}</b></div><div>חזרה הבאה<b>${ui.fmtDate(p.nextReview, true)}</b></div>
              </div>
              ${wrongText ? `<p class="small">תשובה שגויה אחרונה: <b>${esc(wrongText)}</b></p>` : ''}
              <button class="btn btn-sm btn-outline" data-practice="${esc(q.id)}">${icon('dumbbell')}תרגול השאלה</button>
            </div>
          </details>`;
        }).join('') : ui.emptyState(st.tab === 'active' ? 'party-popper' : 'notebook', st.tab === 'active' ? 'אין טעויות פעילות' : 'אין פריטים להצגה', st.tab === 'active' ? 'טעויות מתרגולים ומבחנים יופיעו כאן אוטומטית.' : '')}
      </div>
    </div>`;
    ui.refreshIcons(view);
  };
  view.onclick = e => {
    const t = e.target.closest('[data-tab]'); if (t) { st.tab = t.dataset.tab; draw(); return; }
    const p = e.target.closest('[data-practice]'); if (p) { startSession({ ids: [p.dataset.practice], title: 'חזרה על שאלה', mode: 'mistakes', origin: '#/mistakes' }, navigate); return; }
    if (e.target.closest('#btn-practice-all')) { const ids = ui.shuffle(al.mistakesList().filter(x => al.isActiveMistake(x.p))).map(x => x.q.id); startSession({ ids, title: 'מחברת טעויות', mode: 'mistakes', origin: '#/mistakes' }, navigate); }
    if (e.target.closest('#btn-practice-due')) { const ids = al.mistakesList().filter(x => al.isActiveMistake(x.p) && al.isDue(x.p)).map(x => x.q.id); startSession({ ids, title: 'טעויות לחזרה', mode: 'mistakes', origin: '#/mistakes' }, navigate); }
  };
  view.onchange = e => { if (e.target.id === 'sel-cat') st.cat = e.target.value; if (e.target.id === 'sel-sort') st.sort = e.target.value; draw(); };
  draw();
}
