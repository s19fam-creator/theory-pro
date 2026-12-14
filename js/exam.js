// Theory Pro – סימולטור מבחן: 30 שאלות, 40 דקות, מעבר מ-26. ללא משוב במהלך המבחן.
import * as store from './storage.js';
import * as data from './data.js';
import * as ui from './ui.js';
import { recordAttempt } from './adaptive-learning.js';
import * as game from './gamification.js';
import { PASS_MARK, EXAM_SIZE, EXAM_MINUTES } from './readiness.js';

const { esc, icon } = ui;
let timerHandle = null;
let qStart = 0;

export const active = () => store.get('activeExam');

export function startExam() {
  const pool = data.pool();
  if (pool.length < EXAM_SIZE) { ui.toast('אין מספיק שאלות במאגר לדרגה זו'); return null; }
  const picked = ui.shuffle(pool).slice(0, EXAM_SIZE);      // 30 שאלות ייחודיות
  const shuffleOn = store.get('settings').shuffleAnswers !== false;
  const now = Date.now();
  const exam = {
    examId: 'e' + now.toString(36) + Math.random().toString(36).slice(2, 6),
    licenseType: data.license(),
    startedAt: now,
    endsAt: now + EXAM_MINUTES * 60 * 1000,                 // שחזור זמן לפי מועד הסיום המקורי
    questionIds: picked.map(q => q.id),
    order: Object.fromEntries(picked.map(q => [q.id, ui.answerOrder(q, shuffleOn)])),
    answers: {},
    times: {},
    flagged: [],
    current: 0,
  };
  store.set('activeExam', exam);
  return exam;
}

function save(exam) { if (active()?.examId === exam.examId) store.set('activeExam', exam); }

function trackTime(exam) {
  if (!qStart) return;
  const qid = exam.questionIds[exam.current];
  exam.times[qid] = (exam.times[qid] || 0) + (Date.now() - qStart);
  qStart = Date.now();
}

/** בדיקה גלובלית – אם הזמן פג (גם כשהמשתמש במסך אחר / לאחר סגירת הדפדפן) מגישים אוטומטית */
export function checkExpiry(onSubmitted) {
  const exam = active();
  if (exam && Date.now() >= exam.endsAt) {
    const rec = submitExam(true);
    onSubmitted && onSubmitted(rec);
    return rec;
  }
  return null;
}

export function submitExam(auto = false) {
  const exam = active();
  if (!exam) return null;
  stopTimer();
  const completedAt = Math.min(Date.now(), exam.endsAt);
  const questionResults = exam.questionIds.map(qid => {
    const q = data.getQuestion(qid);
    const sel = exam.answers[qid] || null;
    return {
      questionId: qid, category: q?.category, selectedAnswerId: sel, correctAnswerId: q?.correctAnswerId,
      isCorrect: !!q && sel === q.correctAnswerId, answered: !!sel, flagged: exam.flagged.includes(qid),
      order: exam.order[qid], timeMs: exam.times[qid] || 0,
    };
  });
  const correctAnswers = questionResults.filter(r => r.isCorrect).length;
  const unansweredQuestions = questionResults.filter(r => !r.answered).length;
  const record = {
    examId: exam.examId,
    licenseType: exam.licenseType,
    startedAt: exam.startedAt,
    completedAt,
    durationSeconds: Math.round((completedAt - exam.startedAt) / 1000),
    totalQuestions: questionResults.length,
    correctAnswers,
    wrongAnswers: questionResults.length - correctAnswers,          // שאלות שלא נענו נחשבות שגויות
    unansweredQuestions,
    passed: correctAnswers >= PASS_MARK,
    autoSubmitted: auto,
    questionResults,
  };
  // עדכון התקדמות (שאלות שנענו בלבד – לשאלה שלא נענתה אין תשובה לרשום)
  let learned = 0;
  for (const r of questionResults) {
    if (!r.answered) continue;
    const res = recordAttempt(r.questionId, { correct: r.isCorrect, answerId: r.selectedAnswerId, timeMs: r.timeMs, mode: 'exam' });
    if (res.becameLearned) learned++;
  }
  const g = store.get('gamification');
  g.mistakesLearned = (g.mistakesLearned || 0) + learned;
  store.set('gamification', g);
  record.xp = game.onExam(record);
  store.update('exams', list => { list.push(record); });
  store.logActivity({ answered: record.totalQuestions - unansweredQuestions, correct: correctAnswers, seconds: record.durationSeconds, exams: 1, xp: record.xp, mode: 'exam' });
  store.set('activeExam', null);
  return record;
}

export function abandonExam() {
  stopTimer();
  store.set('activeExam', null);
}

function stopTimer() { if (timerHandle) { clearInterval(timerHandle); timerHandle = null; } }

// ---------- תצוגה ----------
export function renderExam(view, { navigate }) {
  const exam = active();
  if (!exam) { renderExamIntro(view, { navigate }); return; }
  if (Date.now() >= exam.endsAt) { const rec = submitExam(true); navigate(`#/results/${rec.examId}?auto=1`); return; }
  document.body.classList.add('focus-mode');
  qStart = Date.now();

  const draw = () => {
    const qid = exam.questionIds[exam.current];
    const q = data.getQuestion(qid);
    const answered = Object.keys(exam.answers).length;
    const flagged = exam.flagged.includes(qid);
    view.innerHTML = `
      <div class="exam-bar" role="region" aria-label="סרגל מבחן">
        <span class="timer" id="timer" role="timer" aria-label="זמן שנותר">${icon('timer')}<span id="timer-text">--:--</span></span>
        <span class="badge">שאלה ${exam.current + 1} מתוך ${exam.questionIds.length}</span>
        <span class="badge info">${answered} נענו</span>
        <span style="flex:1"></span>
        <button class="btn btn-sm btn-outline" id="btn-map-toggle" aria-expanded="false" aria-controls="exam-side">${icon('layout-grid')}מפת שאלות</button>
        <button class="btn btn-sm btn-primary" id="btn-finish">${icon('flag-triangle-right')}סיום מבחן</button>
      </div>
      <div class="view">
        <div class="exam-layout">
          <div>
            <article class="q-card" aria-labelledby="qtext">
              ${ui.questionMeta(q, flagged ? `<span class="badge warn">${icon('flag')}מסומנת לבדיקה</span>` : '')}
              <h1 class="q-text" id="qtext" tabindex="-1">${esc(q.question)}</h1>
              ${ui.questionImage(q)}
              ${ui.answersHTML(q, exam.order[qid], { mode: 'select', selected: exam.answers[qid] })}
            </article>
            <div class="exam-actions">
              <button class="btn btn-outline" id="btn-prev" ${exam.current === 0 ? 'disabled' : ''}>${icon('chevron-right')}הקודמת</button>
              <button class="btn ${flagged ? 'btn-outline' : 'btn-ghost'}" id="btn-flag" aria-pressed="${flagged}">${icon('flag')}${flagged ? 'הסרת סימון' : 'סימון לבדיקה'}</button>
              <button class="btn btn-primary" id="btn-next">${exam.current === exam.questionIds.length - 1 ? 'למפת השאלות' : (exam.answers[qid] ? 'הבאה' : 'דילוג')}${icon('chevron-left')}</button>
            </div>
            <p class="xs muted center" style="margin-top:12px">קיצורי מקלדת: <kbd>1</kbd>–<kbd>4</kbd> בחירת תשובה · <kbd>←</kbd>/<kbd>→</kbd> מעבר · <kbd>F</kbd> סימון. התשובות נשמרות אוטומטית; אין משוב עד סיום המבחן.</p>
          </div>
          <aside class="exam-side card" id="exam-side" aria-label="מפת שאלות">
            <h2 class="small">מפת שאלות</h2>
            <div class="qmap">
              ${exam.questionIds.map((id, i) => {
                const st = [exam.answers[id] ? 'answered' : '', exam.flagged.includes(id) ? 'flagged' : '', i === exam.current ? 'current' : ''].join(' ');
                const lab = `שאלה ${i + 1}${exam.answers[id] ? ', נענתה' : ', לא נענתה'}${exam.flagged.includes(id) ? ', מסומנת לבדיקה' : ''}`;
                return `<button class="${st}" data-goto="${i}" aria-label="${lab}" ${i === exam.current ? 'aria-current="true"' : ''}>${i + 1}</button>`;
              }).join('')}
            </div>
            <div class="qmap-legend"><span><i class="a"></i>נענתה</span><span><i></i>לא נענתה</span><span>⚑ לבדיקה</span></div>
          </aside>
        </div>
      </div>`;
    ui.refreshIcons(view);
    const side = view.querySelector('#exam-side');
    if (window.matchMedia('(max-width: 899px)').matches) side.classList.toggle('hidden', !view._mapOpen);
    view.querySelector('#btn-map-toggle').setAttribute('aria-expanded', String(!!view._mapOpen || !side.classList.contains('hidden')));
    tick();
  };

  const go = i => {
    trackTime(exam);
    exam.current = Math.max(0, Math.min(exam.questionIds.length - 1, i));
    save(exam);
    draw();
    view.querySelector('#qtext')?.focus();
  };

  const select = aid => {
    const qid = exam.questionIds[exam.current];
    exam.answers[qid] = aid;                     // שינוי תשובה מותר
    save(exam);                                  // שמירה אוטומטית
    draw();
    view.querySelector(`[data-answer="${CSS.escape(aid)}"]`)?.focus();
    ui.announce('התשובה נשמרה');
  };

  const toggleFlag = () => {
    const qid = exam.questionIds[exam.current];
    exam.flagged = exam.flagged.includes(qid) ? exam.flagged.filter(x => x !== qid) : [...exam.flagged, qid];
    save(exam);
    draw();
  };

  const finish = async () => {
    trackTime(exam);
    save(exam);
    const un = exam.questionIds.filter(id => !exam.answers[id]).length;
    const fl = exam.flagged.length;
    const msg = [un ? `${un} שאלות לא נענו ויחשבו כשגויות.` : 'ענית על כל השאלות.', fl ? `${fl} שאלות מסומנות לבדיקה חוזרת.` : ''].join(' ');
    if (await ui.confirmDialog('להגיש את המבחן?', msg, { okLabel: 'הגשה', cancelLabel: 'חזרה למבחן' })) {
      const rec = submitExam(false);
      navigate(`#/results/${rec.examId}`);
    }
  };

  function tick() {
    const left = Math.max(0, Math.round((exam.endsAt - Date.now()) / 1000));
    const t = document.getElementById('timer-text');
    if (t) {
      t.textContent = ui.fmtDuration(left);
      document.getElementById('timer')?.classList.toggle('low', left <= 300);
    }
    if (left === 300) ui.announce('נותרו 5 דקות לסיום המבחן');
    if (left <= 0) {
      const rec = submitExam(true);
      navigate(`#/results/${rec.examId}?auto=1`);
    }
  }

  view.onclick = e => {
    const a = e.target.closest('[data-answer]'); if (a) return select(a.dataset.answer);
    const g = e.target.closest('[data-goto]'); if (g) { if (window.matchMedia('(max-width: 899px)').matches) view._mapOpen = false; return go(+g.dataset.goto); }
    if (e.target.closest('#btn-prev')) return go(exam.current - 1);
    if (e.target.closest('#btn-next')) {
      if (exam.current === exam.questionIds.length - 1) { view._mapOpen = true; draw(); view.querySelector('#exam-side')?.scrollIntoView({ behavior: 'smooth' }); return; }
      return go(exam.current + 1);
    }
    if (e.target.closest('#btn-flag')) return toggleFlag();
    if (e.target.closest('#btn-finish')) return finish();
    if (e.target.closest('#btn-map-toggle')) { view._mapOpen = !view._mapOpen; const s = view.querySelector('#exam-side'); s.classList.toggle('hidden', !view._mapOpen); e.target.closest('#btn-map-toggle').setAttribute('aria-expanded', String(view._mapOpen)); if (view._mapOpen) s.scrollIntoView({ behavior: 'smooth' }); }
  };
  view.onkeydown = e => {
    if (e.target.matches('input, textarea') || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^[1-4]$/.test(e.key)) { const qid = exam.questionIds[exam.current]; const aid = exam.order[qid][+e.key - 1]; if (aid) { e.preventDefault(); select(aid); } }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); go(exam.current + 1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(exam.current - 1); }
    else if (e.key.toLowerCase() === 'f' || e.key === 'כ') { e.preventDefault(); toggleFlag(); }
  };
  view._mapOpen = false;
  draw();
  stopTimer();
  timerHandle = setInterval(tick, 1000);
  return () => { if (active()?.examId === exam.examId) { trackTime(exam); save(exam); } stopTimer(); document.body.classList.remove('focus-mode'); view.onclick = null; view.onkeydown = null; };
}

function renderExamIntro(view, { navigate }) {
  const n = data.pool().length;
  view.innerHTML = `<div class="view">
    <div class="page-head"><div><h1 tabindex="-1">סימולציית מבחן</h1><p>בדיוק כמו המבחן העיוני הממוחשב – רישיון ${esc(data.license())}</p></div></div>
    <div class="card">
      <div class="grid grid-2" style="margin-bottom:14px">
        <div class="kpi"><div class="kpi-label">${icon('list-ordered')}שאלות</div><div class="kpi-value">${EXAM_SIZE}</div><div class="kpi-sub">נבחרות אקראית מתוך ${ui.fmtNum(n)}</div></div>
        <div class="kpi"><div class="kpi-label">${icon('timer')}זמן</div><div class="kpi-value">${EXAM_MINUTES} דק'</div><div class="kpi-sub">הגשה אוטומטית בתום הזמן</div></div>
        <div class="kpi"><div class="kpi-label">${icon('badge-check')}ציון עובר</div><div class="kpi-value">${PASS_MARK}/${EXAM_SIZE}</div><div class="kpi-sub">עד 4 טעויות</div></div>
        <div class="kpi"><div class="kpi-label">${icon('eye-off')}משוב</div><div class="kpi-value">בסוף</div><div class="kpi-sub">ללא משוב במהלך המבחן</div></div>
      </div>
      <ul class="small muted" style="margin:0 0 16px;padding-inline-start:20px">
        <li>לכל שאלה ארבע תשובות ותשובה נכונה אחת. שאלה שלא נענתה נחשבת שגויה.</li>
        <li>אפשר לדלג, לחזור, לשנות תשובה ולסמן שאלות לבדיקה חוזרת דרך מפת השאלות.</li>
        <li>המבחן נשמר אוטומטית – גם ברענון או סגירת הדפדפן. השעון ממשיך לרוץ לפי מועד הסיום המקורי.</li>
      </ul>
      <button class="btn btn-primary btn-block" id="btn-start">${icon('play')}התחלת מבחן</button>
    </div>
  </div>`;
  ui.refreshIcons(view);
  view.querySelector('#btn-start').onclick = () => { if (startExam()) navigate('#/exam', { replace: true, force: true }); };
}

// ---------- מסך תוצאות ----------
export function renderResults(view, { params, query, navigate, startCustomSession }) {
  const rec = store.get('exams').find(e => e.examId === params[0]);
  if (!rec) { view.innerHTML = `<div class="view">${ui.emptyState('file-question', 'המבחן לא נמצא', '', '<a class="btn btn-primary" href="#/exam">למבחן חדש</a>')}</div>`; ui.refreshIcons(view); return; }
  const cats = {};
  for (const r of rec.questionResults) { const c = cats[r.category] || (cats[r.category] = { total: 0, correct: 0 }); c.total++; if (r.isCorrect) c.correct++; }
  let filter = 'wrong';
  const wrongIds = rec.questionResults.filter(r => !r.isCorrect).map(r => r.questionId);

  const draw = () => {
    const list = rec.questionResults.map((r, i) => ({ r, i })).filter(({ r }) =>
      filter === 'all' || (filter === 'wrong' && !r.isCorrect) || (filter === 'unanswered' && !r.answered) || (filter === 'flagged' && r.flagged));
    view.innerHTML = `<div class="view">
      ${query.auto ? `<div class="banner warn" role="alert">${icon('alarm-clock')}<div class="grow">הזמן הסתיים והמבחן הוגש אוטומטית.</div></div>` : ''}
      <div class="page-head" style="margin-top:10px"><div><h1 tabindex="-1">תוצאות המבחן</h1><p>${ui.fmtDate(rec.completedAt, true)} · רישיון ${esc(rec.licenseType)}</p></div></div>
      <section class="result-hero ${rec.passed ? 'pass' : 'fail'}" aria-label="סיכום">
        <div class="status">${icon(rec.passed ? 'circle-check-big' : 'circle-x')}${rec.passed ? 'עברת את המבחן' : 'לא עברת הפעם'}</div>
        <div class="big">${rec.correctAnswers}/${rec.totalQuestions}</div>
        <p class="muted" style="margin-top:8px">נדרשות ${PASS_MARK} תשובות נכונות למעבר</p>
      </section>
      <div class="grid grid-3" style="margin-top:12px">
        <div class="kpi"><div class="kpi-label">${icon('circle-x')}טעויות</div><div class="kpi-value">${rec.wrongAnswers}</div><div class="kpi-sub">מתוכן ${rec.unansweredQuestions} לא נענו</div></div>
        <div class="kpi"><div class="kpi-label">${icon('timer')}זמן ביצוע</div><div class="kpi-value">${ui.fmtDuration(rec.durationSeconds)}</div><div class="kpi-sub">מתוך ${EXAM_MINUTES}:00</div></div>
        <div class="kpi"><div class="kpi-label">${icon('star')}XP</div><div class="kpi-value">+${rec.xp || 0}</div><div class="kpi-sub">נקודות שנצברו</div></div>
      </div>
      <section class="section card">
        <h2>פילוח לפי קטגוריה</h2>
        <div class="table-wrap"><table class="table"><thead><tr><th>קטגוריה</th><th class="num">נכונות</th><th class="num">שאלות</th><th class="num">אחוז</th></tr></thead><tbody>
          ${Object.entries(cats).map(([k, c]) => `<tr><td><span class="row"><span class="cat-dot" style="--dot:${data.catVar(k)}"></span>${esc(data.catLabel(k))}</span></td><td class="num">${c.correct}</td><td class="num">${c.total}</td><td class="num">${ui.pct(c.correct, c.total)}%</td></tr>`).join('')}
        </tbody></table></div>
      </section>
      <div class="row section">
        <a class="btn btn-primary" href="#/exam" id="btn-new">${icon('rotate-ccw')}מבחן חדש</a>
        ${wrongIds.length ? `<button class="btn btn-outline" id="btn-practice-wrong">${icon('dumbbell')}תרגול השאלות שנכשלו (${wrongIds.length})</button>` : ''}
        <a class="btn btn-ghost" href="#/stats">${icon('chart-line')}היסטוריית מבחנים</a>
      </div>
      <section class="section">
        <div class="section-title"><h2>סקירת שאלות</h2></div>
        <div class="segmented" role="group" aria-label="סינון סקירה">
          ${[['wrong', `שגויות (${rec.wrongAnswers})`], ['unanswered', `לא נענו (${rec.unansweredQuestions})`], ['flagged', `סומנו (${rec.questionResults.filter(r => r.flagged).length})`], ['all', 'הכל']].map(([k, l]) => `<button data-filter="${k}" aria-pressed="${filter === k}">${l}</button>`).join('')}
        </div>
        <div class="list" style="margin-top:12px">
          ${list.length ? list.map(({ r, i }) => {
            const q = data.getQuestion(r.questionId);
            if (!q) return `<div class="card">שאלה ${esc(r.questionId)} אינה קיימת עוד במאגר הנוכחי.</div>`;
            const status = r.isCorrect ? `<span class="badge success">${icon('check')}נכונה</span>` : r.answered ? `<span class="badge error">${icon('x')}שגויה</span>` : `<span class="badge warn">${icon('circle-minus')}לא נענתה</span>`;
            return `<article class="q-card">
              ${ui.questionMeta(q, `<span class="badge">שאלה ${i + 1} במבחן</span>${status}${r.flagged ? `<span class="badge warn">${icon('flag')}סומנה</span>` : ''}`)}
              <h3 class="q-text">${esc(q.question)}</h3>
              ${ui.questionImage(q)}
              ${ui.answersHTML(q, r.order, { mode: 'reveal', selected: r.selectedAnswerId })}
              ${ui.explanationHTML(q)}
              ${ui.sourceNote(q)}
            </article>`;
          }).join('') : ui.emptyState('party-popper', 'אין שאלות בסינון זה')}
        </div>
      </section>
    </div>`;
    ui.refreshIcons(view);
  };
  view.onclick = e => {
    const f = e.target.closest('[data-filter]');
    if (f) { filter = f.dataset.filter; draw(); return; }
    if (e.target.closest('#btn-practice-wrong')) startCustomSession({ ids: wrongIds, title: 'תרגול שאלות שנכשלו במבחן', mode: 'mistakes' });
  };
  draw();
  if (rec.passed && !query.auto) ui.announce('עברת את המבחן');
}
