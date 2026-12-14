// Theory Pro – למידה אדפטיבית: רמות שליטה, חזרה מרווחת, מחברת טעויות ותרגול חכם
import * as store from './storage.js';
import * as data from './data.js';
import { shuffle } from './ui.js';

const DAY = 86400000;
const INTERVALS = [1, 3, 7, 14, 30];        // ימים לאחר הצלחות עוקבות
const RELEARN_DELAY = 10 * 60 * 1000;       // טעות: חזרה בהמשך התרגול

export const LEVELS = {
  new: { label: 'לא נלמדה', short: 'חדשה', order: 0, icon: 'circle-dashed' },
  weak: { label: 'חלשה', short: 'חלשה', order: 1, icon: 'circle-alert' },
  learning: { label: 'בתהליך למידה', short: 'בלמידה', order: 2, icon: 'loader' },
  good: { label: 'טובה', short: 'טובה', order: 3, icon: 'circle-check' },
  mastered: { label: 'שליטה מלאה', short: 'שליטה', order: 4, icon: 'badge-check' },
  refresh: { label: 'דורשת רענון', short: 'לרענון', order: 5, icon: 'rotate-ccw' },
};
export const LEVEL_KEYS = ['new', 'weak', 'learning', 'good', 'mastered', 'refresh'];

/** משקלי תרגול חכם – מוצעים לכיול */
export const SMART_MIX = [
  { key: 'mistakes', label: 'טעויות', weight: 0.35 },
  { key: 'new', label: 'שאלות חדשות', weight: 0.30 },
  { key: 'weak', label: 'נושאים חלשים', weight: 0.20 },
  { key: 'refresh', label: 'רענון', weight: 0.10 },
  { key: 'good', label: 'שליטה טובה', weight: 0.05 },
];

function newRecord(questionId) {
  return {
    questionId, attempts: 0, correctAttempts: 0, wrongAttempts: 0, correctStreak: 0, masteryScore: 0,
    lastAttempt: null, nextReview: null, averageResponseTime: 0, status: 'new',
    stage: 0, lastWrongAnswer: null, lastWrongAt: null, firstAttemptCorrect: null,
    learned: false, learnedAt: null, reviewAttempts: 0, reviewCorrect: 0, history: [],
  };
}

export const getProgress = id => store.get('progress')[id] || null;

export function statusOf(p, now = Date.now()) {
  if (!p || !p.attempts) return 'new';
  const s = p.masteryScore;
  if (s >= 65 && p.nextReview && p.nextReview <= now) return 'refresh';
  if (s >= 85 && p.correctStreak >= 2) return 'mastered';
  if (s >= 65) return 'good';
  if (s >= 35) return 'learning';
  return 'weak';
}

/** מחברת טעויות: שאלה שנכשלה פעם אחת לפחות ועדיין לא נלמדה (נלמדה רק לאחר הצלחה חוזרת) */
export const isActiveMistake = p => !!p && p.wrongAttempts > 0 && !p.learned;
export const isDue = (p, now = Date.now()) => !!p && p.attempts > 0 && p.nextReview != null && p.nextReview <= now;

/**
 * רישום ניסיון מענה. מחזיר { record, becameLearned }.
 * mode: 'practice' | 'smart' | 'mistakes' | 'exam' | 'signs'
 */
export function recordAttempt(questionId, { correct, answerId, timeMs = 0, mode = 'practice' }) {
  let becameLearned = false;
  const now = Date.now();
  const progress = store.get('progress');
  const p = progress[questionId] || newRecord(questionId);
  const wasNew = p.attempts === 0;

  if (p.wrongAttempts > 0) { p.reviewAttempts++; if (correct) p.reviewCorrect++; }
  p.attempts++;
  if (wasNew) p.firstAttemptCorrect = correct;
  const t = Math.min(Math.max(timeMs, 0), 5 * 60 * 1000) / 1000;
  if (t > 0) p.averageResponseTime = +(((p.averageResponseTime || 0) * (p.attempts - 1) + t) / p.attempts).toFixed(1);

  if (correct) {
    p.correctAttempts++;
    p.correctStreak++;
    p.masteryScore = wasNew ? 55 : Math.min(100, p.masteryScore + 20);
    p.nextReview = now + INTERVALS[Math.min(p.stage, INTERVALS.length - 1)] * DAY;
    p.stage = Math.min(p.stage + 1, INTERVALS.length);
    if (p.wrongAttempts > 0 && !p.learned && p.correctStreak >= 2) { p.learned = true; p.learnedAt = now; becameLearned = true; }
  } else {
    p.wrongAttempts++;
    p.correctStreak = 0;
    p.masteryScore = wasNew ? 10 : Math.max(0, p.masteryScore - 35);
    p.stage = Math.max(0, p.stage - 2);                 // טעות חוזרת מקצרת את המרווח
    p.nextReview = now + RELEARN_DELAY;
    p.lastWrongAnswer = answerId;
    p.lastWrongAt = now;
    p.learned = false;
  }
  p.lastAttempt = now;
  p.status = statusOf(p, now);
  p.history.push({ t: now, c: correct ? 1 : 0, a: answerId, m: mode });
  if (p.history.length > 30) p.history = p.history.slice(-30);
  progress[questionId] = p;
  store.set('progress', progress);
  return { record: p, becameLearned };
}

// ---------- סיכומים ----------
export function summarize(questions = data.pool()) {
  const progress = store.get('progress');
  const now = Date.now();
  const levels = Object.fromEntries(LEVEL_KEYS.map(k => [k, 0]));
  let attempted = 0, attempts = 0, correct = 0, due = 0, activeMistakes = 0, learnedMistakes = 0, timeSum = 0, timeN = 0;
  const byCat = {};
  for (const c of data.categories()) byCat[c.key] = { total: 0, attempted: 0, attempts: 0, correct: 0, mastered: 0 };
  for (const q of questions) {
    const p = progress[q.id];
    const c = byCat[q.category] || (byCat[q.category] = { total: 0, attempted: 0, attempts: 0, correct: 0, mastered: 0 });
    c.total++;
    const st = statusOf(p, now);
    levels[st]++;
    if (!p || !p.attempts) continue;
    attempted++; c.attempted++;
    attempts += p.attempts; correct += p.correctAttempts;
    c.attempts += p.attempts; c.correct += p.correctAttempts;
    if (st === 'good' || st === 'mastered') c.mastered++;
    if (isDue(p, now)) due++;
    if (isActiveMistake(p)) activeMistakes++;
    if (p.wrongAttempts > 0 && p.learned) learnedMistakes++;
    if (p.averageResponseTime) { timeSum += p.averageResponseTime * p.attempts; timeN += p.attempts; }
  }
  return {
    total: questions.length, attempted, attempts, correct, due, activeMistakes, learnedMistakes, levels, byCat,
    accuracy: attempts ? (correct / attempts) * 100 : null,
    coverage: questions.length ? (attempted / questions.length) * 100 : 0,
    avgTime: timeN ? timeSum / timeN : null,
  };
}

/** נושאים חלשים – לפי אחוז הצלחה (מינימום 5 ניסיונות), ואחריהם נושאים שטרם תורגלו */
export function weakCategories(sum = summarize()) {
  return Object.entries(sum.byCat)
    .filter(([, c]) => c.total > 0)
    .map(([key, c]) => ({ key, ...c, accuracy: c.attempts >= 5 ? (c.correct / c.attempts) * 100 : null, coverage: (c.attempted / c.total) * 100 }))
    .sort((a, b) => {
      const sa = a.accuracy == null ? 50 + a.coverage / 10 : a.accuracy;
      const sb = b.accuracy == null ? 50 + b.coverage / 10 : b.accuracy;
      return sa - sb;
    });
}

// ---------- תרגול חכם ----------
/** מחזיר [{id, reason}] – ללא כפילויות, עם השלמה מקבוצות אחרות במקרה של מחסור */
export function buildSmartSet(n = 20, questions = data.pool()) {
  const progress = store.get('progress');
  const now = Date.now();
  const weakKeys = weakCategories().slice(0, 2).map(c => c.key);
  const pools = { mistakes: [], new: [], weak: [], refresh: [], good: [] };
  for (const q of questions) {
    const p = progress[q.id];
    const st = statusOf(p, now);
    if (isActiveMistake(p)) pools.mistakes.push({ q, p });
    else if (st === 'new') pools.new.push({ q, p });
    else if (st === 'refresh' || isDue(p, now)) pools.refresh.push({ q, p });
    else if (st === 'good' || st === 'mastered') pools.good.push({ q, p });
    if (weakKeys.includes(q.category) && ['new', 'weak', 'learning'].includes(st)) pools.weak.push({ q, p });
  }
  pools.mistakes.sort((a, b) => (isDue(b.p, now) - isDue(a.p, now)) || ((a.p.nextReview || 0) - (b.p.nextReview || 0)));
  pools.new = shuffle(pools.new);
  pools.weak = shuffle(pools.weak);
  pools.refresh.sort((a, b) => (a.p.nextReview || 0) - (b.p.nextReview || 0));
  pools.good = shuffle(pools.good);

  const chosen = new Map();
  const take = (key, count) => {
    for (const { q } of pools[key]) {
      if (count <= 0) break;
      if (chosen.has(q.id)) continue;
      chosen.set(q.id, key);
      count--;
    }
    return count;
  };
  let leftover = 0;
  for (const m of SMART_MIX) leftover += take(m.key, Math.round(n * m.weight));
  // השלמה מקבוצות אחרות
  for (const m of SMART_MIX) { if (chosen.size >= n) break; take(m.key, n - chosen.size); }
  if (chosen.size < n) for (const q of shuffle(questions)) { if (chosen.size >= n) break; if (!chosen.has(q.id)) chosen.set(q.id, 'new'); }
  const list = [...chosen.entries()].slice(0, n).map(([id, reason]) => ({ id, reason }));
  return shuffle(list);
}

export const reasonLabel = r => (SMART_MIX.find(m => m.key === r) || {}).label || '';

export function mistakesList(questions = data.pool()) {
  const progress = store.get('progress');
  return questions.map(q => ({ q, p: progress[q.id] })).filter(x => x.p && x.p.wrongAttempts > 0);
}
