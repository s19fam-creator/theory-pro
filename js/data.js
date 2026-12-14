// Theory Pro – טעינת נתוני המאגר הרשמי וסינון לפי דרגת רישיון
import * as store from './storage.js';

const state = { all: [], byId: new Map(), meta: null, categories: [], signs: [], signParts: [], questionSigns: [], qSignParts: new Map(), signsMeta: null, explanations: {}, license: 'B', pool: [], poolIds: new Set() };

export const LICENSES = [
  { id: 'B', label: 'B – רכב פרטי' },
  { id: 'A', label: 'A – אופנוע' },
  { id: '1', label: '1 – טרקטור' },
  { id: 'C1', label: 'C1 – משאית קלה' },
  { id: 'C', label: 'C – משאית כבדה' },
  { id: 'D', label: 'D – אוטובוס' },
];

async function getJSON(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`טעינת ${url} נכשלה (${res.status})`);
  return res.json();
}

/** אימות בזמן ריצה: שאלה ללא 4 תשובות / ללא תשובה נכונה תקינה – נפסלת */
function isValid(q) {
  return q && q.id && q.question && Array.isArray(q.answers) && q.answers.length === 4
    && q.answers.every(a => a.id && a.text) && q.answers.some(a => a.id === q.correctAnswerId)
    && new Set(q.answers.map(a => a.id)).size === 4 && Array.isArray(q.licenseTypes);
}

export async function loadData() {
  const [qs, cats, signs, expl] = await Promise.all([
    getJSON('data/questions.json'),
    getJSON('data/categories.json'),
    getJSON('data/traffic-signs.json'),
    getJSON('data/explanations.json').catch(() => ({ explanations: {} })),
  ]);
  const seen = new Set();
  state.all = qs.questions.filter(q => {
    if (!isValid(q) || seen.has(q.id)) return false;
    seen.add(q.id);
    return true;
  });
  state.byId = new Map(state.all.map(q => [q.id, q]));
  state.meta = qs.meta;
  state.categories = cats.categories;
  // לוח התמרורים הרשמי (כל התמרורים) + תמונות שאלה מהמאגר המקושרות אליו
  state.signParts = signs.parts || [];
  state.signs = (signs.signs || []).map(s => ({ ...s, questionIds: s.questionIds.filter(id => state.byId.has(id)), relatedQuestionIds: (s.relatedQuestionIds || []).filter(id => state.byId.has(id)) }));
  state.questionSigns = (signs.questionSigns || []).filter(s => s.questionIds.some(id => state.byId.has(id)));
  const partOfNumber = new Map(state.signs.map(s => [s.number, s.part]));
  state.qSignParts = new Map();
  for (const qs of state.questionSigns) {
    const parts = [...new Set(qs.signNumbers.map(n => partOfNumber.get(n)).filter(Boolean))];
    for (const id of qs.questionIds) state.qSignParts.set(id, [...new Set([...(state.qSignParts.get(id) || []), ...parts])]);
  }
  state.signsMeta = signs.meta;
  // המרת מועדפים מגרסה קודמת (מזהי תמונת שאלה s####) למספרי תמרור רשמיים
  const favs = store.get('favorites');
  if (favs.some(id => /^s\d{4,}$/.test(id))) {
    const map = new Map(state.questionSigns.map(x => [x.id, x.signNumbers]));
    store.set('favorites', [...new Set(favs.flatMap(id => (/^s\d{4,}$/.test(id) ? map.get(id) || [] : [id])))]);
  }
  state.explanations = expl.explanations || {};

  // עדכון גרסת מאגר – ההיסטוריה נשמרת; רישום הגרסה החדשה
  const meta = store.get('meta');
  if (meta.dataVersion !== qs.meta.sourceVersion) {
    store.set('meta', { ...meta, previousDataVersion: meta.dataVersion, dataVersion: qs.meta.sourceVersion, dataUpdatedAt: Date.now() });
  }
  setLicense(store.get('settings').license || 'B');
}

export function setLicense(lic) {
  state.license = lic;
  state.pool = state.all.filter(q => q.licenseTypes.includes(lic));
  state.poolIds = new Set(state.pool.map(q => q.id));
}

export const license = () => state.license;
export const pool = () => state.pool;
export const inPool = id => state.poolIds.has(id);
export const allQuestions = () => state.all;
export const getQuestion = id => state.byId.get(id);
export const meta = () => state.meta;
export const categories = () => state.categories;
export const category = key => state.categories.find(c => c.key === key || c.id === key);
/** כל תמרורי הלוח הרשמי (אינם תלויים בדרגת הרישיון) */
export const signs = () => state.signs;
export const sign = num => state.signs.find(s => s.number === num);
export const signParts = () => state.signParts;
export const signPart = part => state.signParts.find(p => p.part === +part);
/** תמונות שאלה מהמאגר (לתרגול זיהוי) – לפי דרגת הרישיון */
export const questionSigns = () => state.questionSigns.filter(s => s.licenseTypes.includes(state.license));
/** חלקי לוח התמרורים שאליהם שייכת שאלה (לפי התמרור המקושר) */
export const questionSignParts = id => state.qSignParts.get(id) || [];
export const signsMeta = () => state.signsMeta;

/** הסבר יוצג רק אם אומת. מקור האמת הוא התשובה הרשמית. */
export function verifiedExplanation(q) {
  const e = state.explanations[q.id];
  if (e && e.verified && e.text) return { text: e.text, source: e.source || null };
  if (q.explanation && q.explanationVerified) return { text: q.explanation, source: null };
  return null;
}

export const catVar = key => `var(--cat-${(category(key) || {}).id || 'rules'})`;
export const catLabel = key => (category(key) || {}).label || key;
