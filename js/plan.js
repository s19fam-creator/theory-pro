// Theory Pro – תוכנית לימוד אישית, מתעדכנת לפי ביצועים
import * as store from './storage.js';
import * as data from './data.js';
import * as ui from './ui.js';
import * as al from './adaptive-learning.js';
import { examsForLicense } from './readiness.js';

const { esc, icon } = ui;
const DAY = 86400000;
const LEVELS = [['beginner', 'מתחיל/ה – עוד לא למדתי'], ['intermediate', 'בינוני – למדתי חלק'], ['advanced', 'מתקדם/ת – לקראת המבחן']];

function startOfDay(d = new Date()) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }

/** בונה תוכנית ל-7 הימים הקרובים (או עד מועד המבחן) */
export function buildPlan(plan) {
  if (!plan) return null;
  const sum = al.summarize();
  const today = startOfDay();
  const examDay = plan.examDate ? startOfDay(new Date(plan.examDate)) : null;
  const daysLeft = examDay ? Math.round((examDay - today) / DAY) : null;
  const avgSec = sum.avgTime || 40;
  const perDay = Math.max(10, Math.round((plan.dailyMinutes * 60) / (avgSec + 8)));
  const weak = al.weakCategories(sum).map(c => c.key);
  const needDiagnosis = sum.attempted < 30;
  const exams = examsForLicense();
  const simEvery = daysLeft == null ? 3 : daysLeft <= 7 ? 1 : daysLeft <= 21 ? 2 : 3;
  const levelBoost = plan.level === 'advanced' ? 1 : plan.level === 'beginner' ? -1 : 0;
  const horizon = daysLeft == null ? 7 : Math.max(1, Math.min(7, daysLeft + 1));
  // סבב נושאים – החלש ביותר מופיע לעתים קרובות יותר
  const rotation = [weak[0], weak[1], weak[0], weak[2], weak[0], weak[3] || weak[1], weak[1]].filter(Boolean);

  const days = [];
  for (let i = 0; i < horizon; i++) {
    const date = new Date(today.getTime() + i * DAY);
    const tasks = [];
    const isExamDay = daysLeft != null && i === daysLeft;
    if (isExamDay) { tasks.push({ type: 'note', title: 'יום המבחן – בהצלחה! חזרה קלה על טעויות בלבד', target: 0 }); days.push({ date, tasks }); continue; }
    let budget = perDay;
    if (i === 0 && needDiagnosis) {
      tasks.push({ type: 'smart', title: 'אבחון: תרגול חכם מכל הנושאים', target: Math.min(20, budget), href: '#/practice/smart' });
      budget -= Math.min(20, budget);
    }
    if (sum.activeMistakes > 0 || sum.due > 0) {
      const n = Math.max(5, Math.round(perDay * 0.25));
      tasks.push({ type: 'mistakes', title: 'חזרה על טעויות', target: n, href: '#/mistakes' });
      budget -= n;
    }
    const cat = rotation[i % rotation.length];
    const c = data.category(cat);
    if (budget > 0 && c) {
      tasks.push({ type: 'topic', category: cat, title: `${c.label}${c.key === 'תמרורים' ? ' (כולל מרכז התמרורים)' : ''}`, target: Math.max(5, Math.round(budget * 0.8)), href: `#/practice/setup?cat=${c.id}` });
    }
    const simDay = !needDiagnosis || i > 0 ? ((i + (exams.length % simEvery)) % Math.max(1, simEvery - levelBoost)) === 0 : false;
    if (simDay && !(plan.level === 'beginner' && sum.coverage < 20 && i < 3)) tasks.push({ type: 'exam', title: 'סימולציית מבחן (40 דק\')', target: 1, href: '#/exam' });
    days.push({ date, tasks });
  }
  return { days, daysLeft, perDay, weak, needDiagnosis };
}

/** התקדמות במשימות היום לפי יומן הפעילות */
function taskDone(task, dayKey) {
  const a = store.get('activity')[dayKey];
  if (!a) return 0;
  const m = a.modes || {};
  if (task.type === 'smart') return m.smart || 0;
  if (task.type === 'mistakes') return m.mistakes || 0;
  if (task.type === 'topic') return (m[`topic:${task.category}`] || 0) + (task.category === 'תמרורים' ? m.signs || 0 : 0);
  if (task.type === 'exam') return m.exam || 0;
  return 0;
}

export function todayTasks() {
  const plan = store.get('plan');
  const built = buildPlan(plan);
  if (!built) return null;
  const k = store.dayKey();
  return built.days[0].tasks.map(t => ({ ...t, done: taskDone(t, k) }));
}

export function renderPlan(view, { navigate }) {
  const plan = store.get('plan');
  const settings = store.get('settings');
  const editing = !plan || view._editing;

  if (editing) {
    const p = plan || { examDate: '', dailyMinutes: 30, license: settings.license, level: 'beginner' };
    view.innerHTML = `<div class="view" style="max-width:720px">
      <div class="page-head"><div><h1 tabindex="-1">תוכנית לימוד אישית</h1><p>כמה פרטים, ונבנה תוכנית שבועית שמתעדכנת לפי הביצועים שלך</p></div></div>
      <form class="card stack" id="plan-form">
        <label class="field"><span class="label">מועד המבחן (אם נקבע)</span><input class="input" type="date" name="examDate" value="${esc(p.examDate || '')}" min="${store.dayKey()}"></label>
        <label class="field"><span class="label">זמן לימוד יומי</span><select class="select" name="dailyMinutes">${[15, 30, 45, 60, 90].map(m => `<option value="${m}" ${+p.dailyMinutes === m ? 'selected' : ''}>${m} דקות</option>`).join('')}</select></label>
        <label class="field"><span class="label">דרגת רישיון</span><select class="select" name="license">${data.LICENSES.map(l => `<option value="${l.id}" ${p.license === l.id ? 'selected' : ''}>${esc(l.label)}</option>`).join('')}</select></label>
        <fieldset class="field" style="border:0;padding:0;margin:0"><legend class="label">רמת ידע נוכחית</legend>
          ${LEVELS.map(([v, l]) => `<label class="check"><input type="radio" name="level" value="${v}" ${p.level === v ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</fieldset>
        <div class="row"><button class="btn btn-primary" type="submit">${icon('calendar-check')}${plan ? 'עדכון התוכנית' : 'יצירת תוכנית'}</button>${plan ? '<button class="btn btn-ghost" type="button" id="cancel">ביטול</button>' : ''}</div>
      </form>
    </div>`;
    ui.refreshIcons(view);
    view.querySelector('#plan-form').onsubmit = e => {
      e.preventDefault();
      const f = new FormData(e.target);
      const np = { examDate: f.get('examDate') || null, dailyMinutes: +f.get('dailyMinutes'), license: f.get('license'), level: f.get('level') || 'beginner', createdAt: plan?.createdAt || Date.now(), updatedAt: Date.now() };
      store.set('plan', np);
      if (np.license !== settings.license) { store.update('settings', s => { s.license = np.license; }); data.setLicense(np.license); ui.toast(`דרגת הרישיון עודכנה ל-${np.license}`); }
      const goal = Math.max(10, Math.round((np.dailyMinutes * 60) / 48));
      store.update('settings', s => { s.dailyGoal = goal; });
      view._editing = false;
      renderPlan(view, { navigate });
      ui.toast('התוכנית נשמרה');
    };
    view.querySelector('#cancel')?.addEventListener('click', () => { view._editing = false; renderPlan(view, { navigate }); });
    return;
  }

  const built = buildPlan(plan);
  const todayKey = store.dayKey();
  view.innerHTML = `<div class="view" style="max-width:860px">
    <div class="page-head"><div><h1 tabindex="-1">התוכנית שלי</h1>
      <p>${built.daysLeft != null ? (built.daysLeft >= 0 ? `${built.daysLeft} ימים למבחן` : 'מועד המבחן עבר – עדכנו מועד חדש') : 'לא נקבע מועד מבחן'} · ${plan.dailyMinutes} דק' ביום (כ-${built.perDay} שאלות) · רישיון ${esc(plan.license)}</p></div>
      <button class="btn btn-outline" id="edit">${icon('pencil')}עריכה</button></div>
    <div class="banner info">${icon('refresh-cw')}<div class="grow small">התוכנית מחושבת מחדש בכל כניסה לפי הביצועים: נושאים חלשים (${built.weak.slice(0, 2).map(k => esc(data.catLabel(k))).join(', ')}) מקבלים יותר זמן, וככל שהמבחן מתקרב נוספות סימולציות.</div></div>
    <div class="stack section">
      ${built.days.map((d, i) => {
        const k = store.dayKey(d.date);
        return `<section class="plan-day ${k === todayKey ? 'today' : ''}" aria-label="${d.date.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' })}">
          <div class="row between"><h3 style="margin:0">${k === todayKey ? 'היום · ' : ''}${d.date.toLocaleDateString('he-IL', { weekday: 'long', day: 'numeric', month: 'numeric' })}</h3>${i === 0 ? '' : ''}</div>
          ${d.tasks.length ? d.tasks.map(t => {
            const done = k === todayKey ? taskDone(t, k) : 0;
            const complete = t.target && done >= t.target;
            return `<div class="plan-task">${icon(t.type === 'exam' ? 'clipboard-check' : t.type === 'mistakes' ? 'notebook-pen' : t.type === 'smart' ? 'sparkles' : t.type === 'note' ? 'party-popper' : 'book-open', 'style="width:20px;height:20px;flex:none;color:var(--text-3)"')}
              <div class="grow"><div class="small" style="font-weight:700">${esc(t.title)}</div>${t.target ? `<div class="xs muted">${t.type === 'exam' ? 'מבחן אחד' : `${t.target} שאלות`}${k === todayKey && t.type !== 'exam' ? ` · בוצעו ${done}` : ''}</div>` : ''}</div>
              ${complete ? `<span class="done-mark">${icon('circle-check')}בוצע</span>` : (k === todayKey && t.href ? `<a class="btn btn-sm btn-primary" href="${esc(t.href)}">התחלה</a>` : '')}</div>`;
          }).join('') : '<p class="small muted">יום מנוחה</p>'}
        </section>`;
      }).join('')}
    </div>
  </div>`;
  ui.refreshIcons(view);
  view.querySelector('#edit').onclick = () => { view._editing = true; renderPlan(view, { navigate }); };
}
