// Theory Pro – מרכז תמרורים לפי לוח התמרורים הרשמי (משרד התחבורה, ספטמבר 2022):
// קטלוג, חיפוש, מועדפים, כרטיסיות, זיהוי (שאלות רשמיות), זיהוי הפוך, השוואה ושאלות מקושרות
import * as store from './storage.js';
import * as data from './data.js';
import * as ui from './ui.js';
import * as al from './adaptive-learning.js';
import * as game from './gamification.js';

const { esc, icon } = ui;
const TABS = [['catalog', 'קטלוג', 'library'], ['cards', 'כרטיסיות', 'layers'], ['quiz', 'זיהוי', 'circle-help'], ['reverse', 'זיהוי הפוך', 'repeat'], ['compare', 'השוואה', 'columns-2']];
const filt = { q: '', part: 0, favOnly: false, withQuestions: false };

const isFav = num => store.get('favorites').includes(num);
function toggleFav(num) {
  store.update('favorites', f => (f.includes(num) ? f.filter(x => x !== num) : [...f, num]));
  return isFav(num);
}
const partTitle = p => data.signPart(p)?.title || '';
const signLabel = s => `תמרור ${s.number}`;
const linkedInPool = s => s.questionIds.filter(data.inPool);
const short = (t, n) => (t.length > n ? `${t.slice(0, n)}…` : t);

function matchesQuery(s, q) {
  if (!q) return true;
  const num = q.replace(/[^\d]/g, '');
  if (num && s.number.startsWith(num)) return true;
  return s.meaning.includes(q) || s.effect.includes(q);
}
/** סינון תמרורי הלוח */
function filtered() {
  const q = filt.q.trim();
  const fav = store.get('favorites');
  return data.signs().filter(s => (!filt.part || s.part === filt.part)
    && (!filt.favOnly || fav.includes(s.number))
    && (!filt.withQuestions || linkedInPool(s).length)
    && matchesQuery(s, q));
}
/** תמונות שאלה רשמיות (לזיהוי) לפי אותם מסננים */
function filteredQuestionSigns() {
  const q = filt.q.trim();
  const fav = store.get('favorites');
  return data.questionSigns().filter(x => {
    if (!x.isMeaningQuestion || !data.inPool(x.primaryQuestionId)) return false;
    const linked = x.signNumbers.map(data.sign).filter(Boolean);
    if (filt.part && !linked.some(s => s.part === filt.part)) return false;
    if (filt.favOnly && !x.signNumbers.some(n => fav.includes(n))) return false;
    if (q && !(linked.some(s => matchesQuery(s, q)) || x.meaning.includes(q))) return false;
    return true;
  });
}

const words = t => new Set(t.replace(/[^֐-׿a-zA-Z0-9 ]/g, ' ').split(/\s+/).filter(w => w.length > 2));
function similar(sign, n = 3) {
  const w = words(sign.meaning);
  return data.signs().filter(s => s.number !== sign.number && s.meaning !== sign.meaning)
    .map(s => { const w2 = words(s.meaning); let inter = 0; w.forEach(x => w2.has(x) && inter++); return { s, score: inter / (w.size + w2.size - inter || 1) + (s.part === sign.part ? 0.15 : 0) }; })
    .sort((a, b) => b.score - a.score).slice(0, n).map(x => x.s);
}

function signCard(s) {
  const fav = isFav(s.number);
  const nq = linkedInPool(s).length;
  return `<div class="sign-card">
    <button class="sign-open" data-open="${esc(s.number)}" aria-label="${esc(`${signLabel(s)}: ${s.meaning}`)}">
      <div class="sign-img"><img src="${esc(s.image)}" alt="" loading="lazy"></div>
      <div class="sign-body"><div class="sign-num">${esc(signLabel(s))} · ${esc(partTitle(s.part))}${nq ? ` · ${nq} שאלות` : ''}</div>${esc(short(s.meaning, 110))}</div>
    </button>
    <button class="icon-btn fav" data-fav="${esc(s.number)}" aria-pressed="${fav}" aria-label="${fav ? 'הסרה מהמועדפים' : 'הוספה למועדפים'}">${icon('star')}</button>
  </div>`;
}

export function openSign(num, ctx) {
  const s = data.sign(num);
  if (!s) return;
  const part = data.signPart(s.part);
  const linked = linkedInPool(s).map(data.getQuestion);
  const related = s.relatedQuestionIds.filter(data.inPool).map(data.getQuestion);
  const variants = data.signs().filter(x => x.number !== s.number && (x.variantOf === s.number || x.number === s.variantOf || (s.variantOf && x.variantOf === s.variantOf)));
  const sim = similar(s);
  const qList = list => `<ul class="small" style="margin:6px 0;padding-inline-start:18px">${list.map(q => `<li>${esc(q.question)} <span class="xs muted">(${esc(q.sourceQuestionId)})</span></li>`).join('')}</ul>`;
  const m = ui.modal({
    title: signLabel(s), wide: true,
    body: `<div class="grid grid-2-lg" style="align-items:start">
      <div><div class="q-image sign-zoom" style="max-width:100%"><button type="button" data-zoom="${esc(s.image)}" aria-label="הגדלה"><img src="${esc(s.image)}" alt="${esc(`${signLabel(s)}: ${s.meaning}`)}"></button></div></div>
      <div class="stack">
        <div class="row"><span class="badge info">${esc(signLabel(s))}</span><span class="badge">חלק ${s.part}: ${esc(part?.title || '')}</span>${s.lightEmitting ? '<span class="badge warn">תמרור פולט אור</span>' : ''}</div>
        <div><b class="small muted">פירושו</b><p style="margin:4px 0 0">${esc(s.meaning)}</p></div>
        ${s.effect ? `<div><b class="small muted">${esc(part?.effectLabel || 'כוחו יפה')}</b><p style="margin:4px 0 0">${esc(s.effect)}</p></div>` : ''}
        ${variants.length ? `<div><b class="small">גרסאות</b><div class="row" style="margin-top:6px">${variants.map(x => `<button class="btn btn-sm btn-outline" data-modal-open="${esc(x.number)}"><img src="${esc(x.image)}" alt="" style="width:28px;height:28px;object-fit:contain;background:#fff;border-radius:4px">${esc(signLabel(x))}${x.lightEmitting ? ' (פולט אור)' : ''}</button>`).join('')}</div></div>` : ''}
        <div><b class="small">שאלות רשמיות על התמרור (${linked.length})</b>${linked.length ? qList(linked) : '<p class="xs muted" style="margin:4px 0">אין במאגר הרשמי שאלה עם תמונת תמרור זה לדרגת הרישיון שנבחרה.</p>'}</div>
        ${related.length ? `<div><b class="small">שאלות שמזכירות את התמרור (${related.length})</b>${qList(related)}</div>` : ''}
        ${sim.length ? `<div><b class="small">תמרורים דומים</b><div class="row" style="margin-top:6px">${sim.map(x => `<button class="btn btn-sm btn-outline" data-modal-open="${esc(x.number)}"><img src="${esc(x.image)}" alt="" style="width:28px;height:28px;object-fit:contain;background:#fff;border-radius:4px">${esc(x.number)} · ${esc(short(x.meaning, 24))}</button>`).join('')}</div></div>` : ''}
        <p class="xs muted" style="margin:0">מקור: לוח התמרורים, משרד התחבורה, ספטמבר 2022 (עמ' ${s.page}).</p>
      </div></div>`,
    actions: [
      { label: isFav(s.number) ? 'הסרה מהמועדפים' : 'הוספה למועדפים', icon: 'star', className: 'btn-outline', onClick: () => { const f = toggleFav(s.number); ui.toast(f ? 'נוסף למועדפים' : 'הוסר מהמועדפים'); ctx.redraw && ctx.redraw(); } },
      { label: 'השוואה', icon: 'columns-2', className: 'btn-outline', onClick: () => { ctx.navigate(`#/signs/compare?id=${encodeURIComponent(s.number)}`, { force: true }); } },
      ...(linked.length + related.length ? [{ label: 'תרגול השאלות על התמרור', icon: 'dumbbell', className: 'btn-primary', onClick: () => { ctx.startCustomSession({ ids: [...linked, ...related].map(q => q.id), title: `${signLabel(s)}: ${short(s.meaning, 30)}`, mode: 'practice' }); } }] : []),
    ],
  });
  m.el.addEventListener('click', e => { const b = e.target.closest('[data-modal-open]'); if (b) { m.close(); openSign(b.dataset.modalOpen, ctx); } });
}

export function renderSigns(view, ctx) {
  const tab = ctx.params[0] || 'catalog';
  const head = `<div class="page-head"><div><h1 tabindex="-1">מרכז תמרורים</h1><p>${data.signs().length} תמרורים מלוח התמרורים הרשמי של משרד התחבורה (ספטמבר 2022)</p></div></div>
    <nav class="segmented" aria-label="מצבי תרגול תמרורים" style="margin-bottom:14px">${TABS.map(([k, l, ic]) => `<button data-tab="${k}" aria-pressed="${tab === k}">${icon(ic, 'style="width:16px;height:16px;vertical-align:-3px"')} ${l}</button>`).join('')}</nav>`;
  const filters = ({ withQuestionsToggle = true, note = '' } = {}) => `<div class="card stack" style="margin-bottom:14px">
      <div class="search">${icon('search')}<input class="input" id="sign-q" type="search" placeholder="חיפוש לפי מספר תמרור או פירוש…" value="${esc(filt.q)}" aria-label="חיפוש תמרור"></div>
      <div class="chips" role="group" aria-label="חלק בלוח התמרורים">
        <button class="chip" data-part="0" aria-pressed="${!filt.part}">הכל</button>
        ${data.signParts().map(p => `<button class="chip" data-part="${p.part}" aria-pressed="${filt.part === p.part}">${esc(p.title)} <span class="xs">(${p.count})</span></button>`).join('')}
      </div>
      <div class="row"><label class="check"><input type="checkbox" id="fav-only" ${filt.favOnly ? 'checked' : ''}> מועדפים בלבד (${store.get('favorites').length})</label>
      ${withQuestionsToggle ? `<label class="check"><input type="checkbox" id="with-q" ${filt.withQuestions ? 'checked' : ''}> רק תמרורים שיש עליהם שאלות במאגר</label>` : ''}</div>
      ${note ? `<p class="xs muted" style="margin:0">${note}</p>` : ''}
    </div>`;

  const bindFilters = redraw => {
    view.oninput = e => { if (e.target.id === 'sign-q') { filt.q = e.target.value; clearTimeout(view._t); view._t = setTimeout(() => { redraw(); const i = view.querySelector('#sign-q'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); }, 250); } };
    view.onchange = e => { if (e.target.id === 'fav-only') { filt.favOnly = e.target.checked; redraw(); } if (e.target.id === 'with-q') { filt.withQuestions = e.target.checked; redraw(); } };
  };
  const commonClick = (e, redraw, refresh = redraw) => {
    const t = e.target.closest('[data-tab]'); if (t) { ctx.navigate(`#/signs/${t.dataset.tab}`); return true; }
    const g = e.target.closest('[data-part]'); if (g) { filt.part = +g.dataset.part; redraw(); return true; }
    const f = e.target.closest('[data-fav]'); if (f) { const on = toggleFav(f.dataset.fav); f.setAttribute('aria-pressed', on); f.setAttribute('aria-label', on ? 'הסרה מהמועדפים' : 'הוספה למועדפים'); ui.announce(on ? 'נוסף למועדפים' : 'הוסר מהמועדפים'); return true; }
    const o = e.target.closest('[data-open]'); if (o) { openSign(o.dataset.open, { ...ctx, redraw: refresh }); return true; }
    return false;
  };

  // ---------- קטלוג ----------
  if (tab === 'catalog') {
    let limit = 60;
    const draw = () => {
      const list = filtered();
      view.innerHTML = `<div class="view">${head}${filters({ note: 'מספר, פירוש ותחולה – כפי שמופיעים בלוח התמרורים הרשמי. "פ" = תמרור פולט אור.' })}
        <p class="small muted" aria-live="polite">${list.length} תמרורים</p>
        ${list.length ? `<div class="sign-grid">${list.slice(0, limit).map(signCard).join('')}</div>${list.length > limit ? `<button class="btn btn-outline btn-block section" id="more">הצגת עוד (${list.length - limit})</button>` : ''}` : ui.emptyState('search-x', 'לא נמצאו תמרורים', 'נסו חיפוש אחר או הסירו מסננים')}
      </div>`;
      ui.refreshIcons(view);
    };
    bindFilters(() => { limit = 60; draw(); });
    view.onclick = e => { if (commonClick(e, draw)) return; if (e.target.closest('#more')) { limit += 60; draw(); } };
    draw();
    return;
  }

  // ---------- כרטיסיות (כל תמרורי הלוח) ----------
  if (tab === 'cards') {
    let deck = ui.shuffle(filtered()), i = 0, known = 0, unknown = 0, flipped = false;
    const draw = () => {
      const s = deck[i];
      view.innerHTML = `<div class="view">${head}${filters()}
        ${!deck.length ? ui.emptyState('layers', 'אין כרטיסיות', 'שנו את המסננים') : i >= deck.length ? `<div class="card center"><h2>סיימת את החבילה!</h2><p>ידעת ${known} · לחזרה ${unknown}</p><button class="btn btn-primary" id="restart">${icon('shuffle')}ערבוב והתחלה מחדש</button></div>` : `
        <p class="small muted center">כרטיס ${i + 1} מתוך ${deck.length} · ידעת ${known} · לחזרה ${unknown}</p>
        <div class="flashcard ${flipped ? 'flipped' : ''}">
          <button class="inner" id="flip" style="border:0;background:none;padding:0;width:100%;display:block" aria-label="${flipped ? 'הצגת התמרור' : 'הפיכת הכרטיס להצגת הפירוש'}">
            <div class="face front" aria-hidden="${flipped}"><img src="${esc(s.image)}" alt="תמרור"><p class="muted small" style="margin-top:12px">${icon('rotate-3d', 'style="width:16px;height:16px;vertical-align:-3px"')} הקישו להצגת הפירוש</p></div>
            <div class="face back" aria-hidden="${!flipped}"><div>${esc(s.meaning)}</div><p class="xs muted" style="margin-top:10px">${esc(signLabel(s))} · ${esc(partTitle(s.part))}</p></div>
          </button>
        </div>
        <div class="row" style="justify-content:center;margin-top:16px">
          <button class="btn btn-outline" id="unknown">${icon('x')}לא ידעתי</button>
          <button class="btn btn-success" id="known">${icon('check')}ידעתי</button>
          <button class="icon-btn" data-fav="${esc(s.number)}" aria-pressed="${isFav(s.number)}" aria-label="מועדפים">${icon('star')}</button>
          <button class="btn btn-sm btn-outline" data-open="${esc(s.number)}">${icon('info')}פרטים</button>
        </div>`}
      </div>`;
      ui.refreshIcons(view);
    };
    const redraw = () => { deck = ui.shuffle(filtered()); i = 0; known = unknown = 0; flipped = false; draw(); };
    bindFilters(redraw);
    view.onclick = e => {
      if (commonClick(e, redraw, draw)) return;
      if (e.target.closest('#flip')) { flipped = !flipped; draw(); view.querySelector('#flip')?.focus(); }
      if (e.target.closest('#known')) { known++; i++; flipped = false; draw(); }
      if (e.target.closest('#unknown')) { unknown++; deck.push(deck[i]); i++; flipped = false; draw(); }
      if (e.target.closest('#restart')) redraw();
    };
    draw();
    return;
  }

  // ---------- זיהוי (שאלה רשמית מהמאגר: מה פירוש התמרור – 4 אפשרויות) ----------
  if (tab === 'quiz') {
    const ROUNDS = 10;
    let set = [], i = 0, score = 0, ans = null, order = null, t0 = 0;
    const reset = () => { set = ui.shuffle(filteredQuestionSigns()).slice(0, ROUNDS); i = 0; score = 0; ans = null; order = null; };
    const draw = () => {
      const s = set[i];
      const q = s && data.getQuestion(s.primaryQuestionId);
      if (q && !order) { order = ui.answerOrder(q); t0 = Date.now(); }
      const linked = ans && s ? s.signNumbers.map(data.sign).filter(Boolean) : [];
      view.innerHTML = `<div class="view">${head}${filters({ withQuestionsToggle: false, note: 'שאלות "מה פירוש התמרור" מהמאגר הרשמי בלבד.' })}
        ${!set.length ? ui.emptyState('circle-help', 'אין שאלות זיהוי', 'שנו את המסננים') : i >= set.length ? `<div class="card center"><h2>סיום: ${score}/${set.length}</h2><button class="btn btn-primary" id="restart">${icon('rotate-ccw')}סבב חדש</button></div>` : `
        <p class="small muted">סבב ${i + 1} מתוך ${set.length} · ${score} נכונות</p>
        <article class="q-card" style="max-width:760px">
          ${ui.questionMeta(q, '<span class="badge info">שאלה רשמית</span>')}
          <h2 class="q-text" id="qtext" tabindex="-1">${esc(q.question)}</h2>
          ${ui.questionImage(q)}
          ${ui.answersHTML(q, order, { mode: ans ? 'reveal' : 'pick', selected: ans?.aid })}
          <div aria-live="assertive">${ans ? `<div class="feedback ${ans.ok ? 'ok' : 'bad'}">${icon(ans.ok ? 'circle-check' : 'circle-x')}${ans.ok ? 'נכון!' : 'לא נכון'}</div>` : ''}</div>
          ${linked.length ? `<div class="row" style="margin-top:10px">${linked.map(x => `<button class="btn btn-sm btn-outline" data-open="${esc(x.number)}">${icon('book-open')}${esc(signLabel(x))} בלוח הרשמי</button>`).join('')}</div>` : ''}
          ${ans ? `<button class="btn btn-primary btn-block" id="next" style="margin-top:12px">הבא${icon('chevron-left')}</button>` : ''}
        </article>`}
      </div>`;
      ui.refreshIcons(view);
      if (ans) view.querySelector('#next')?.focus();
    };
    const redraw = () => { reset(); draw(); };
    bindFilters(redraw);
    view.onclick = e => {
      if (commonClick(e, redraw, draw)) return;
      const a = e.target.closest('[data-answer]');
      if (a && !ans) {
        const q = data.getQuestion(set[i].primaryQuestionId);
        const ok = a.dataset.answer === q.correctAnswerId;
        const { becameLearned } = al.recordAttempt(q.id, { correct: ok, answerId: a.dataset.answer, timeMs: Date.now() - t0, mode: 'signs' });
        const xp = game.onAnswer({ correct: ok, becameLearned });
        store.logActivity({ answered: 1, correct: ok ? 1 : 0, seconds: Math.min(Date.now() - t0, 300000) / 1000, xp, mode: 'signs' });
        if (ok) score++;
        ans = { aid: a.dataset.answer, ok };
        draw();
      }
      if (e.target.closest('#next')) { i++; ans = null; order = null; draw(); }
      if (e.target.closest('#restart')) redraw();
    };
    view.onkeydown = e => { if (/^[1-4]$/.test(e.key) && !ans && order) { const b = view.querySelector(`[data-answer="${CSS.escape(order[+e.key - 1])}"]`); b?.click(); } };
    reset(); draw();
    return () => { view.onkeydown = null; };
  }

  // ---------- זיהוי הפוך: פירוש → בחירת תמרור מתוך 4 (תרגול העשרה על בסיס הלוח הרשמי) ----------
  if (tab === 'reverse') {
    const ROUNDS = 10;
    let set = [], i = 0, score = 0, ans = null, opts = [];
    const reset = () => { set = ui.shuffle(filtered()).slice(0, ROUNDS); i = 0; score = 0; ans = null; opts = []; };
    const makeOpts = s => {
      const distinct = x => x.number !== s.number && x.meaning !== s.meaning && x.variantOf !== s.number && s.variantOf !== x.number;
      const same = ui.shuffle(data.signs().filter(x => distinct(x) && x.part === s.part));
      const other = ui.shuffle(data.signs().filter(x => distinct(x) && x.part !== s.part));
      const picked = [];
      for (const x of [...same, ...other]) { if (picked.length === 3) break; if (!picked.some(p => p.meaning === x.meaning)) picked.push(x); }
      return ui.shuffle([s, ...picked]);
    };
    const draw = () => {
      const s = set[i];
      if (s && !opts.length) opts = makeOpts(s);
      view.innerHTML = `<div class="view">${head}${filters()}
        ${!set.length ? ui.emptyState('repeat', 'אין תמרורים', 'שנו את המסננים') : i >= set.length ? `<div class="card center"><h2>סיום: ${score}/${set.length}</h2><button class="btn btn-primary" id="restart">${icon('rotate-ccw')}סבב חדש</button></div>` : `
        <p class="small muted">סבב ${i + 1} מתוך ${set.length} · ${score} נכונות · <span class="badge warn">תרגול העשרה – לא שאלה רשמית</span></p>
        <div class="q-card" style="max-width:760px">
          <h2 class="q-text" id="qtext" tabindex="-1">איזה תמרור פירושו: "${esc(s.meaning)}"?</h2>
          <div class="pick-grid" role="radiogroup" aria-label="בחירת תמרור">
            ${opts.map((o, k) => { const cls = ans ? (o.number === s.number ? 'correct' : o.number === ans.num ? 'wrong' : '') : ''; return `<button class="pick ${cls}" data-pick="${esc(o.number)}" ${ans ? 'disabled' : ''} aria-label="${esc(`אפשרות ${ui.answerKey(k)}${ans ? (o.number === s.number ? ' – התשובה הנכונה: ' + o.meaning : o.number === ans.num ? ' – בחירתך, שגויה: ' + o.meaning : '') : ''}`)}"><span class="pick-label">${ui.answerKey(k)}</span><img src="${esc(o.image)}" alt="">${cls ? `<span class="pick-mark">${cls === 'correct' ? '✓ נכון' : '✗ שגוי'}</span>` : ''}</button>`; }).join('')}
          </div>
          <div aria-live="assertive">${ans ? `<div class="feedback ${ans.ok ? 'ok' : 'bad'}">${icon(ans.ok ? 'circle-check' : 'circle-x')}${ans.ok ? `נכון! ${esc(signLabel(s))}` : `לא נכון – בחרת ${esc(signLabel(opts.find(o => o.number === ans.num)))}: ${esc(opts.find(o => o.number === ans.num).meaning)}`}</div><button class="btn btn-primary btn-block" id="next" style="margin-top:12px">הבא${icon('chevron-left')}</button>` : ''}</div>
        </div>`}
      </div>`;
      ui.refreshIcons(view);
      if (ans) view.querySelector('#next')?.focus();
    };
    const redraw = () => { reset(); draw(); };
    bindFilters(redraw);
    view.onclick = e => {
      if (commonClick(e, redraw, draw)) return;
      const p = e.target.closest('[data-pick]');
      if (p && !ans) { const ok = p.dataset.pick === set[i].number; if (ok) score++; ans = { num: p.dataset.pick, ok }; draw(); }
      if (e.target.closest('#next')) { i++; ans = null; opts = []; draw(); }
      if (e.target.closest('#restart')) redraw();
    };
    reset(); draw();
    return;
  }

  // ---------- השוואת תמרורים דומים ----------
  if (tab === 'compare') {
    let current = data.sign(ctx.query.id) || null;
    const draw = () => {
      const list = data.signs();
      const sim = current ? similar(current, 4) : [];
      view.innerHTML = `<div class="view">${head}
        <div class="card stack" style="margin-bottom:14px">
          <label class="field"><span class="label">בחרו תמרור להשוואה</span>
          <select class="select" id="cmp-sel"><option value="">— בחירה —</option>${data.signParts().map(p => `<optgroup label="${esc(`${p.part}. ${p.title}`)}">${list.filter(s => s.part === p.part).map(s => `<option value="${esc(s.number)}" ${current?.number === s.number ? 'selected' : ''}>${esc(s.number)} – ${esc(short(s.meaning, 60))}</option>`).join('')}</optgroup>`).join('')}</select></label>
          <button class="btn btn-outline" id="cmp-rand">${icon('shuffle')}תמרור אקראי</button>
        </div>
        ${current ? `<div class="compare-grid">
          ${[current, ...sim].map((s, k) => `<div class="sign-card" ${k === 0 ? 'style="border-color:var(--primary);box-shadow:0 0 0 2px var(--primary-soft)"' : ''}>
            <button class="sign-open" data-open="${esc(s.number)}"><div class="sign-img"><img src="${esc(s.image)}" alt=""></div>
            <div class="sign-body">${k === 0 ? '<span class="badge info">נבחר</span> ' : ''}<div class="sign-num">${esc(signLabel(s))} · ${esc(partTitle(s.part))}</div>${esc(s.meaning)}</div></button></div>`).join('')}
        </div><p class="xs muted section">הדמיון מחושב לפי מילים משותפות בפירוש הרשמי ולפי החלק בלוח.</p>` : ui.emptyState('columns-2', 'בחרו תמרור', 'נציג לצדו תמרורים דומים שכדאי להבחין ביניהם')}
      </div>`;
      ui.refreshIcons(view);
    };
    view.onchange = e => { if (e.target.id === 'cmp-sel') { current = data.sign(e.target.value) || null; draw(); } };
    view.oninput = null;
    view.onclick = e => {
      if (commonClick(e, draw)) return;
      if (e.target.closest('#cmp-rand')) { const l = data.signs(); current = l[Math.floor(Math.random() * l.length)]; draw(); }
    };
    draw();
  }
}
