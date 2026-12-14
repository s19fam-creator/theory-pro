// Theory Pro – מד מוכנות (0–100). אינו הסתברות מוכחת למעבר המבחן.
import * as store from './storage.js';
import * as data from './data.js';
import { summarize } from './adaptive-learning.js';

export const PASS_MARK = 26;
export const EXAM_SIZE = 30;
export const EXAM_MINUTES = 40;

export const examsForLicense = () => store.get('exams').filter(e => e.licenseType === data.license() && e.completedAt).sort((a, b) => a.completedAt - b.completedAt);

export function computeReadiness() {
  const sum = summarize();
  const progress = store.get('progress');
  const exams = examsForLicense();
  const last5 = exams.slice(-5);

  // 1. ביצועים בחמש סימולציות אחרונות (40%)
  const examPerf = last5.length ? last5.reduce((s, e) => s + (e.correctAnswers / e.totalQuestions) * 100, 0) / last5.length : null;

  // 2. הצלחה בשאלות חדשות – ניסיון ראשון (20%)
  let firstN = 0, firstC = 0, revA = 0, revC = 0;
  for (const q of data.pool()) {
    const p = progress[q.id];
    if (!p || !p.attempts) continue;
    if (p.firstAttemptCorrect != null) { firstN++; if (p.firstAttemptCorrect) firstC++; }
    revA += p.reviewAttempts || 0; revC += p.reviewCorrect || 0;
  }
  const newSuccess = firstN >= 10 ? (firstC / firstN) * 100 : null;

  // 3. כיסוי המאגר (15%)
  const coverage = sum.coverage;

  // 4. שליטה בנושאים – ממוצע הצלחה בקטגוריות (נושא עם פחות מ-10 ניסיונות נחשב 0) (15%)
  const cats = Object.values(sum.byCat).filter(c => c.total > 0);
  const topicMastery = sum.attempts ? cats.reduce((s, c) => s + (c.attempts >= 10 ? (c.correct / c.attempts) * 100 : 0), 0) / cats.length : null;

  // 5. הצלחה בחזרה על טעויות (10%)
  const mistakeReview = revA >= 5 ? (revC / revA) * 100 : null;

  const components = [
    { key: 'exams', label: 'ביצועים ב-5 סימולציות אחרונות', weight: 40, value: examPerf, note: `${last5.length}/5 מבחנים` },
    { key: 'new', label: 'הצלחה בשאלות חדשות', weight: 20, value: newSuccess, note: `${firstN} שאלות` },
    { key: 'coverage', label: 'כיסוי המאגר', weight: 15, value: coverage, note: `${sum.attempted}/${sum.total}` },
    { key: 'topics', label: 'שליטה בנושאים', weight: 15, value: topicMastery, note: '' },
    { key: 'review', label: 'הצלחה בחזרה על טעויות', weight: 10, value: mistakeReview, note: `${revA} ניסיונות` },
  ];
  // רכיב ללא נתונים נספר כ-0 – כך הציון לא מנופח כשחסר מידע
  const score = Math.round(components.reduce((s, c) => s + (c.value || 0) * c.weight / 100, 0));
  const missing = components.filter(c => c.value == null).length;
  const sufficient = exams.length >= 1 && sum.attempted >= 50 && missing <= 1;

  // תנאי מוכנות מוצעים
  const passedStreak5 = last5.length === 5 && last5.every(e => e.passed);
  const avg5 = last5.length ? last5.reduce((s, e) => s + e.correctAnswers, 0) / last5.length : null;
  const catChecks = cats.map(c => ({ key: Object.keys(sum.byCat).find(k => sum.byCat[k] === c), acc: c.attempts ? (c.correct / c.attempts) * 100 : null, attempts: c.attempts }));
  const MIN_CAT = 20;
  const conditions = [
    { label: 'ציון מוכנות 85 ומעלה', met: score >= 85, detail: `${score}` },
    { label: 'חמישה מבחנים רצופים שעברו', met: passedStreak5, detail: `${countTrailingPassed(exams)} ברצף` },
    { label: 'ממוצע 28/30 בחמשת המבחנים האחרונים', met: last5.length === 5 && avg5 >= 28, detail: avg5 == null ? 'אין מבחנים' : `${avg5.toFixed(1)}/30` },
    { label: 'כיסוי 80% מהמאגר', met: coverage >= 80, detail: `${Math.round(coverage)}%` },
    { label: `85% הצלחה בכל קטגוריה (מינימום ${MIN_CAT} תרגולים)`, met: catChecks.every(c => c.attempts >= MIN_CAT && c.acc >= 85), detail: catChecks.map(c => `${data.catLabel(c.key)}: ${c.attempts >= MIN_CAT ? Math.round(c.acc) + '%' : 'חסר'}`).join(' · ') },
  ];
  return { score, components, sufficient, conditions, ready: sufficient && conditions.every(c => c.met), sum, exams };
}

function countTrailingPassed(exams) {
  let n = 0;
  for (let i = exams.length - 1; i >= 0 && exams[i].passed; i--) n++;
  return n;
}

export function readinessLabel(r) {
  if (!r.sufficient) return 'אין עדיין מספיק נתונים';
  if (r.ready) return 'עומד/ת בכל תנאי המוכנות';
  if (r.score >= 85) return 'קרוב/ה מאוד';
  if (r.score >= 65) return 'בדרך הנכונה';
  if (r.score >= 40) return 'בתהליך';
  return 'בתחילת הדרך';
}
