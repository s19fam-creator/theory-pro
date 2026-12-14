#!/usr/bin/env node
/**
 * Theory Pro – ETL: ייבוא מאגר השאלות הרשמי של משרד התחבורה (data.gov.il)
 *
 * שימוש:  node scripts/import-questions.mjs [--no-images] [--from=path/to/records.json]
 *
 * שלבים: הורדה מ-CKAN Datastore API → חילוץ שאלה/תשובות/מזהה תשובה נכונה/דרגות/קטגוריה/תמונה →
 *        ניקוי HTML ונרמול תווים (כולל B קירילית) → אימות → בדיקת כפילויות → הורדת תמונות →
 *        כתיבת data/questions.json, data/categories.json, data/import-report.json
 *        (מרכז התמרורים נבנה בנפרד: scripts/import-signs.mjs)
 *
 * הערה: הסקריפט כתוב ב-Node.js (ולא Python כפי שהוצע באפיון) כי זו הסביבה הזמינה; הלוגיקה זהה.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATASET_ID = 'tqhe';
const RESOURCE_ID = 'bf7cb748-f220-474b-a4d5-2d59f93db28d';
const API = 'https://data.gov.il/api/3/action';
const args = process.argv.slice(2);
const NO_IMAGES = args.includes('--no-images');
const FROM = (args.find(a => a.startsWith('--from=')) || '').slice(7);

// ---------- נרמול ----------
const CYRILLIC = { 'А': 'A', 'В': 'B', 'С': 'C', 'Д': 'D', 'а': 'a', 'с': 'c', 'е': 'e', 'о': 'o', 'р': 'p' };
const LICENSES = ['B', 'A', 'A1', 'A2', 'C1', 'C', 'D', '1'];

function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&amp;/g, '&');
}
function clean(s) {
  return decodeEntities(String(s ?? '').replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, ''))
    .replace(/[‎‏‪-‮]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}
function normLicense(tok) {
  return tok.split('').map(c => CYRILLIC[c] ?? c).join('').trim().toUpperCase();
}

// ---------- תיוג תת-נושאים (סיווג אוטומטי לפי מילות מפתח) ----------
const SUBTOPICS = {
  'חוקי התנועה': [
    ['זכות קדימה', /זכות קדימה|זכות הקדימה|לתת זכות|יתן זכות|ייתן|מתן זכות/],
    ['צמתים', /צומת|כיכר|מעגל תנועה|רמזור|פנייה|לפנות|פונה/],
    ['עקיפה', /עקיפה|לעקוף|עוקף|עקיפת/],
    ['מהירות', /מהירות|קמ"ש|קמ״ש/],
    ['חניה', /חני|לחנות|עציר|להעמיד|העמדת|עומד/],
  ],
  'בטיחות': [
    ['מרחק', /מרחק|רווח|שתי שניות|שלוש שניות|דרך עצירה|דרך הבלימה|זמן תגובה/],
    ['מזג אוויר', /גשם|ערפל|חלקלק|מזג|לילה|ראות|סנוור|רטוב|שלג|אבק|חשיכה|תאורה/],
    ['עייפות', /עייפ|אלכוהול|סמים|תרופ|ריכוז|הסח|טלפון|נמנום|שינה|קשב/],
    ['הולכי רגל', /הולך רגל|הולכי רגל|הולכי-רגל|ילד|רוכב אופניים|רוכבי אופניים|מעבר חציה|מעבר חצייה|קשיש/],
  ],
  'הכרת הרכב': [
    ['צמיגים', /צמיג|גלגל|סוליה|חריצ/],
    ['בלמים', /בלם|בלמים|בלימה|ABS/],
    ['תחזוקה', /שמן|מצבר|נוזל|מנוע|תחזוק|רדיאטור|מצת|מסנן|קירור|דלק|מגב|נורה|פנס/],
    ['מערכות בטיחות', /חגור|כרית|משענת ראש|מושב בטיחות|ESP|בקרת|מערכת בטיחות|מערכות בטיחות|מראה/],
  ],
  'תמרורים': [
    ['סימוני כביש', /סימון|קו הפרדה|קו עציר|אבני שפה|אבן שפה|קו לבן|קו צהוב|קווים|קו רצוף|קו מקווקו|שטח הפרדה|צבוע|מסומנ|חיצים על/],
    ['איסור', /אסור|אסורה|אין כניסה|אין פני|אין עקיפה|אין חניה|אין עצירה|הגבלת|מהירות מרבית|לא יעלה|מוגבל/],
    ['הוריה', /חובה|חייב|יש ל|סע |סעו|פנה |נתיב|מקום חניה|תחנת|מעבר חציה|דרך ל|בכיוון|תן זכות|עצור/],
    ['אזהרה', /לפניך|קרבה|סכנה|זהירות|התקרבות|מתקרב|עלולי|צפוי|ירידה|עלייה|עקומה|כביש חלקלק|עבודות|היצרות|צר|משובש|פתאומי/],
  ],
};
function subtopicsFor(category, text) {
  const rules = SUBTOPICS[category] || [];
  return rules.filter(([, re]) => re.test(text)).map(([name]) => name);
}

// תשובות שמשמעותן תלויה בסדר – אין לערבב
const ORDER_DEPENDENT = /כל התשובות|כל הנ"ל|כל הנ״ל|אף אחת מה|אף תשובה|שתי התשובות|התשובות הקודמות|תשובות [אבגד1-4]|תשובה [אבגד1-4]|[אבגד]' ו/;

// ---------- הורדה ----------
async function fetchJSON(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'TheoryPro-Importer/1.0' } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

async function loadRecords() {
  if (FROM) return { records: JSON.parse(await fs.readFile(FROM, 'utf8')).result?.records ?? [], meta: {} };
  console.log('↓ מוריד מטא-דאטה של המאגר…');
  const pkg = (await fetchJSON(`${API}/package_show?id=${DATASET_ID}`)).result;
  const resource = pkg.resources.find(r => r.id === RESOURCE_ID) || pkg.resources.find(r => r.datastore_active);
  console.log(`↓ מוריד רשומות (${resource.name})…`);
  const ds = (await fetchJSON(`${API}/datastore_search?resource_id=${resource.id}&limit=10000`)).result;
  return {
    records: ds.records,
    meta: {
      datasetTitle: pkg.title,
      datasetVersion: pkg.version,
      license: pkg.license_title,
      licenseUrl: pkg.license_url,
      resourceName: resource.name,
      resourceLastModified: resource.last_modified,
      datasetUrl: 'https://data.gov.il/he/datasets/ministry_of_transport/tqhe',
      total: ds.total,
    },
  };
}

// ---------- חילוץ ----------
function parseRecord(rec) {
  const issues = [];
  const title = clean(rec.title2);
  const m = title.match(/^(\d+)\s*[.\-–]\s*(.+)$/);
  if (!m) return { error: 'לא נמצא מספר שאלה בכותרת', raw: title };
  const sourceQuestionId = m[1].padStart(4, '0');
  const question = m[2].trim();
  const html = String(rec.description4 || '');

  const lis = [...html.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)].map(x => x[1]);
  const answers = [];
  let correctAnswerId = null;
  let correctCount = 0;
  lis.forEach((li, i) => {
    const text = clean(li);
    const id = `${sourceQuestionId}-${i + 1}`;
    // מבנה השדה נבדק בפועל: span id="correctAnswerNNNN" על התשובה הנכונה, כאשר NNNN = מספר השאלה
    const cm = li.match(/id\s*=\s*["']correctAnswer(\d+)["']/i);
    if (cm) {
      correctCount++;
      correctAnswerId = id;
      if (cm[1].replace(/^0+/, '') !== sourceQuestionId.replace(/^0+/, '')) issues.push(`מזהה correctAnswer (${cm[1]}) אינו תואם למספר השאלה`);
    }
    answers.push({ id, text });
  });

  // תמונה: מאתרים כתובת https גם כאשר המרכאות שבורות; src שאינו כתובת תקינה = תמונה חסרה (פסילה),
  // אלא אם alt="nan" (רשומה ללא תמונה בפועל)
  let img = null;
  const imgTag = html.match(/<img[^>]*>/i)?.[0];
  if (imgTag) {
    const url = imgTag.match(/https?:\/\/[^"'\s>]+/i)?.[0];
    const alt = imgTag.match(/alt\s*=\s*["']([^"']*)["']/i)?.[1];
    if (url) img = [null, url];
    else if (alt !== 'nan') issues.push('תמונה חסרה (כתובת לא תקינה)');
  }
  const licTokens = [...html.matchAll(/«\s*([^»]+?)\s*»/g)].map(x => normLicense(x[1]));
  const licenseTypes = [...new Set(licTokens)].filter(l => LICENSES.includes(l));

  if (answers.length !== 4) issues.push(`מספר תשובות לא תקין (${answers.length})`);
  if (correctCount !== 1) issues.push(`מספר תשובות נכונות לא תקין (${correctCount})`);
  if (answers.some(a => !a.text)) issues.push('תשובה ריקה');
  if (!question) issues.push('טקסט שאלה ריק');
  if (!licenseTypes.length) issues.push('לא נמצאו דרגות רישיון');

  const category = clean(rec.category);
  const allText = question + ' ' + answers.map(a => a.text).join(' ');
  const correctText = answers.find(a => a.id === correctAnswerId)?.text || '';
  const tags = subtopicsFor(category, category === 'תמרורים' ? question + ' ' + correctText : allText);

  return {
    issues,
    q: {
      id: `q${sourceQuestionId}`,
      sourceQuestionId,
      licenseTypes,
      category,
      subcategory: tags[0] || 'כללי',
      question,
      answers,
      correctAnswerId,
      imageUrl: null,
      imageSourceUrl: img ? img[1] : null,
      explanation: null,
      explanationVerified: false,
      difficulty: null,
      tags,
      shuffleAllowed: !answers.some(a => ORDER_DEPENDENT.test(a.text)),
      source: 'משרד התחבורה – מאגר השאלות והתשובות הרשמי',
      sourceVersion: null,
    },
  };
}

async function downloadImages(questions) {
  const dir = path.join(ROOT, 'assets', 'questions');
  await fs.mkdir(dir, { recursive: true });
  const urls = [...new Set(questions.map(q => q.imageSourceUrl).filter(Boolean))];
  const failed = new Set();
  let done = 0;
  const queue = [...urls];
  async function worker() {
    while (queue.length) {
      const url = queue.shift();
      const file = path.join(dir, path.basename(new URL(url).pathname));
      try {
        try { const st = await fs.stat(file); if (st.size > 200) { done++; continue; } } catch {}
        let ok = false;
        for (let attempt = 0; attempt < 3 && !ok; attempt++) {
          try {
            const res = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 TheoryPro-Importer/1.0' } });
            const type = res.headers.get('content-type') || '';
            if (!res.ok || !type.startsWith('image/')) throw new Error(`HTTP ${res.status} ${type}`);
            const buf = Buffer.from(await res.arrayBuffer());
            if (buf.length < 200) throw new Error('קובץ קטן מדי');
            await fs.writeFile(file, buf);
            ok = true;
          } catch (e) { if (attempt === 2) throw e; }
        }
      } catch (e) {
        failed.add(url);
        console.warn(`  ✗ תמונה נכשלה: ${url} (${e.message})`);
      }
      done++;
      if (done % 50 === 0) console.log(`  תמונות: ${done}/${urls.length}`);
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  return failed;
}

async function main() {
  const { records, meta } = await loadRecords();
  console.log(`✓ התקבלו ${records.length} רשומות`);
  const report = { generatedAt: new Date().toISOString(), source: meta, totalRecords: records.length, rejected: [], duplicates: [], warnings: [] };
  const sourceVersion = meta.resourceLastModified ? `v${meta.datasetVersion}-${meta.resourceLastModified.slice(0, 10)}` : 'unknown';

  const byId = new Map();
  const bySignature = new Map();
  for (const rec of records) {
    const parsed = parseRecord(rec);
    if (parsed.error) { report.rejected.push({ recordId: rec._id, reason: parsed.error }); continue; }
    const { q, issues } = parsed;
    if (issues.length) { report.rejected.push({ id: q.id, reasons: issues }); continue; }
    if (byId.has(q.id)) { report.duplicates.push({ id: q.id, reason: 'מזהה כפול' }); continue; }
    const sig = (q.question + '|' + q.answers.map(a => a.text).sort().join('|') + '|' + (q.imageSourceUrl || '')).replace(/\s/g, '');
    if (bySignature.has(sig)) { report.duplicates.push({ id: q.id, duplicateOf: bySignature.get(sig), reason: 'תוכן זהה' }); continue; }
    q.sourceVersion = sourceVersion;
    byId.set(q.id, q);
    bySignature.set(sig, q.id);
  }
  let questions = [...byId.values()].sort((a, b) => a.sourceQuestionId.localeCompare(b.sourceQuestionId));

  if (!NO_IMAGES) {
    console.log('↓ מוריד תמונות…');
    const failed = await downloadImages(questions);
    questions = questions.filter(q => {
      if (q.imageSourceUrl && failed.has(q.imageSourceUrl)) { report.rejected.push({ id: q.id, reasons: ['תמונה חסרה'] }); return false; }
      return true;
    });
  }
  for (const q of questions) {
    if (q.imageSourceUrl) q.imageUrl = `assets/questions/${path.basename(new URL(q.imageSourceUrl).pathname)}`;
  }

  // ---------- קטגוריות ----------
  const catOrder = ['חוקי התנועה', 'תמרורים', 'בטיחות', 'הכרת הרכב'];
  const catMeta = {
    'חוקי התנועה': { id: 'rules', label: 'חוקי תנועה', icon: 'scale', color: '#2563EB' },
    'תמרורים': { id: 'signs', label: 'תמרורים', icon: 'signpost', color: '#D97706' },
    'בטיחות': { id: 'safety', label: 'נהיגה בטוחה', icon: 'shield-check', color: '#059669' },
    'הכרת הרכב': { id: 'vehicle', label: 'הכרת הרכב', icon: 'car', color: '#7C3AED' },
  };
  const categories = catOrder.filter(c => questions.some(q => q.category === c)).map(c => ({
    key: c,
    ...catMeta[c],
    subcategories: (SUBTOPICS[c] || []).map(([n]) => n),
    countByLicense: Object.fromEntries(LICENSES.map(l => [l, questions.filter(q => q.category === c && q.licenseTypes.includes(l)).length]).filter(([, n]) => n)),
  }));
  for (const q of questions) if (!catMeta[q.category]) report.warnings.push(`קטגוריה לא מוכרת: ${q.category} (${q.id})`);

  // תמרורים: נבנים בנפרד מלוח התמרורים הרשמי – scripts/import-signs.mjs
  const signImages = new Set(questions.filter(q => q.category === 'תמרורים' && q.imageUrl).map(q => q.imageUrl));

  for (const q of questions) delete q.imageSourceUrl;

  const meta2 = { ...meta, sourceVersion, importedAt: report.generatedAt, groupsAutoClassified: true };
  await fs.mkdir(path.join(ROOT, 'data'), { recursive: true });
  await fs.writeFile(path.join(ROOT, 'data', 'questions.json'), JSON.stringify({ meta: meta2, questions }));
  await fs.writeFile(path.join(ROOT, 'data', 'categories.json'), JSON.stringify({ meta: meta2, categories }, null, 1));
  try { await fs.access(path.join(ROOT, 'data', 'explanations.json')); }
  catch { await fs.writeFile(path.join(ROOT, 'data', 'explanations.json'), JSON.stringify({ meta: { note: 'הסברים יוצגו רק אם verified=true. אין להציג הסבר לא מאומת כעובדה.' }, explanations: {} }, null, 1)); }

  report.accepted = questions.length;
  report.byLicense = Object.fromEntries(LICENSES.map(l => [l, questions.filter(q => q.licenseTypes.includes(l)).length]));
  report.byCategory = Object.fromEntries(categories.map(c => [c.key, questions.filter(q => q.category === c.key).length]));
  report.withImages = questions.filter(q => q.imageUrl).length;
  report.signQuestionImages = signImages.size;
  await fs.writeFile(path.join(ROOT, 'data', 'import-report.json'), JSON.stringify(report, null, 1));

  console.log(`✓ נקלטו ${questions.length} שאלות תקינות (B: ${report.byLicense.B}), נפסלו ${report.rejected.length}, כפילויות ${report.duplicates.length}, תמונות תמרורים ${signImages.size}`);
  console.log('  לעדכון מרכז התמרורים: node scripts/import-signs.mjs --pdf=<לוח התמרורים.pdf>');
}

main().catch(e => { console.error('✗', e); process.exit(1); });
