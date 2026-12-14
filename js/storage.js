// Theory Pro – אחסון מקומי (LocalStorage). התקדמות מקומית בלבד, ללא חשבון משתמש.
const PREFIX = 'theorypro:';
export const SCHEMA_VERSION = 1;

const DEFAULTS = {
  settings: () => ({ license: 'B', theme: 'system', fontScale: 1, dailyGoal: 20, shuffleAnswers: true }),
  progress: () => ({}),          // { [questionId]: ProgressRecord }
  exams: () => [],               // ExamRecord[]
  activeExam: () => null,        // מבחן בתהליך (לשחזור לאחר רענון)
  activity: () => ({}),          // { 'YYYY-MM-DD': { answered, correct, seconds, exams, xp, modes: {} } }
  gamification: () => ({ xp: 0, achievements: {}, answerStreak: 0, bestAnswerStreak: 0, mistakesLearned: 0 }),
  favorites: () => [],           // מזהי תמרורים
  plan: () => null,              // { examDate, dailyMinutes, license, level, createdAt }
  lastSession: () => null,       // לתפריט "המשך תרגול"
  meta: () => ({ schemaVersion: SCHEMA_VERSION, dataVersion: null, createdAt: Date.now() }),
};
export const KEYS = Object.keys(DEFAULTS);

const cache = {};
let available = true;
try { localStorage.setItem(PREFIX + '__t', '1'); localStorage.removeItem(PREFIX + '__t'); } catch { available = false; }
export const storageAvailable = () => available;

export function get(key) {
  if (key in cache) return cache[key];
  let v = null;
  if (available) {
    try { const raw = localStorage.getItem(PREFIX + key); if (raw != null) v = JSON.parse(raw); } catch { v = null; }
  }
  if (v == null) v = DEFAULTS[key]();
  else if (key === 'settings' || key === 'gamification' || key === 'meta') v = { ...DEFAULTS[key](), ...v };
  cache[key] = v;
  return v;
}

export function set(key, value) {
  cache[key] = value;
  if (!available) return;
  try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); }
  catch (e) { console.error('שמירה נכשלה', e); window.dispatchEvent(new CustomEvent('tp:storage-error', { detail: e })); }
}

export function update(key, fn) {
  const v = get(key);
  const out = fn(v);
  set(key, out === undefined ? v : out);
  return get(key);
}

export function resetProgress() {
  for (const k of ['progress', 'exams', 'activeExam', 'activity', 'gamification', 'lastSession']) {
    delete cache[k];
    if (available) localStorage.removeItem(PREFIX + k);
  }
}

// ---------- גיבוי ----------
export function exportBackup() {
  const data = {};
  for (const k of KEYS) data[k] = get(k);
  return { app: 'theory-pro', schemaVersion: SCHEMA_VERSION, exportedAt: new Date().toISOString(), data };
}

export function importBackup(obj) {
  if (!obj || obj.app !== 'theory-pro' || typeof obj.data !== 'object') throw new Error('קובץ הגיבוי אינו תקין');
  if (obj.schemaVersion > SCHEMA_VERSION) throw new Error('קובץ הגיבוי נוצר בגרסה חדשה יותר של האפליקציה');
  for (const k of KEYS) {
    if (k in obj.data) set(k, obj.data[k]);
  }
  for (const k of KEYS) delete cache[k];
}

// ---------- עזרי תאריך ----------
export function dayKey(d = new Date()) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
}

export function logActivity({ answered = 0, correct = 0, seconds = 0, exams = 0, xp = 0, mode = null, category = null }) {
  update('activity', a => {
    const k = dayKey();
    const d = a[k] || (a[k] = { answered: 0, correct: 0, seconds: 0, exams: 0, xp: 0, modes: {} });
    d.answered += answered; d.correct += correct; d.seconds += seconds; d.exams += exams; d.xp += xp;
    if (mode) {
      const key = category ? `${mode}:${category}` : mode;
      d.modes[key] = (d.modes[key] || 0) + (mode === 'exam' ? exams : answered);
    }
  });
}
