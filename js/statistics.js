// Theory Pro – סטטיסטיקות (נתונים אמיתיים בלבד; מצב ריק כשאין נתונים)
import * as store from './storage.js';
import * as data from './data.js';
import * as ui from './ui.js';
import * as al from './adaptive-learning.js';
import { examsForLicense, PASS_MARK } from './readiness.js';

const { esc, icon } = ui;
let charts = [];

const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();

function baseOptions(extra = {}) {
  const text2 = css('--text-2'), grid = css('--chart-grid'), surface = css('--surface'), text = css('--text');
  return {
    responsive: true, maintainAspectRatio: false, animation: { duration: 300 },
    locale: 'he-IL',
    interaction: { mode: 'index', intersect: false },
    plugins: {
      legend: { display: false },
      tooltip: { rtl: true, textDirection: 'rtl', backgroundColor: surface, titleColor: text, bodyColor: text, borderColor: grid, borderWidth: 1, padding: 10, displayColors: true, boxPadding: 4 },
    },
    scales: {
      x: { reverse: true, grid: { display: false }, ticks: { color: text2, font: { family: 'Heebo' } }, border: { color: grid } },
      y: { position: 'right', grid: { color: grid }, ticks: { color: text2, font: { family: 'Heebo' } }, border: { display: false }, beginAtZero: true },
    },
    ...extra,
  };
}

function chartBlock(id, title, hasData, emptyText, tableHTML, note = '') {
  return `<section class="card chart-card">
    <div class="row between"><h2 style="margin:0">${esc(title)}</h2>${hasData && tableHTML ? `<button class="btn btn-sm btn-ghost table-toggle" data-table="${id}" aria-expanded="false">${icon('table')}טבלה</button>` : ''}</div>
    ${note ? `<p class="xs muted" style="margin:2px 0 6px">${note}</p>` : ''}
    ${hasData ? `<div class="chart-box"><canvas id="${id}" role="img" aria-label="${esc(title)}"></canvas></div><div class="table-wrap hidden" id="${id}-table">${tableHTML}</div>` : `<div class="chart-empty">${esc(emptyText)}</div>`}
  </section>`;
}

export function renderStats(view) {
  charts.forEach(c => c.destroy()); charts = [];
  const sum = al.summarize();
  const exams = examsForLicense();
  const act = store.get('activity');
  const totalSeconds = Object.values(act).reduce((s, d) => s + (d.seconds || 0), 0);

  // פעילות 30 יום
  const days = [];
  for (let i = 29; i >= 0; i--) { const d = new Date(); d.setDate(d.getDate() - i); const k = store.dayKey(d); days.push({ k, label: `${d.getDate()}/${d.getMonth() + 1}`, n: act[k]?.answered || 0, c: act[k]?.correct || 0 }); }
  const hasActivity = days.some(d => d.n > 0);
  const cats = data.categories().map(c => ({ c, s: sum.byCat[c.key] || { attempts: 0, correct: 0, total: 0, attempted: 0 } }));
  const hasCat = cats.some(x => x.s.attempts > 0);
  const repeated = al.mistakesList().filter(x => x.p.wrongAttempts >= 2).sort((a, b) => b.p.wrongAttempts - a.p.wrongAttempts).slice(0, 10);
  const levelColors = { new: css('--surface-3'), weak: css('--seq-1'), learning: css('--seq-2'), good: css('--seq-4'), mastered: css('--seq-6'), refresh: css('--seq-3') };

  view.innerHTML = `<div class="view">
    <div class="page-head"><div><h1 tabindex="-1">סטטיסטיקות</h1><p>רישיון ${esc(data.license())} · מבוסס על הפעילות שלך בלבד</p></div></div>
    <div class="grid grid-3 kpi-grid">
      <div class="kpi"><div class="kpi-label">${icon('list-checks')}תשובות</div><div class="kpi-value">${ui.fmtNum(sum.attempts)}</div><div class="kpi-sub">${ui.fmtNum(sum.correct)} נכונות</div></div>
      <div class="kpi"><div class="kpi-label">${icon('target')}אחוז הצלחה</div><div class="kpi-value">${ui.fmtPct(sum.accuracy)}</div></div>
      <div class="kpi"><div class="kpi-label">${icon('database')}כיסוי המאגר</div><div class="kpi-value">${ui.fmtPct(sum.coverage)}</div><div class="kpi-sub">${sum.attempted} מתוך ${sum.total}</div></div>
      <div class="kpi"><div class="kpi-label">${icon('timer')}זמן ממוצע לשאלה</div><div class="kpi-value">${sum.avgTime ? sum.avgTime.toFixed(1) + ' שנ\'' : '—'}</div></div>
      <div class="kpi"><div class="kpi-label">${icon('hourglass')}זמן למידה מצטבר</div><div class="kpi-value">${totalSeconds ? ui.fmtMinutes(totalSeconds) : '—'}</div></div>
      <div class="kpi"><div class="kpi-label">${icon('clipboard-check')}מבחנים</div><div class="kpi-value">${exams.length}</div><div class="kpi-sub">${exams.filter(e => e.passed).length} עברו</div></div>
    </div>
    <div class="grid grid-2-lg section">
      ${chartBlock('ch-exams', 'ציוני מבחנים לאורך זמן', exams.length > 0, 'עדיין אין מבחנים. השלימו סימולציה כדי לראות את הגרף.',
        `<table class="table"><thead><tr><th>תאריך</th><th class="num">ציון</th><th>סטטוס</th></tr></thead><tbody>${exams.map(e => `<tr><td>${ui.fmtDate(e.completedAt, true)}</td><td class="num">${e.correctAnswers}/30</td><td>${e.passed ? '✓ עבר' : '✗ נכשל'}</td></tr>`).join('')}</tbody></table>`, `קו מקווקו = סף מעבר (${PASS_MARK})`)}
      ${chartBlock('ch-cats', 'הצלחה לפי נושא', hasCat, 'עדיין אין תרגולים.',
        `<table class="table"><thead><tr><th>נושא</th><th class="num">הצלחה</th><th class="num">ניסיונות</th></tr></thead><tbody>${cats.map(x => `<tr><td>${esc(x.c.label)}</td><td class="num">${x.s.attempts ? ui.pct(x.s.correct, x.s.attempts) + '%' : '—'}</td><td class="num">${x.s.attempts}</td></tr>`).join('')}</tbody></table>`)}
      <section class="card chart-card"><h2>כיסוי המאגר לפי נושא</h2>
        <div class="stack" style="margin-top:12px">${cats.map(x => `<div><div class="row between small"><span class="row"><span class="cat-dot" style="--dot:var(--cat-${x.c.id})"></span>${esc(x.c.label)}</span><b>${x.s.attempted}/${x.s.total} · ${ui.pct(x.s.attempted, x.s.total)}%</b></div>${ui.bar(ui.pct(x.s.attempted, x.s.total), `var(--cat-${x.c.id})`)}</div>`).join('')}
        <div><div class="row between small"><b>סה"כ</b><b>${sum.attempted}/${sum.total} · ${ui.fmtPct(sum.coverage)}</b></div>${ui.bar(sum.coverage)}</div></div>
      </section>
      ${chartBlock('ch-levels', 'התפלגות רמות שליטה', sum.attempted > 0, 'עדיין אין שאלות שנענו.',
        `<table class="table"><thead><tr><th>רמה</th><th class="num">שאלות</th></tr></thead><tbody>${al.LEVEL_KEYS.map(k => `<tr><td>${al.LEVELS[k].label}</td><td class="num">${sum.levels[k]}</td></tr>`).join('')}</tbody></table>`)}
      ${chartBlock('ch-activity', 'פעילות יומית – 30 ימים אחרונים', hasActivity, 'עדיין אין פעילות.',
        `<table class="table"><thead><tr><th>יום</th><th class="num">תשובות</th><th class="num">נכונות</th></tr></thead><tbody>${days.filter(d => d.n).map(d => `<tr><td>${d.label}</td><td class="num">${d.n}</td><td class="num">${d.c}</td></tr>`).join('')}</tbody></table>`)}
      <section class="card chart-card"><h2>טעויות חוזרות</h2>
        ${repeated.length ? `<div class="list" style="margin-top:10px">${repeated.map(({ q, p }) => `<div class="list-item"><span class="badge error">${p.wrongAttempts}×</span><div class="grow small">${esc(q.question)}</div></div>`).join('')}</div><a class="btn btn-sm btn-outline section" href="#/mistakes">למחברת הטעויות</a>` : `<div class="chart-empty">אין שאלות שנכשלו פעמיים ומעלה.</div>`}
      </section>
    </div>
    ${exams.length ? `<section class="section card"><h2>היסטוריית מבחנים</h2><div class="list">${[...exams].reverse().map(e => `<a class="list-item card-link" href="#/results/${esc(e.examId)}">${icon(e.passed ? 'circle-check' : 'circle-x', `style="width:22px;height:22px;flex:none;color:${e.passed ? 'var(--success)' : 'var(--error)'}"`)}<div class="grow"><div class="title">${e.correctAnswers}/30 · ${e.passed ? 'עבר' : 'נכשל'}</div><div class="xs muted">${ui.fmtDate(e.completedAt, true)} · ${ui.fmtDuration(e.durationSeconds)}</div></div>${icon('chevron-left')}</a>`).join('')}</div></section>` : ''}
  </div>`;
  ui.refreshIcons(view);

  view.onclick = e => {
    const b = e.target.closest('[data-table]');
    if (b) { const t = view.querySelector(`#${b.dataset.table}-table`); const open = t.classList.toggle('hidden'); b.setAttribute('aria-expanded', String(!open)); }
  };

  if (!window.Chart) return;
  const primary = css('--cat-rules');
  if (exams.length) {
    charts.push(new Chart(view.querySelector('#ch-exams'), {
      type: 'line',
      data: {
        labels: exams.map((e, i) => `${i + 1}`),
        datasets: [
          { label: 'ציון', data: exams.map(e => e.correctAnswers), borderColor: primary, backgroundColor: primary, borderWidth: 2, pointRadius: 4, pointHoverRadius: 6, tension: 0.25 },
          { label: 'סף מעבר', data: exams.map(() => PASS_MARK), borderColor: css('--text-3'), borderDash: [6, 4], borderWidth: 1.5, pointRadius: 0, pointHoverRadius: 0 },
        ],
      },
      options: baseOptions({ scales: { ...baseOptions().scales, y: { ...baseOptions().scales.y, min: 0, max: 30, ticks: { ...baseOptions().scales.y.ticks, stepSize: 5 } } }, plugins: { ...baseOptions().plugins, tooltip: { ...baseOptions().plugins.tooltip, callbacks: { title: it => `מבחן ${it[0].label} · ${ui.fmtDate(exams[it[0].dataIndex].completedAt)}` } } } }),
    }));
  }
  if (hasCat) {
    charts.push(new Chart(view.querySelector('#ch-cats'), {
      type: 'bar',
      data: { labels: cats.map(x => x.c.label), datasets: [{ label: 'הצלחה (%)', data: cats.map(x => (x.s.attempts ? Math.round((x.s.correct / x.s.attempts) * 100) : 0)), backgroundColor: cats.map(x => css(`--cat-${x.c.id}`)), borderRadius: 4, borderSkipped: 'start', maxBarThickness: 28 }] },
      options: baseOptions({ indexAxis: 'y', interaction: { mode: 'nearest', intersect: true }, scales: { x: { ...baseOptions().scales.x, reverse: true, min: 0, max: 100, grid: { color: css('--chart-grid') } }, y: { ...baseOptions().scales.y, grid: { display: false } } }, plugins: { ...baseOptions().plugins, tooltip: { ...baseOptions().plugins.tooltip, callbacks: { label: it => `הצלחה ${it.raw}% (${cats[it.dataIndex].s.attempts} ניסיונות)` } } } }),
    }));
  }
  if (sum.attempted > 0) {
    charts.push(new Chart(view.querySelector('#ch-levels'), {
      type: 'bar',
      data: { labels: al.LEVEL_KEYS.map(k => al.LEVELS[k].label), datasets: [{ label: 'שאלות', data: al.LEVEL_KEYS.map(k => sum.levels[k]), backgroundColor: al.LEVEL_KEYS.map(k => levelColors[k]), borderColor: css('--border'), borderWidth: 1, borderRadius: 4, maxBarThickness: 40 }] },
      options: baseOptions({ interaction: { mode: 'nearest', intersect: true } }),
    }));
  }
  if (hasActivity) {
    charts.push(new Chart(view.querySelector('#ch-activity'), {
      type: 'bar',
      data: { labels: days.map(d => d.label), datasets: [{ label: 'תשובות', data: days.map(d => d.n), backgroundColor: primary, borderRadius: 4, maxBarThickness: 14 }] },
      options: baseOptions({ plugins: { ...baseOptions().plugins, tooltip: { ...baseOptions().plugins.tooltip, callbacks: { label: it => `${it.raw} תשובות · ${days[it.dataIndex].c} נכונות` } } } }),
    }));
  }
  return () => { charts.forEach(c => c.destroy()); charts = []; };
}
