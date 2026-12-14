// Theory Pro – אתחול, ניתוב, מסך בית, פרופיל והישגים
import * as store from './storage.js';
import * as data from './data.js';
import * as ui from './ui.js';
import * as al from './adaptive-learning.js';
import * as readiness from './readiness.js';
import * as game from './gamification.js';
import * as exam from './exam.js';
import * as practice from './practice.js';
import * as signs from './traffic-signs.js';
import * as stats from './statistics.js';
import * as plan from './plan.js';

const { esc, icon } = ui;
const view = document.getElementById('view');
let cleanup = null;

// ---------- ערכת נושא ----------
function applyTheme() {
  const s = store.get('settings');
  const dark = s.theme === 'dark' || (s.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.style.setProperty('--font-scale', s.fontScale || 1);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0B1220' : '#2563EB');
}
window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyTheme(); route(); });

// ---------- ניתוב ----------
const NAV = [
  { href: '#/home', label: 'בית', icon: 'house', match: ['home', 'plan', 'achievements'] },
  { href: '#/practice', label: 'תרגול', icon: 'dumbbell', match: ['practice', 'session', 'mistakes'] },
  { href: '#/exam', label: 'מבחן', icon: 'clipboard-check', match: ['exam', 'results'] },
  { href: '#/signs', label: 'תמרורים', icon: 'signpost', match: ['signs'] },
  { href: '#/profile', label: 'פרופיל', icon: 'user-round', match: ['profile', 'stats'] },
];
const SECONDARY = [
  { href: '#/mistakes', label: 'מחברת טעויות', icon: 'notebook-pen', match: ['mistakes'] },
  { href: '#/stats', label: 'סטטיסטיקות', icon: 'chart-line', match: ['stats'] },
  { href: '#/plan', label: 'תוכנית אישית', icon: 'calendar-days', match: ['plan'] },
  { href: '#/achievements', label: 'הישגים', icon: 'trophy', match: ['achievements'] },
];

export function navigate(hash, { replace = false, force = false } = {}) {
  if (location.hash === hash && force) { route(); return; }
  if (replace) { history.replaceState(null, '', hash); route(); }
  else location.hash = hash;
}

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '') || 'home';
  const [path, qs] = raw.split('?');
  const [name, ...params] = path.split('/').filter(Boolean);
  const query = Object.fromEntries(new URLSearchParams(qs || ''));
  return { name: name || 'home', params, query };
}

function startCustomSession(opts) { practice.startSession(opts, navigate); }

const ROUTES = {
  home: renderHome,
  practice: (v, c) => (c.params[0] === 'setup' ? practice.renderSetup(v, c) : c.params[0] === 'smart' ? practice.renderSmart(v, c) : practice.renderHub(v, c)),
  session: practice.renderSession,
  mistakes: practice.renderMistakes,
  exam: exam.renderExam,
  results: exam.renderResults,
  signs: signs.renderSigns,
  stats: stats.renderStats,
  plan: plan.renderPlan,
  profile: renderProfile,
  achievements: renderAchievements,
};

function renderNav(name) {
  const isOn = item => item.match.includes(name);
  const primaryActive = NAV.find(isOn);
  document.getElementById('bottom-nav').innerHTML = NAV.map(n => `<a href="${n.href}" ${primaryActive === n ? 'aria-current="page"' : ''}>${icon(n.icon)}<span>${n.label}</span></a>`).join('');
  const examActive = exam.active();
  document.getElementById('side-links').innerHTML =
    NAV.map(n => `<a class="nav-link" href="${n.href}" ${isOn(n) && !SECONDARY.some(s => s.match.includes(name)) ? 'aria-current="page"' : ''}>${icon(n.icon)}${n.label}${n.href === '#/exam' && examActive ? ' <span class="badge warn">בתהליך</span>' : ''}</a>`).join('') +
    `<div class="nav-sep">למידה אישית</div>` +
    SECONDARY.map(n => `<a class="nav-link" href="${n.href}" ${n.match.includes(name) ? 'aria-current="page"' : ''}>${icon(n.icon)}${n.label}</a>`).join('');
  const t = game.today();
  document.getElementById('topbar-stats').innerHTML = `
    <a class="chip-stat" href="#/achievements" title="רצף ימי למידה">${icon('flame')}<b>${game.dayStreak()}</b><span class="lbl">ימים</span></a>
    <a class="chip-stat" href="#/achievements" title="נקודות XP">${icon('star')}<b>${ui.fmtNum(game.xp())}</b><span class="lbl">XP</span></a>
    <span class="chip-stat" title="יעד יומי">${icon('target')}<b>${t.answered}/${t.goal}</b></span>`;
  ui.refreshIcons(document.getElementById('bottom-nav'));
  ui.refreshIcons(document.getElementById('side-links'));
  ui.refreshIcons(document.getElementById('topbar-stats'));
}

function route() {
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  document.body.classList.remove('focus-mode');
  view.onclick = view.onkeydown = view.onchange = view.oninput = null;
  const ctx = parseHash();
  // מבחן פג תוקף בזמן שהמשתמש לא היה במסך
  const expired = exam.checkExpiry();
  if (expired && ctx.name !== 'results') { navigate(`#/results/${expired.examId}?auto=1`, { replace: true }); return; }
  const fn = ROUTES[ctx.name] || renderHome;
  renderNav(ctx.name);
  try {
    cleanup = fn(view, { ...ctx, navigate, startCustomSession, route }) || null;
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="view">${ui.emptyState('triangle-alert', 'אירעה שגיאה בהצגת המסך', String(e.message || e), '<a class="btn btn-primary" href="#/home">למסך הבית</a>')}</div>`;
    ui.refreshIcons(view);
  }
  const h = view.querySelector('h1');
  if (h && !ctx.name.match(/^(exam|session)$/)) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); }
  if (!['exam', 'session'].includes(ctx.name)) window.scrollTo(0, 0);
  document.title = `${(h?.textContent || 'Theory Pro').trim()} · Theory Pro`;
}

// ---------- מסך הבית ----------
function gaugeSVG(score) {
  const r = 54, c = 2 * Math.PI * r;
  return `<div class="gauge" role="img" aria-label="מד מוכנות ${score} מתוך 100">
    <svg viewBox="0 0 120 120"><circle class="track" cx="60" cy="60" r="${r}" fill="none" stroke-width="12"/>
    <circle class="fill" cx="60" cy="60" r="${r}" fill="none" stroke-width="12" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - score / 100)}"/></svg>
    <div class="gauge-text"><div><div class="gauge-num">${score}</div><div class="gauge-cap">מתוך 100</div></div></div></div>`;
}

function renderHome(v) {
  const r = readiness.computeReadiness();
  const sum = r.sum;
  const exams = r.exams;
  const last5 = exams.slice(-5);
  const avg = last5.length ? (last5.reduce((s, e) => s + e.correctAnswers, 0) / last5.length) : null;
  const t = game.today();
  const weak = al.weakCategories(sum).find(c => c.attempts >= 5 || c.attempted > 0) || null;
  const weakest = al.weakCategories(sum)[0];
  const active = exam.active();
  const tasks = plan.todayTasks();
  const last = store.get('lastSession');
  const lvl = game.level(game.xp());
  const hour = new Date().getHours();
  const greet = hour < 5 ? 'לילה טוב' : hour < 12 ? 'בוקר טוב' : hour < 17 ? 'צהריים טובים' : hour < 21 ? 'ערב טוב' : 'לילה טוב';

  let rec;
  if (sum.attempted === 0) rec = { text: 'מתחילים? תרגול חכם ראשון יאבחן את הנושאים החלשים שלך.', href: '#/practice/smart', label: 'לתרגול חכם' };
  else if (sum.due > 0 || sum.activeMistakes > 0) rec = { text: `יש ${sum.activeMistakes} טעויות פעילות${sum.due ? `, מתוכן ${sum.due} שאלות שהגיע זמן החזרה עליהן` : ''}.`, href: '#/mistakes', label: 'למחברת הטעויות' };
  if (weakest && weakest.accuracy != null && weakest.accuracy < 85) rec = { text: `הנושא החלש ביותר שלך: ${data.catLabel(weakest.key)} – ${Math.round(weakest.accuracy)}% הצלחה. מומלץ לתרגל אותו היום.`, href: `#/practice/setup?cat=${data.category(weakest.key).id}`, label: `תרגול ${data.catLabel(weakest.key)}` };
  else if (weakest && weakest.accuracy == null && sum.attempted > 0) rec = { text: `עוד לא תרגלת מספיק את הנושא ${data.catLabel(weakest.key)}.`, href: `#/practice/setup?cat=${data.category(weakest.key).id}`, label: 'לתרגול' };
  if (sum.attempted > 100 && !exams.length) rec = { text: 'תרגלת לא מעט – הגיע הזמן לסימולציית מבחן ראשונה.', href: '#/exam', label: 'למבחן' };

  v.innerHTML = `<div class="view">
    <div class="page-head"><div><h1 tabindex="-1">${greet} 👋</h1><p>רישיון ${esc(data.license())} · ${ui.fmtNum(sum.total)} שאלות רשמיות במאגר</p></div></div>
    ${active ? `<div class="banner warn" role="alert" style="margin-bottom:14px">${icon('timer')}<div class="grow"><b>מבחן בתהליך</b> – נותרו ${ui.fmtDuration((active.endsAt - Date.now()) / 1000)} דקות. השעון ממשיך לרוץ.</div><a class="btn btn-sm btn-primary" href="#/exam">המשך מבחן</a></div>` : ''}
    <div class="home-top">
      <section class="card" aria-labelledby="ready-h">
        <div class="row between"><h2 id="ready-h" style="margin:0">מד מוכנות</h2><span class="badge ${r.ready ? 'success' : r.sufficient ? 'info' : 'warn'}">${icon(r.ready ? 'badge-check' : r.sufficient ? 'gauge' : 'info')}${esc(readiness.readinessLabel(r))}</span></div>
        <div class="readiness" style="margin-top:10px">
          ${gaugeSVG(r.score)}
          <div class="comp-list">${r.components.map(c => `<div class="comp-row"><span>${esc(c.label)} <span class="xs muted">(${c.weight}%)</span></span><b>${c.value == null ? '<span class="xs muted">אין נתונים</span>' : Math.round(c.value) + '%'}</b>${ui.bar(c.value || 0)}</div>`).join('')}</div>
        </div>
        ${!r.sufficient ? `<p class="xs muted" style="margin:10px 0 0">${icon('info', 'style="width:14px;height:14px;vertical-align:-2px"')} אין עדיין מספיק נתונים לציון אמין – נדרשים לפחות מבחן אחד ו-50 שאלות שנענו. רכיבים ללא נתונים נספרים כאפס.</p>` : ''}
        <p class="xs muted" style="margin:6px 0 0">הציון משקף את ההתקדמות שלך ואינו הסתברות מוכחת למעבר המבחן.</p>
        <details style="margin-top:8px"><summary class="small" style="cursor:pointer;font-weight:700">תנאי מוכנות מוצעים</summary>
          <ul class="list" style="list-style:none;padding:0;margin:8px 0 0">${r.conditions.map(c => `<li class="row small" style="align-items:flex-start;gap:8px">${icon(c.met ? 'circle-check' : 'circle', `style="width:18px;height:18px;flex:none;color:${c.met ? 'var(--success)' : 'var(--text-3)'}"`)}<span class="grow"><span class="sr-only">${c.met ? 'הושג: ' : 'טרם הושג: '}</span>${esc(c.label)}<br><span class="xs muted">${esc(c.detail)}</span></span></li>`).join('')}</ul>
        </details>
      </section>
      <div class="stack">
        <div class="grid grid-3 kpi-grid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
          <div class="kpi"><div class="kpi-label">${icon('database')}כיסוי המאגר</div><div class="kpi-value">${ui.fmtPct(sum.coverage)}</div><div class="kpi-sub">${sum.attempted}/${sum.total}</div></div>
          <div class="kpi"><div class="kpi-label">${icon('target')}אחוז הצלחה</div><div class="kpi-value">${ui.fmtPct(sum.accuracy)}</div><div class="kpi-sub">${ui.fmtNum(sum.attempts)} תשובות</div></div>
          <div class="kpi"><div class="kpi-label">${icon('clipboard-check')}מבחנים שעברו</div><div class="kpi-value">${exams.filter(e => e.passed).length}<span class="small muted">/${exams.length}</span></div></div>
          <div class="kpi"><div class="kpi-label">${icon('sigma')}ממוצע ציונים</div><div class="kpi-value">${avg == null ? '—' : avg.toFixed(1)}</div><div class="kpi-sub">5 מבחנים אחרונים</div></div>
          <div class="kpi"><div class="kpi-label">${icon('flame')}רצף ימי למידה</div><div class="kpi-value">${game.dayStreak()}</div></div>
          <a class="kpi card-link" href="#/mistakes"><div class="kpi-label">${icon('clock')}שאלות לחזרה</div><div class="kpi-value">${sum.due}</div><div class="kpi-sub">${sum.activeMistakes} טעויות פעילות</div></a>
        </div>
        <section class="card card-tight">
          <div class="row between small"><b>${icon('target', 'style="width:16px;height:16px;vertical-align:-3px"')} יעד יומי: ${t.answered}/${t.goal} שאלות</b><span class="xp-pill">${icon('star', 'style="width:16px;height:16px"')}רמה ${lvl.level}</span></div>
          <div style="margin-top:8px">${ui.bar(t.goalPct, t.goalMet ? 'var(--success-border)' : undefined)}</div>
          ${t.goalMet ? `<p class="xs" style="margin:6px 0 0;color:var(--success)">✓ עמדת ביעד היומי!</p>` : ''}
        </section>
      </div>
    </div>

    <section class="section" aria-labelledby="qa-h">
      <h2 id="qa-h">פעולות מהירות</h2>
      <div class="quick-actions">
        <a class="qa primary" href="#/exam"><span class="qa-icon">${icon('clipboard-check')}</span>${active ? 'המשך מבחן' : 'התחלת מבחן'}<small>30 שאלות · 40 דקות</small></a>
        <a class="qa" href="${esc(practice.hasSession() ? '#/session' : (last?.href || '#/practice'))}"><span class="qa-icon">${icon('play')}</span>המשך תרגול<small>${esc(practice.hasSession() ? 'לסשן הפתוח' : last ? last.title : 'בחירת נושא')}</small></a>
        <a class="qa" href="#/practice/smart" style="--qa-bg:var(--primary-soft)"><span class="qa-icon">${icon('sparkles')}</span>תרגול חכם<small>מותאם אישית</small></a>
        <a class="qa" href="#/signs" style="--qa-bg:var(--warning-soft);--qa-fg:var(--warning)"><span class="qa-icon">${icon('signpost')}</span>תמרורים<small>קטלוג וזיהוי</small></a>
        <a class="qa" href="#/mistakes" style="--qa-bg:var(--error-soft);--qa-fg:var(--error)"><span class="qa-icon">${icon('notebook-pen')}</span>מחברת טעויות<small>${sum.activeMistakes} פעילות</small></a>
      </div>
    </section>

    ${rec ? `<section class="section banner info" aria-label="המלצה אישית">${icon('lightbulb')}<div class="grow"><b>המלצה אישית:</b> ${esc(rec.text)}</div><a class="btn btn-sm btn-primary" href="${rec.href}">${esc(rec.label)}</a></section>` : ''}

    <section class="section card">
      <div class="section-title"><h2>${tasks ? 'המשימות של היום' : 'תוכנית אישית'}</h2><a class="btn btn-sm btn-ghost" href="#/plan">${tasks ? 'לתוכנית המלאה' : ''}${icon('chevron-left')}</a></div>
      ${tasks ? (tasks.length ? tasks.map(tk => `<div class="plan-task"><div class="grow small"><b>${esc(tk.title)}</b>${tk.target ? `<div class="xs muted">${tk.type === 'exam' ? 'מבחן אחד' : `${Math.min(tk.done, tk.target)}/${tk.target} שאלות`}</div>` : ''}</div>${tk.target && tk.done >= tk.target ? `<span class="done-mark">${icon('circle-check')}בוצע</span>` : tk.href ? `<a class="btn btn-sm btn-outline" href="${tk.href}">התחלה</a>` : ''}</div>`).join('') : '<p class="small muted">אין משימות להיום.</p>')
        : `<p class="small muted">הגדירו מועד מבחן וזמן לימוד יומי ונבנה עבורכם תוכנית שבועית שמתעדכנת לפי הביצועים.</p><a class="btn btn-primary" href="#/plan">${icon('calendar-plus')}יצירת תוכנית</a>`}
    </section>

    <section class="section card">
      <h2>התקדמות לפי נושא</h2>
      <div class="stack">${data.categories().map(c => { const s = sum.byCat[c.key]; const acc = s.attempts ? Math.round((s.correct / s.attempts) * 100) : null; return `<a class="card-link" href="#/practice/setup?cat=${c.id}" style="padding:4px 0"><div class="row between small"><span class="row"><span class="cat-dot" style="--dot:var(--cat-${c.id})"></span><b>${esc(c.label)}</b></span><span class="muted">כיסוי ${ui.pct(s.attempted, s.total)}% · הצלחה ${acc == null ? '—' : acc + '%'}</span></div>${ui.bar(ui.pct(s.attempted, s.total), `var(--cat-${c.id})`)}</a>`; }).join('')}</div>
    </section>
  </div>`;
  ui.refreshIcons(v);
}

// ---------- פרופיל והגדרות ----------
function renderProfile(v) {
  const s = store.get('settings');
  const m = data.meta();
  const sm = data.signsMeta();
  const lvl = game.level(game.xp());
  const appMeta = store.get('meta');
  v.innerHTML = `<div class="view" style="max-width:860px">
    <div class="page-head"><div><h1 tabindex="-1">פרופיל והגדרות</h1><p>ההתקדמות נשמרת במכשיר זה בלבד</p></div></div>
    <section class="card row" style="gap:14px">
      <div class="level-ring" aria-hidden="true">${lvl.level}</div>
      <div class="grow"><b>רמה ${lvl.level}</b> · ${ui.fmtNum(game.xp())} XP<div style="margin-top:6px">${ui.bar(lvl.pct)}</div><div class="xs muted" style="margin-top:4px">${lvl.need - lvl.into} XP לרמה הבאה</div></div>
      <a class="btn btn-outline btn-sm" href="#/achievements">${icon('trophy')}הישגים</a>
    </section>
    <div class="grid grid-2 section">
      <a class="card card-link row" href="#/stats">${icon('chart-line')}<b class="grow">סטטיסטיקות</b>${icon('chevron-left')}</a>
      <a class="card card-link row" href="#/plan">${icon('calendar-days')}<b class="grow">תוכנית אישית</b>${icon('chevron-left')}</a>
      <a class="card card-link row" href="#/mistakes">${icon('notebook-pen')}<b class="grow">מחברת טעויות</b>${icon('chevron-left')}</a>
      <a class="card card-link row" href="#/achievements">${icon('trophy')}<b class="grow">הישגים</b>${icon('chevron-left')}</a>
    </div>

    <section class="card section">
      <h2>הגדרות</h2>
      <div class="switch-row"><label for="set-license"><b>דרגת רישיון</b><div class="xs muted">שינוי מסנן את המאגר ומחשב מחדש את כל המדדים</div></label>
        <select class="select" style="width:auto" id="set-license">${data.LICENSES.map(l => `<option value="${l.id}" ${s.license === l.id ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select></div>
      <div class="switch-row"><span id="lbl-theme"><b>מצב תצוגה</b></span>
        <div class="segmented" role="group" aria-labelledby="lbl-theme">${[['light', 'בהיר', 'sun'], ['dark', 'כהה', 'moon'], ['system', 'מערכת', 'monitor']].map(([k, l, ic]) => `<button data-theme-set="${k}" aria-pressed="${s.theme === k}">${icon(ic, 'style="width:16px;height:16px;vertical-align:-3px"')} ${l}</button>`).join('')}</div></div>
      <div class="switch-row"><span id="lbl-font"><b>גודל טקסט</b></span>
        <div class="segmented" role="group" aria-labelledby="lbl-font">${[[0.9, 'קטן'], [1, 'רגיל'], [1.15, 'גדול'], [1.3, 'גדול מאוד']].map(([k, l]) => `<button data-font="${k}" aria-pressed="${+s.fontScale === k}">${l}</button>`).join('')}</div></div>
      <div class="switch-row"><label for="set-goal"><b>יעד יומי</b><div class="xs muted">מספר שאלות ביום</div></label>
        <select class="select" style="width:auto" id="set-goal">${[10, 15, 20, 30, 40, 50, 75, 100].map(n => `<option value="${n}" ${s.dailyGoal === n ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="switch-row"><label for="set-shuffle"><b>ערבוב סדר התשובות</b><div class="xs muted">רק כאשר המשמעות אינה תלויה בסדר (למשל "כל התשובות נכונות")</div></label>
        <input type="checkbox" id="set-shuffle" style="width:22px;height:22px;accent-color:var(--primary)" ${s.shuffleAnswers !== false ? 'checked' : ''}></div>
    </section>

    <section class="card section">
      <h2>נתונים וגיבוי</h2>
      <div class="row">
        <button class="btn btn-outline" id="btn-export">${icon('download')}ייצוא גיבוי</button>
        <label class="btn btn-outline" for="file-import" style="cursor:pointer">${icon('upload')}שחזור מגיבוי</label>
        <input type="file" id="file-import" accept="application/json,.json" class="sr-only">
        <button class="btn btn-outline" id="btn-offline">${icon('cloud-download')}שמירה לשימוש ללא אינטרנט</button>
        <button class="btn btn-danger" id="btn-reset">${icon('trash-2')}איפוס התקדמות</button>
      </div>
      <p class="xs muted" id="offline-status" aria-live="polite" style="margin-top:8px"></p>
    </section>

    <section class="card section">
      <h2>אודות ומקורות</h2>
      <p class="small">כל השאלות, התשובות והתמונות לקוחות מ<a href="${esc(m.datasetUrl)}" target="_blank" rel="noopener">${esc(m.datasetTitle)}</a> של משרד התחבורה והבטיחות בדרכים, המתפרסם ב-data.gov.il ברישיון ${esc(m.license)}. התשובה הרשמית היא מקור האמת.</p>
      <ul class="small muted" style="padding-inline-start:18px">
        <li>גרסת מאגר: ${esc(m.sourceVersion)} (עדכון אחרון של המשאב: ${ui.fmtDate(Date.parse(m.resourceLastModified))}) · יובא: ${ui.fmtDate(Date.parse(m.importedAt))}</li>
        <li>${ui.fmtNum(data.allQuestions().length)} שאלות תקינות בכל הדרגות; ${ui.fmtNum(data.pool().length)} לרישיון ${esc(data.license())}.</li>
        ${sm?.source ? `<li>מרכז התמרורים: ${esc(sm.source.title)}, ${esc(sm.source.publisher)}, ${esc(sm.source.edition)} (${esc(sm.source.citation)}) – ${ui.fmtNum(data.signs().length)} תמרורים; מספר, פירוש, תחולה וחלוקה לחלקים כפי שבלוח. הקישור בין שאלות המאגר לתמרורים נעשה לפי מספר התמרור בתשובה, השוואת תמונות ובדיקה ידנית.</li>` : ''}
        <li>תתי-נושאים בחוקי תנועה, בטיחות והכרת הרכב סווגו אוטומטית לפי מילות מפתח (אינם סיווג רשמי). בתמרורים – לפי חלקי לוח התמרורים.</li>
        <li>הסברים מוצגים רק אם אומתו. כרגע אין הסברים מאומתים, ולכן מוצגת התשובה הרשמית בלבד.</li>
        <li>מד המוכנות משקף התקדמות ואינו הסתברות מוכחת למעבר המבחן.</li>
        <li>מידע רשמי: <a href="https://www.gov.il/he/service/apply_for_new_driver_drivers_license" target="_blank" rel="noopener">הוצאת רישיון נהיגה</a> · <a href="https://www.gov.il/he/pages/theory_learning" target="_blank" rel="noopener">חומר לימוד תאוריה</a></li>
      </ul>
      <p class="xs muted">Theory Pro 1.0 · מבנה נתונים v${store.SCHEMA_VERSION}${appMeta.previousDataVersion ? ` · המאגר עודכן מ-${esc(appMeta.previousDataVersion)}, ההיסטוריה נשמרה` : ''}</p>
    </section>
  </div>`;
  ui.refreshIcons(v);

  const rerender = () => { renderNav('profile'); renderProfile(v); };
  v.onclick = async e => {
    const th = e.target.closest('[data-theme-set]'); if (th) { store.update('settings', x => { x.theme = th.dataset.themeSet; }); applyTheme(); rerender(); return; }
    const fs = e.target.closest('[data-font]'); if (fs) { store.update('settings', x => { x.fontScale = +fs.dataset.font; }); applyTheme(); rerender(); return; }
    if (e.target.closest('#btn-export')) { ui.download(`theory-pro-backup-${store.dayKey()}.json`, JSON.stringify(store.exportBackup(), null, 1)); ui.toast('קובץ הגיבוי נשמר'); }
    if (e.target.closest('#btn-reset')) {
      if (await ui.confirmDialog('איפוס התקדמות', 'כל ההתקדמות, המבחנים, הטעויות וההישגים יימחקו מהמכשיר. לא ניתן לבטל פעולה זו. מומלץ לייצא גיבוי קודם.', { okLabel: 'מחיקה', danger: true })) {
        store.resetProgress(); ui.toast('ההתקדמות אופסה'); rerender();
      }
    }
    if (e.target.closest('#btn-offline')) downloadOffline(v.querySelector('#offline-status'));
  };
  v.onchange = async e => {
    if (e.target.id === 'set-license') {
      store.update('settings', x => { x.license = e.target.value; });
      data.setLicense(e.target.value);
      ui.toast(`המאגר סונן לרישיון ${e.target.value} – ${data.pool().length} שאלות`);
      rerender();
    }
    if (e.target.id === 'set-goal') { store.update('settings', x => { x.dailyGoal = +e.target.value; }); renderNav('profile'); }
    if (e.target.id === 'set-shuffle') store.update('settings', x => { x.shuffleAnswers = e.target.checked; });
    if (e.target.id === 'file-import' && e.target.files[0]) {
      try {
        const obj = JSON.parse(await e.target.files[0].text());
        if (await ui.confirmDialog('שחזור מגיבוי', `הנתונים הנוכחיים יוחלפו בגיבוי מ-${ui.fmtDate(Date.parse(obj.exportedAt), true)}.`, { okLabel: 'שחזור' })) {
          store.importBackup(obj); data.setLicense(store.get('settings').license); applyTheme(); ui.toast('הגיבוי שוחזר בהצלחה'); rerender();
        }
      } catch (err) { ui.toast(err.message || 'קריאת הקובץ נכשלה', { iconName: 'triangle-alert' }); }
      e.target.value = '';
    }
  };
}

async function downloadOffline(statusEl) {
  if (!('caches' in window) || !navigator.serviceWorker?.controller) {
    statusEl.textContent = 'מצב לא מקוון זמין רק כשהאפליקציה מוגשת משרת (http/https) ולאחר טעינה מלאה. נסו לרענן את הדף.';
    return;
  }
  const urls = [...new Set(data.pool().map(q => q.imageUrl).filter(Boolean))];
  const cache = await caches.open('theorypro-images-v1');
  let done = 0, failed = 0;
  statusEl.textContent = `שומר ${urls.length} תמונות…`;
  const queue = [...urls];
  await Promise.all(Array.from({ length: 6 }, async () => {
    while (queue.length) {
      const u = queue.shift();
      try { if (!(await cache.match(u))) { const r = await fetch(u); if (r.ok) await cache.put(u, r); else failed++; } } catch { failed++; }
      done++;
      if (done % 25 === 0) statusEl.textContent = `נשמרו ${done}/${urls.length} תמונות…`;
    }
  }));
  statusEl.textContent = failed ? `נשמרו ${done - failed} תמונות, ${failed} נכשלו. נסו שוב כשיש חיבור.` : `✓ כל ${urls.length} התמונות והנתונים זמינים כעת גם ללא אינטרנט.`;
}

// ---------- הישגים ----------
function renderAchievements(v) {
  const un = game.unlocked();
  const lvl = game.level(game.xp());
  const g = store.get('gamification');
  const t = game.today();
  v.innerHTML = `<div class="view" style="max-width:860px">
    <div class="page-head"><div><h1 tabindex="-1">הישגים</h1><p>${Object.keys(un).length} מתוך ${game.ACHIEVEMENTS.length} הישגים</p></div></div>
    <div class="grid grid-3">
      <div class="kpi"><div class="kpi-label">${icon('star')}XP</div><div class="kpi-value">${ui.fmtNum(game.xp())}</div><div class="kpi-sub">רמה ${lvl.level}</div></div>
      <div class="kpi"><div class="kpi-label">${icon('flame')}רצף ימים</div><div class="kpi-value">${game.dayStreak()}</div></div>
      <div class="kpi"><div class="kpi-label">${icon('zap')}רצף תשובות</div><div class="kpi-value">${g.answerStreak}</div><div class="kpi-sub">שיא: ${g.bestAnswerStreak}</div></div>
    </div>
    <section class="card section"><div class="row between small"><b>יעד יומי</b><span>${t.answered}/${t.goal}</span></div><div style="margin-top:8px">${ui.bar(t.goalPct)}</div>
      <p class="xs muted" style="margin:8px 0 0">נקודות: ${game.XP.correct} לתשובה נכונה · ${game.XP.wrong} לניסיון · ${game.XP.learned} לטעות שנלמדה · ${game.XP.examDone} למבחן · ${game.XP.examPassed} למעבר · ${game.XP.examPerfect} למבחן מושלם</p></section>
    <div class="grid grid-2-lg section">
      ${game.ACHIEVEMENTS.map(a => `<div class="ach ${un[a.id] ? 'unlocked' : 'locked'}"><div class="ach-icon">${icon(un[a.id] ? a.icon : 'lock')}</div><div class="grow"><b>${esc(a.title)}</b><div class="xs muted">${esc(a.desc)}</div></div>${un[a.id] ? `<span class="badge success">${icon('check')}${ui.fmtDate(un[a.id])}</span>` : '<span class="badge">נעול</span>'}</div>`).join('')}
    </div>
  </div>`;
  ui.refreshIcons(v);
}

// ---------- אתחול ----------
async function init() {
  applyTheme();
  try {
    await data.loadData();
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="view">${ui.emptyState('wifi-off', 'טעינת המאגר נכשלה', location.protocol === 'file:' ? 'יש להפעיל את האפליקציה דרך שרת מקומי (ראו README) ולא כקובץ.' : 'בדקו את החיבור ונסו שוב.', '<button class="btn btn-primary" onclick="location.reload()">ניסיון חוזר</button>')}</div>`;
    ui.refreshIcons(view);
    return;
  }
  if (!store.storageAvailable()) ui.toast('האחסון המקומי חסום – ההתקדמות לא תישמר', { iconName: 'triangle-alert', timeout: 6000 });
  window.addEventListener('tp:storage-error', () => ui.toast('השמירה נכשלה – ייתכן שהאחסון מלא. מומלץ לייצא גיבוי.', { iconName: 'triangle-alert', timeout: 6000 }));
  window.addEventListener('hashchange', route);
  game.check();
  route();
  // בדיקה גלובלית לפקיעת זמן המבחן גם כשהמשתמש במסך אחר
  setInterval(() => {
    if (parseHash().name === 'exam') return;
    const rec = exam.checkExpiry();
    if (rec) { ui.toast('זמן המבחן הסתיים – המבחן הוגש אוטומטית', { iconName: 'alarm-clock', timeout: 5000 }); navigate(`#/results/${rec.examId}?auto=1`); }
  }, 5000);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('service-worker.js').catch(err => console.warn('SW', err));
  }
}

init();
