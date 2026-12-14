// Theory Pro – עזרי ממשק: אסקייפ, אייקונים, הודעות, חלונות, רכיב שאלה
import * as data from './data.js';

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const icon = (name, attrs = '') => `<i data-lucide="${name}" aria-hidden="true" ${attrs}></i>`;
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export function refreshIcons(root = document) {
  if (window.lucide) window.lucide.createIcons({ attrs: { 'aria-hidden': 'true', focusable: 'false' }, nameAttr: 'data-lucide', root });
}

export const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);
export const fmtPct = v => (v == null || Number.isNaN(v) ? '—' : `${Math.round(v)}%`);
export const fmtNum = n => new Intl.NumberFormat('he-IL').format(n);
export function fmtDuration(sec) {
  sec = Math.max(0, Math.round(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (h) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
export function fmtMinutes(sec) {
  const m = Math.round(sec / 60);
  if (m < 60) return `${m} דק'`;
  return `${Math.floor(m / 60)} שע' ${m % 60} דק'`;
}
export function fmtDate(ts, withTime = false) {
  if (!ts) return '—';
  const d = new Date(ts);
  return d.toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric', year: '2-digit', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}) });
}
export function fmtRelative(ts) {
  if (!ts) return '—';
  const diff = ts - Date.now();
  const day = 86400000;
  if (Math.abs(diff) < 3600000) return diff <= 0 ? 'עכשיו' : 'בעוד פחות משעה';
  const days = Math.round(diff / day);
  if (days === 0) return diff > 0 ? 'היום' : 'היום';
  if (days > 0) return days === 1 ? 'מחר' : `בעוד ${days} ימים`;
  return days === -1 ? 'אתמול' : `לפני ${-days} ימים`;
}

export function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------- הודעות ----------
export function toast(msg, { type = 'info', iconName = 'info', timeout = 3200 } = {}) {
  const box = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.setAttribute('role', 'status');
  el.innerHTML = `${icon(iconName)}<span>${esc(msg)}</span>`;
  box.appendChild(el);
  refreshIcons(el);
  setTimeout(() => el.remove(), timeout);
}

export function announce(msg) {
  const el = document.getElementById('sr-live');
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 30);
}

// ---------- חלון קופץ נגיש ----------
export function modal({ title = '', body = '', actions = [], wide = false, className = '', onClose } = {}) {
  const prev = document.activeElement;
  const back = document.createElement('div');
  back.className = 'modal-backdrop';
  const id = 'm' + Math.random().toString(36).slice(2, 8);
  back.innerHTML = `<div class="modal ${wide ? 'wide' : ''} ${className}" role="dialog" aria-modal="true" ${title ? `aria-labelledby="${id}"` : 'aria-label="חלון"'}>
    ${title ? `<div class="modal-head"><h2 id="${id}">${esc(title)}</h2><button class="icon-btn" data-close aria-label="סגירה">${icon('x')}</button></div>` : ''}
    <div class="modal-body">${body}</div>
    ${actions.length ? `<div class="modal-actions">${actions.map((a, i) => `<button class="btn ${a.className || ''}" data-action="${i}">${a.icon ? icon(a.icon) : ''}${esc(a.label)}</button>`).join('')}</div>` : ''}
  </div>`;
  document.body.appendChild(back);
  refreshIcons(back);
  const dlg = back.querySelector('.modal');
  const close = (result) => {
    back.remove();
    document.removeEventListener('keydown', onKey, true);
    if (prev && prev.focus) prev.focus();
    onClose && onClose(result);
  };
  const focusables = () => [...dlg.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter(e => !e.disabled);
  function onKey(e) {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(null); }
    if (e.key === 'Tab') {
      const f = focusables(); if (!f.length) return;
      const first = f[0], last = f[f.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  }
  document.addEventListener('keydown', onKey, true);
  back.addEventListener('click', e => {
    if (e.target === back || e.target.closest('[data-close]')) close(null);
    const a = e.target.closest('[data-action]');
    if (a) { const act = actions[+a.dataset.action]; const r = act.onClick ? act.onClick(dlg) : undefined; if (r !== false) close(act.value ?? true); }
  });
  setTimeout(() => (focusables().find(e => e.matches('.btn-primary')) || focusables()[0] || dlg).focus(), 20);
  return { el: dlg, close };
}

export function confirmDialog(title, text, { okLabel = 'אישור', cancelLabel = 'ביטול', danger = false } = {}) {
  return new Promise(resolve => {
    modal({
      title, body: `<p>${esc(text)}</p>`,
      actions: [
        { label: cancelLabel, className: 'btn-outline', value: false },
        { label: okLabel, className: danger ? 'btn-danger' : 'btn-primary', value: true },
      ],
      onClose: r => resolve(!!r),
    });
  });
}

export function zoomImage(src, alt) {
  modal({ body: `<img src="${esc(src)}" alt="${esc(alt || 'תמונה מוגדלת')}">`, className: 'zoom-modal', actions: [{ label: 'סגירה', className: 'btn-outline' }] });
}

// ---------- רכיבי שאלה ----------
const KEYS = ['א', 'ב', 'ג', 'ד'];
export const answerKey = i => KEYS[i] || String(i + 1);

export function questionImage(q) {
  if (!q.imageUrl) return '';
  return `<figure class="q-image"><button type="button" data-zoom="${esc(q.imageUrl)}" aria-label="הגדלת התמונה">
    <img src="${esc(q.imageUrl)}" alt="תמונה לשאלה ${esc(q.sourceQuestionId)}" loading="lazy"
      onerror="this.closest('figure').innerHTML='<div class=&quot;empty small&quot;>התמונה אינה זמינה כרגע</div>'">
    <span class="zoom-hint">${icon('zoom-in')} הגדלה</span></button></figure>`;
}

export function questionMeta(q, extra = '') {
  return `<div class="q-meta">
    <span class="badge"><span class="cat-dot" style="--dot:${data.catVar(q.category)}"></span>${esc(data.catLabel(q.category))}</span>
    <span class="badge" title="מספר השאלה במאגר הרשמי">שאלה ${esc(q.sourceQuestionId)}</span>
    ${extra}
  </div>`;
}

/**
 * מצב תשובה:
 *  mode='pick'   – לפני בחירה
 *  mode='select' – מבחן: מסומנת בחירה ללא משוב
 *  mode='reveal' – לאחר בחירה בתרגול/סקירה: נכונה/שגויה עם אייקון וטקסט (לא רק צבע)
 */
/** תשובה שכולה מספרי תמרור ("302", "תמרור 216.", "811, 306") – תמונות התמרורים מלוח התמרורים הרשמי */
export function answerSigns(text) {
  const m = String(text).trim().match(/^(?:תמרור(?:ים)?\s*)?(\d{3}פ?(?:\s*(?:,|ו-?)\s*\d{3}פ?)*)\s*\.?$/);
  if (!m) return [];
  const list = m[1].split(/\s*(?:,|ו-?)\s*/).map(n => data.sign(n));
  return list.every(Boolean) ? list : [];
}
function signThumbs(text) {
  const list = answerSigns(text);
  return list.length ? `<span class="answer-signs" aria-hidden="true">${list.map(s => `<img src="${esc(s.image)}" alt="" loading="lazy">`).join('')}</span>` : '';
}

export function answersHTML(q, order, { mode = 'pick', selected = null } = {}) {
  const ids = order || q.answers.map(a => a.id);
  return `<div class="answers" role="${mode === 'reveal' ? 'list' : 'radiogroup'}" aria-label="תשובות">
    ${ids.map((aid, i) => {
      const a = q.answers.find(x => x.id === aid);
      let cls = '', mark = '', state = '';
      if (mode === 'select' && selected === aid) { cls = 'selected'; state = 'נבחרה'; }
      if (mode === 'reveal') {
        if (aid === q.correctAnswerId) { cls = 'correct'; mark = `<span class="mark">${icon('circle-check')}${selected === aid ? 'תשובתך – נכונה' : 'התשובה הנכונה'}</span>`; }
        else if (aid === selected) { cls = 'wrong'; mark = `<span class="mark">${icon('circle-x')}תשובתך</span>`; }
        else cls = 'dim';
      }
      const role = mode === 'reveal' ? 'role="listitem"' : `role="radio" aria-checked="${selected === aid}"`;
      return `<button type="button" class="answer ${cls}" data-answer="${esc(aid)}" ${role} ${mode === 'reveal' ? 'disabled' : ''}
        aria-label="${esc(`${answerKey(i)}. ${a.text}${state ? ' – ' + state : ''}${mode === 'reveal' && aid === q.correctAnswerId ? ' – התשובה הנכונה' : ''}${mode === 'reveal' && aid === selected && aid !== q.correctAnswerId ? ' – תשובתך, שגויה' : ''}`)}">
        <span class="key" aria-hidden="true">${answerKey(i)}</span>${q.category === 'תמרורים' ? signThumbs(a.text) : ''}<span>${esc(a.text)}</span>${mark}</button>`;
    }).join('')}
  </div>`;
}

export function explanationHTML(q) {
  const e = data.verifiedExplanation(q);
  if (!e) return '';
  return `<div class="explanation"><b>הסבר מאומת:</b> ${esc(e.text)}${e.source ? `<div class="xs muted">מקור: ${esc(e.source)}</div>` : ''}</div>`;
}

export function sourceNote(q) {
  return `<div class="source-note">מקור: ${esc(q.source)} (שאלה ${esc(q.sourceQuestionId)}, גרסת מאגר ${esc(q.sourceVersion)})</div>`;
}

/** סדר תשובות: ערבוב רק כאשר משמעות התשובות אינה תלויה בסדר */
export function answerOrder(q, allowShuffle = true) {
  const ids = q.answers.map(a => a.id);
  return allowShuffle && q.shuffleAllowed ? shuffle(ids) : ids;
}

export function emptyState(iconName, title, text = '', action = '') {
  return `<div class="empty">${icon(iconName)}<h3>${esc(title)}</h3>${text ? `<p>${esc(text)}</p>` : ''}${action}</div>`;
}

export function bar(value, color) {
  const v = Math.max(0, Math.min(100, value || 0));
  return `<div class="bar" role="presentation"><span style="width:${v}%;${color ? `--bar-color:${color}` : ''}"></span></div>`;
}

export function download(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

// הגדלת תמונות – מאזין גלובלי
document.addEventListener('click', e => {
  const z = e.target.closest('[data-zoom]');
  if (z) { e.preventDefault(); zoomImage(z.dataset.zoom, z.querySelector('img')?.alt); }
});
