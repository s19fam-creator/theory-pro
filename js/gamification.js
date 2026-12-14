// Theory Pro – גיימיפיקציה: XP, יעד יומי, רצף ימים והישגים
import * as store from './storage.js';
import * as data from './data.js';
import { toast } from './ui.js';
import { summarize } from './adaptive-learning.js';

export const XP = { correct: 10, wrong: 2, examDone: 20, examPassed: 50, examPerfect: 100, learned: 15 };

export const ACHIEVEMENTS = [
  { id: 'first_answer', title: 'צעד ראשון', desc: 'ענית על השאלה הראשונה', icon: 'footprints' },
  { id: 'streak_10', title: 'רצף 10', desc: '10 תשובות נכונות ברצף', icon: 'zap' },
  { id: 'streak_25', title: 'רצף 25', desc: '25 תשובות נכונות ברצף', icon: 'zap' },
  { id: 'streak_50', title: 'רצף 50', desc: '50 תשובות נכונות ברצף', icon: 'flame' },
  { id: 'first_exam', title: 'מבחן ראשון', desc: 'השלמת סימולציה ראשונה', icon: 'clipboard-check' },
  { id: 'exam_passed', title: 'עברת!', desc: 'עברת סימולציית מבחן', icon: 'award' },
  { id: 'perfect_exam', title: 'מבחן מושלם', desc: '30 מתוך 30 בסימולציה', icon: 'crown' },
  { id: 'five_passed', title: 'חמישייה', desc: 'חמש סימולציות שעברו ברצף', icon: 'trophy' },
  { id: 'days_3', title: 'התמדה – 3 ימים', desc: 'למידה 3 ימים ברצף', icon: 'calendar-check' },
  { id: 'days_7', title: 'התמדה – שבוע', desc: 'למידה 7 ימים ברצף', icon: 'calendar-check' },
  { id: 'days_30', title: 'התמדה – חודש', desc: 'למידה 30 ימים ברצף', icon: 'calendar-heart' },
  { id: 'gaps_10', title: 'סוגר פערים', desc: '10 טעויות שנלמדו מחדש', icon: 'wrench' },
  { id: 'gaps_50', title: 'מתקן מקצועי', desc: '50 טעויות שנלמדו מחדש', icon: 'hammer' },
  { id: 'coverage_25', title: 'רבע מאגר', desc: 'תרגלת 25% מהמאגר', icon: 'map' },
  { id: 'coverage_50', title: 'חצי מאגר', desc: 'תרגלת 50% מהמאגר', icon: 'map' },
  { id: 'coverage_100', title: 'המאגר כולו', desc: 'תרגלת את כל שאלות המאגר', icon: 'globe' },
  { id: 'daily_goal', title: 'יעד יומי', desc: 'עמדת ביעד היומי לראשונה', icon: 'target' },
];

export function level(xp) {
  // רמה n דורשת 100·n·(n−1)/2·… – עקומה מתונה
  let lvl = 1, need = 200, acc = 0;
  while (xp >= acc + need) { acc += need; lvl++; need = Math.round(need * 1.25); }
  return { level: lvl, into: xp - acc, need, pct: ((xp - acc) / need) * 100 };
}

export function dayStreak() {
  const act = store.get('activity');
  let d = new Date();
  let streak = 0;
  // היום עדיין פתוח: אם אין פעילות היום, הרצף נספר מאתמול
  if (!act[store.dayKey(d)]?.answered) d.setDate(d.getDate() - 1);
  while (act[store.dayKey(d)]?.answered > 0 || act[store.dayKey(d)]?.exams > 0) { streak++; d.setDate(d.getDate() - 1); }
  return streak;
}

export function today() {
  const a = store.get('activity')[store.dayKey()] || { answered: 0, correct: 0, seconds: 0, exams: 0, xp: 0, modes: {} };
  const goal = store.get('settings').dailyGoal || 20;
  return { ...a, goal, goalPct: Math.min(100, (a.answered / goal) * 100), goalMet: a.answered >= goal };
}

function unlock(id) {
  const g = store.get('gamification');
  if (g.achievements[id]) return;
  g.achievements[id] = Date.now();
  store.set('gamification', g);
  const a = ACHIEVEMENTS.find(x => x.id === id);
  if (a) setTimeout(() => toast(`הישג חדש: ${a.title} – ${a.desc}`, { type: 'achievement', iconName: 'award', timeout: 4500 }), 300);
}

export function addXP(n) {
  const g = store.get('gamification');
  g.xp += n;
  store.set('gamification', g);
  return n;
}

/** אחרי כל תשובה בתרגול */
export function onAnswer({ correct, becameLearned }) {
  const g = store.get('gamification');
  g.answerStreak = correct ? g.answerStreak + 1 : 0;
  g.bestAnswerStreak = Math.max(g.bestAnswerStreak, g.answerStreak);
  if (becameLearned) g.mistakesLearned = (g.mistakesLearned || 0) + 1;
  store.set('gamification', g);
  const xp = (correct ? XP.correct : XP.wrong) + (becameLearned ? XP.learned : 0);
  addXP(xp);
  check();
  return xp;
}

export function onExam(exam) {
  let xp = XP.examDone;
  if (exam.passed) xp += XP.examPassed;
  if (exam.correctAnswers === exam.totalQuestions) xp += XP.examPerfect;
  addXP(xp);
  check();
  return xp;
}

export function check() {
  const g = store.get('gamification');
  const t = today();
  const sum = summarize();
  const exams = store.get('exams').filter(e => e.completedAt);
  if (sum.attempts > 0 || Object.keys(store.get('progress')).length) unlock('first_answer');
  if (g.bestAnswerStreak >= 10) unlock('streak_10');
  if (g.bestAnswerStreak >= 25) unlock('streak_25');
  if (g.bestAnswerStreak >= 50) unlock('streak_50');
  if (exams.length) unlock('first_exam');
  if (exams.some(e => e.passed)) unlock('exam_passed');
  if (exams.some(e => e.correctAnswers === e.totalQuestions)) unlock('perfect_exam');
  let run = 0, best = 0;
  for (const e of exams.sort((a, b) => a.completedAt - b.completedAt)) { run = e.passed ? run + 1 : 0; best = Math.max(best, run); }
  if (best >= 5) unlock('five_passed');
  const ds = dayStreak();
  if (ds >= 3) unlock('days_3');
  if (ds >= 7) unlock('days_7');
  if (ds >= 30) unlock('days_30');
  if ((g.mistakesLearned || 0) >= 10) unlock('gaps_10');
  if ((g.mistakesLearned || 0) >= 50) unlock('gaps_50');
  if (sum.coverage >= 25) unlock('coverage_25');
  if (sum.coverage >= 50) unlock('coverage_50');
  if (sum.coverage >= 100) unlock('coverage_100');
  if (t.goalMet) unlock('daily_goal');
}

export const xp = () => store.get('gamification').xp;
export const unlocked = () => store.get('gamification').achievements;
