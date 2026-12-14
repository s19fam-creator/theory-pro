#!/usr/bin/env node
/**
 * Theory Pro – ייבוא "לוח התמרורים" הרשמי (משרד התחבורה, ספטמבר 2022) וקישורו לשאלות המאגר
 *
 * שימוש:  node scripts/import-signs.mjs --pdf="<נתיב ל-PDF של לוח התמרורים>" [--skip-images]
 *
 * שלבים: קריאת ה-PDF (טקסט, קווי טבלה ומיקומי תמונות) → חילוץ מספר/פירוש/תחולה/חלק לכל תמרור →
 *        חיתוך תמונת כל תמרור לקובץ assets/signs/<מספר>.jpg (Windows: PowerShell + Windows.Data.Pdf) →
 *        קישור שאלות התמרורים במאגר לתמרור הרשמי: מספר בתשובה הנכונה, השוואת תמונות, או קישור ידני שנבדק
 *        (scripts/sign-table/manual-links.json) → כתיבת data/traffic-signs.json ו-data/signs-report.json
 *
 * יש להריץ אחרי scripts/import-questions.mjs (משתמש ב-data/questions.json).
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { readPdf } from './sign-table/pdf-reader.mjs';
import { parseSignTable, PARTS } from './sign-table/parse-table.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const HERE = path.join(ROOT, 'scripts', 'sign-table');
const args = process.argv.slice(2);
const PDF = (args.find(a => a.startsWith('--pdf=')) || '').slice(6);
const SKIP_IMAGES = args.includes('--skip-images');
const TABLE_PAGES = [7, 76]; // עמודי הטבלה (עמ' 77 ואילך – נספחים)
const SOURCE = {
  title: 'לוח התמרורים (לות"ם)',
  publisher: 'משרד התחבורה והבטיחות בדרכים',
  edition: 'ספטמבר 2022',
  citation: 'ע"פ ק"ת התשפ"ב עמ\' 4048, מס\' 10328 מיום 13.09.2022',
};

if (!PDF || !fs.existsSync(PDF)) { console.error('✗ יש לציין --pdf=<נתיב לקובץ לוח התמרורים>'); process.exit(1); }

const fileOf = n => n.replace('פ', 'p') + '.jpg';
const SIGN_DIR = path.join(ROOT, 'assets', 'signs');

// ---------- 1. חילוץ הטבלה ----------
console.log('… קורא את לוח התמרורים');
const { pages } = readPdf(PDF);
const { signs: raw, problems } = parseSignTable(pages.filter(p => p.page >= TABLE_PAGES[0] && p.page <= TABLE_PAGES[1]));
raw.sort((a, b) => a.part - b.part || a.number.localeCompare(b.number, 'he', { numeric: true }));
console.log(`✓ ${raw.length} תמרורים, ${problems.length} בעיות חילוץ`);

// ---------- 2. תמונות ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'theorypro-signs-'));
const ps = (script, params) => execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(HERE, script), ...params], { encoding: 'utf8', maxBuffer: 1 << 26 });
if (!SKIP_IMAGES) {
  console.log('… חותך תמונות תמרורים');
  fs.rmSync(SIGN_DIR, { recursive: true, force: true });
  fs.mkdirSync(SIGN_DIR, { recursive: true });
  const jobs = raw.map(s => ({ file: fileOf(s.number), page: s.page, ...s.crop, pageW: s.pageSize[0], pageH: s.pageSize[1] }));
  fs.writeFileSync(path.join(tmp, 'jobs.json'), JSON.stringify(jobs));
  console.log(ps('crop-signs.ps1', ['-Pdf', path.resolve(PDF), '-Jobs', path.join(tmp, 'jobs.json'), '-OutDir', SIGN_DIR]).trim());
}
const missing = raw.filter(s => !fs.existsSync(path.join(SIGN_DIR, fileOf(s.number))));
if (missing.length) { console.error('✗ חסרות תמונות:', missing.map(s => s.number).join(', ')); process.exit(1); }

// ---------- 3. קישור לשאלות המאגר ----------
const { questions, meta: qMeta } = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'questions.json'), 'utf8'));
const manual = JSON.parse(fs.readFileSync(path.join(HERE, 'manual-links.json'), 'utf8'));
const numbers = new Set(raw.map(s => s.number));
const correctText = q => q.answers.find(a => a.id === q.correctAnswerId).text;

// קבוצות לפי תמונה (שאלות קטגוריית תמרורים שיש בהן תמונה)
const groups = new Map();
for (const q of questions) {
  if (q.category !== 'תמרורים' || !q.imageUrl) continue;
  const isMeaningQ = /פירוש|משמעות|מה מורה|על מה מורה|מה מציין|מה מסמן/.test(q.question);
  let g = groups.get(q.imageUrl);
  if (!g) groups.set(q.imageUrl, g = { image: q.imageUrl, questionIds: [], primaryQuestionId: q.id, isMeaningQuestion: isMeaningQ, licenseTypes: [] });
  g.questionIds.push(q.id);
  g.licenseTypes = [...new Set([...g.licenseTypes, ...q.licenseTypes])];
  if (isMeaningQ && !g.isMeaningQuestion) Object.assign(g, { primaryQuestionId: q.id, isMeaningQuestion: true });
}
// שאלות מקטגוריות אחרות עם אותה תמונה
for (const q of questions) {
  const g = q.category !== 'תמרורים' && q.imageUrl && groups.get(q.imageUrl);
  if (g && !g.questionIds.includes(q.id)) g.questionIds.push(q.id);
}

// טביעות אצבע חזותיות
console.log('… משווה תמונות');
const bankDir = path.join(tmp, 'bank');
fs.mkdirSync(bankDir, { recursive: true });
for (const g of groups.values()) fs.copyFileSync(path.join(ROOT, g.image), path.join(bankDir, path.basename(g.image)));
ps('image-fingerprints.ps1', ['-Out', path.join(tmp, 'fp.json'), '-Dirs', `${SIGN_DIR};${bankDir}`]);
const fp = JSON.parse(fs.readFileSync(path.join(tmp, 'fp.json'), 'utf8').replace(/^﻿/, ''));
const prep = o => { const m = o.v.reduce((a, b) => a + b, 0) / o.v.length; const d = o.v.map(x => x - m); const n = Math.hypot(...d) || 1; return { v: d.map(x => x / n), a: o.aspect }; };
const vec = Object.fromEntries(Object.entries(fp).map(([k, o]) => [k, prep(o)]));
const imgSim = (a, b) => { let s = 0; for (let i = 0; i < a.v.length; i++) s += a.v[i] * b.v[i]; return s * (0.7 + 0.3 * Math.min(a.a, b.a) / Math.max(a.a, b.a)); };
const norm = s => s.replace(/[֑-ׇ]/g, '').replace(/["'״׳.,:;()\-–!?]/g, ' ').replace(/\s+/g, ' ').trim();
const words = s => new Set(norm(s).split(' ').filter(w => w.length > 1));
const textSim = (a, b) => { const A = words(a), B = words(b); let i = 0; for (const w of A) if (B.has(w)) i++; return i / Math.max(1, Math.min(A.size, B.size)) * (2 * i / (A.size + B.size) + 1) / 2; };
const answerNumbers = t => { const m = t.trim().match(/^(?:תמרור(?:ים)?\s*)?(\d{3}פ?(?:\s*,\s*\d{3}פ?)*)\s*\.?$/); return m ? m[1].split(/\s*,\s*/).filter(n => numbers.has(n)) : []; };

const report = { generatedAt: new Date().toISOString(), signs: raw.length, extractionProblems: problems, byPart: {}, links: { answer: 0, image: 0, manual: 0, none: 0 }, unresolved: [] };
const questionSigns = [];
for (const g of groups.values()) {
  const file = path.basename(g.image);
  const qs = g.questionIds.map(id => questions.find(q => q.id === id));
  const primary = qs.find(q => q.id === g.primaryQuestionId);
  let signNumbers = [], matchedBy = 'none', score = null;
  const fromAnswers = [...new Set(qs.filter(q => q.category === 'תמרורים').flatMap(q => answerNumbers(correctText(q))))];
  if (manual[file]) { signNumbers = manual[file].signs; matchedBy = signNumbers.length ? 'manual' : 'none'; }
  else if (fromAnswers.length) { signNumbers = fromAnswers; matchedBy = 'answer'; }
  else {
    const bv = vec[file];
    const ans = correctText(primary);
    const ranked = raw.map(s => ({ n: s.number, im: imgSim(bv, vec[fileOf(s.number)]), tx: Math.max(textSim(ans, s.meaning), textSim(ans, `${s.meaning} ${s.effect}`) * 0.95) })).sort((a, b) => b.im - a.im);
    const [a, b] = ranked;
    if (a.im >= 0.9 && (a.im - b.im >= 0.03 || a.tx > b.tx + 0.05)) { signNumbers = [a.n]; matchedBy = 'image'; score = +a.im.toFixed(3); }
    else report.unresolved.push({ image: file, questionId: primary.id, answer: ans, candidates: ranked.slice(0, 3).map(r => `${r.n} (${r.im.toFixed(2)})`) });
  }
  report.links[matchedBy === 'none' ? 'none' : matchedBy]++;
  questionSigns.push({
    id: `s${primary.sourceQuestionId}`,
    imageUrl: g.image,
    meaning: correctText(primary),
    prompt: primary.question,
    primaryQuestionId: primary.id,
    isMeaningQuestion: g.isMeaningQuestion,
    questionIds: g.questionIds,
    licenseTypes: g.licenseTypes,
    signNumbers,
    matchedBy,
    ...(score != null ? { imageScore: score } : {}),
  });
}
questionSigns.sort((a, b) => a.id.localeCompare(b.id));

// אזכורי מספר תמרור בטקסט השאלה (קישור משני – "שאלות קשורות")
const mentionRe = /(?:תמרור(?:ים)?|סימון|רמזור|לתמרור|בתמרור|ותמרור)\s*(?:מס(?:פר|'|׳)?\s*)?["״]?(\d{3}פ?)/g;
const mentions = new Map();
for (const q of questions) {
  const t = `${q.question} ${q.answers.map(a => a.text).join(' ')}`;
  for (const m of t.matchAll(mentionRe)) if (numbers.has(m[1])) { if (!mentions.has(m[1])) mentions.set(m[1], new Set()); mentions.get(m[1]).add(q.id); }
}

const signs = raw.map(s => {
  const linked = questionSigns.filter(x => x.signNumbers.includes(s.number));
  const questionIds = [...new Set(linked.flatMap(x => x.questionIds))];
  const related = [...(mentions.get(s.number) || [])].filter(id => !questionIds.includes(id));
  const base = s.number.endsWith('פ') ? s.number.slice(0, -1) : null;
  return {
    id: s.number,
    number: s.number,
    part: s.part,
    meaning: s.meaning,
    effect: s.effect,
    image: `assets/signs/${fileOf(s.number)}`,
    ...(base && numbers.has(base) ? { variantOf: base, lightEmitting: true } : {}),
    questionIds,
    relatedQuestionIds: related,
    licenseTypes: [...new Set(linked.flatMap(x => x.licenseTypes))],
    page: s.page,
    ...(s.manualFix ? { manualFix: true } : {}),
  };
});
for (const p of PARTS) report.byPart[p.part] = signs.filter(s => s.part === p.part).length;
report.signsWithQuestions = signs.filter(s => s.questionIds.length).length;
report.questionImages = questionSigns.length;

const out = {
  meta: {
    source: SOURCE,
    signCount: signs.length,
    questionsSource: { datasetTitle: qMeta.datasetTitle, sourceVersion: qMeta.sourceVersion },
    importedAt: report.generatedAt,
    note: 'פירוש ותחולה הועתקו מלוח התמרורים הרשמי. קישור שאלות המאגר לתמרורים: לפי מספר בתשובה, השוואת תמונות או בדיקה ידנית.',
  },
  parts: PARTS.map(p => ({ ...p, count: report.byPart[p.part] })),
  signs,
  questionSigns,
};
fs.writeFileSync(path.join(ROOT, 'data', 'traffic-signs.json'), JSON.stringify(out));
fs.writeFileSync(path.join(ROOT, 'data', 'signs-report.json'), JSON.stringify(report, null, 1));
fs.rmSync(tmp, { recursive: true, force: true });

console.log(`✓ נכתב data/traffic-signs.json: ${signs.length} תמרורים רשמיים (לפי חלקים: ${Object.values(report.byPart).join('/')})`);
console.log(`✓ ${questionSigns.length} תמונות שאלה: ${report.links.answer} לפי מספר בתשובה, ${report.links.image} לפי תמונה, ${report.links.manual} ידני, ${report.links.none} ללא תמרור בלוח`);
console.log(`✓ ${report.signsWithQuestions} תמרורים מקושרים לשאלות רשמיות`);
if (report.unresolved.length) { console.log(`⚠ ${report.unresolved.length} תמונות דורשות בדיקה ידנית (ראו data/signs-report.json)`); process.exitCode = 2; }
