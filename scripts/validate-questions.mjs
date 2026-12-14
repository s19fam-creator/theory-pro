#!/usr/bin/env node
/**
 * Theory Pro – אימות קובצי הנתונים לאחר ייבוא.
 * שימוש: node scripts/validate-questions.mjs
 * יוצא עם קוד 1 אם נמצאה שגיאה חוסמת.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'data', f), 'utf8'));
const errors = [];
const warnings = [];

const { meta, questions } = read('questions.json');
const { categories } = read('categories.json');
const { signs, parts = [], questionSigns = [] } = read('traffic-signs.json');
const catKeys = new Set(categories.map(c => c.key));
const ids = new Set();

for (const q of questions) {
  const where = `${q.id}`;
  if (ids.has(q.id)) errors.push(`${where}: מזהה כפול`);
  ids.add(q.id);
  for (const f of ['id', 'sourceQuestionId', 'licenseTypes', 'category', 'question', 'answers', 'correctAnswerId', 'source', 'sourceVersion']) {
    if (q[f] == null || q[f] === '') errors.push(`${where}: שדה חסר ${f}`);
  }
  if (!Array.isArray(q.answers) || q.answers.length !== 4) errors.push(`${where}: נדרשות 4 תשובות`);
  const aids = new Set(q.answers.map(a => a.id));
  if (aids.size !== q.answers.length) errors.push(`${where}: מזהי תשובות כפולים`);
  if (!aids.has(q.correctAnswerId)) errors.push(`${where}: correctAnswerId אינו קיים בתשובות`);
  if (q.answers.some(a => !a.text?.trim())) errors.push(`${where}: תשובה ריקה`);
  if (/<[a-z][^>]*>/i.test(q.question + q.answers.map(a => a.text).join(''))) errors.push(`${where}: נשאר HTML בטקסט`);
  if (/[А-яЁё]/.test(q.licenseTypes.join(''))) errors.push(`${where}: תו קירילי בדרגת רישיון`);
  if (!catKeys.has(q.category)) errors.push(`${where}: קטגוריה לא מוכרת ${q.category}`);
  if (q.imageUrl && !fs.existsSync(path.join(ROOT, q.imageUrl))) errors.push(`${where}: קובץ תמונה חסר ${q.imageUrl}`);
  if (q.explanation && !q.explanationVerified) warnings.push(`${where}: הסבר שאינו מאומת (לא יוצג)`);
}
// לוח התמרורים הרשמי
const signNums = new Set();
const partIds = new Set(parts.map(p => p.part));
for (const s of signs) {
  const where = `תמרור ${s.number}`;
  if (signNums.has(s.number)) errors.push(`${where}: מספר כפול`);
  signNums.add(s.number);
  if (!/^\d{3}פ?$/.test(s.number)) errors.push(`${where}: מספר לא תקין`);
  if (!partIds.has(s.part) || +s.number[0] !== s.part) errors.push(`${where}: חלק לא תואם (${s.part})`);
  if (!s.meaning?.trim()) errors.push(`${where}: פירוש חסר`);
  if (!fs.existsSync(path.join(ROOT, s.image))) errors.push(`${where}: תמונה חסרה ${s.image}`);
  for (const qid of [...s.questionIds, ...(s.relatedQuestionIds || [])]) if (!ids.has(qid)) errors.push(`${where}: שאלה מקושרת לא קיימת ${qid}`);
}
for (const p of parts) if (signs.filter(s => s.part === p.part).length !== p.count) errors.push(`חלק ${p.part}: ספירה לא תואמת`);
for (const x of questionSigns) {
  if (!fs.existsSync(path.join(ROOT, x.imageUrl))) errors.push(`${x.id}: תמונת שאלה חסרה`);
  for (const qid of x.questionIds) if (!ids.has(qid)) errors.push(`${x.id}: שאלה לא קיימת ${qid}`);
  for (const n of x.signNumbers) if (!signNums.has(n)) errors.push(`${x.id}: תמרור מקושר לא קיים ${n}`);
}

const B = questions.filter(q => q.licenseTypes.includes('B'));
console.log(`מקור: ${meta.datasetTitle} | גרסה ${meta.sourceVersion} | רישיון ${meta.license}`);
console.log(`שאלות: ${questions.length} | רישיון B: ${B.length} | עם תמונה (B): ${B.filter(q => q.imageUrl).length} | תמרורים בלוח: ${signs.length} | תמונות שאלה מקושרות: ${questionSigns.filter(x => x.signNumbers.length).length}/${questionSigns.length}`);
for (const c of categories) console.log(`  ${c.key}: ${B.filter(q => q.category === c.key).length}`);
if (B.length < 30) errors.push('פחות מ-30 שאלות לרישיון B – לא ניתן להרכיב מבחן');
warnings.forEach(w => console.warn('⚠', w));
if (errors.length) { errors.slice(0, 50).forEach(e => console.error('✗', e)); console.error(`✗ ${errors.length} שגיאות`); process.exit(1); }
console.log('✓ כל הבדיקות עברו');
