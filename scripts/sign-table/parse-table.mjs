// Theory Pro – פענוח טבלאות "לוח התמרורים" (צורה | מספר | פירוש | כוחו יפה) לרשומות תמרור
export const PARTS = [
  { part: 1, id: 'warning', title: 'אזהרה והתראה', range: '101–153', effectLabel: 'כוחו יפה' },
  { part: 2, id: 'mandatory', title: 'הוריה', range: '201–231', effectLabel: 'כוחו יפה' },
  { part: 3, id: 'priority', title: 'זכות קדימה', range: '301–310', effectLabel: 'כוחו יפה' },
  { part: 4, id: 'prohibition', title: 'איסורים והגבלות', range: '401–441', effectLabel: 'כוחו יפה' },
  { part: 5, id: 'transit', title: 'תחבורה ציבורית', range: '501–516', effectLabel: 'כוחו יפה' },
  { part: 6, id: 'info', title: 'מודיעין והדרכה', range: '601–640', effectLabel: 'כוחו יפה' },
  { part: 7, id: 'signals', title: 'רמזורים ובקרת נתיבים', range: '701–729', effectLabel: 'מיועד ל' },
  { part: 8, id: 'markings', title: 'סימון על פני הדרך', range: '801–821', effectLabel: '' },
  { part: 9, id: 'works', title: 'תמרורים באתר עבודה', range: '901–935', effectLabel: 'כוחו יפה' },
];
const partOf = num => PARTS.find(p => p.part === +String(num).replace(/\D/g, '')[0]);

// תיקונים ידניים לתאים שהטקסט בהם אינו ניתן לחילוץ (נבדקו מול העמוד המודפס)
const OVERRIDES = {
  '404': { effect: 'במפגש שלפניך.' },
  '602': { effect: 'בנתיבים שמתחת לשלט.' },
  '917': { effect: 'לאורך הקטע הנקוב, באתר עבודה בדרך.' },
};

function logical(visual) {
  const rev = [...visual].reverse().join('');
  return rev.replace(/[0-9A-Za-z][0-9A-Za-z.,:/%\-–]*[0-9A-Za-z]|[0-9A-Za-z]/g, m => [...m].reverse().join(''))
    .replace(/[()[\]]/g, c => ({ '(': ')', ')': '(', '[': ']', ']': '[' }[c]))
    .replace(/\s+/g, ' ').trim();
}
function textIn(runs, x0, x1, y0, y1) {
  const lines = [];
  for (const r of runs.filter(r => r.x >= x0 - 1 && r.x <= x1 + 1 && r.y > y0 && r.y < y1).sort((a, b) => b.y - a.y)) {
    let ln = lines.find(l => Math.abs(l.y - r.y) < 3);
    if (!ln) lines.push(ln = { y: r.y, runs: [] });
    ln.runs.push(r);
  }
  return lines.sort((a, b) => b.y - a.y)
    .map(l => logical(l.runs.sort((a, b) => a.x - b.x).map(r => r.s).join('')))
    .filter(Boolean).join(' ')
    .replace(/\s+([.,:;])/g, '$1').replace(/\s+/g, ' ').trim();
}

/** pages: פלט readPdf. מחזיר { signs, problems } */
export function parseSignTable(pages) {
  const signs = [];
  const problems = [];
  for (const p of pages) {
    const segs = p.paths.filter(q => q.y1 - q.y0 < 2 && q.x1 - q.x0 > 15);
    if (segs.length < 4) continue;
    const cols = [];
    for (const s of segs) {
      let c = cols.find(c => Math.abs(c.x0 - s.x0) < 4 && Math.abs(c.x1 - s.x1) < 4);
      if (!c) cols.push(c = { x0: s.x0, x1: s.x1, n: 0 });
      c.n++;
    }
    const main = cols.filter(c => c.n >= 2).sort((a, b) => b.x0 - a.x0);
    if (main.length < 3) { problems.push({ page: p.page, reason: 'לא זוהו עמודות' }); continue; }
    const [cImg, cNum, cMean] = main;
    const cEff = main[3] || null;
    const covers = (s, c) => s.x0 <= c.x0 + 4 && s.x1 >= c.x1 - 4;
    const ys = c => [...new Set(segs.filter(s => covers(s, c)).map(s => Math.round(s.y0 * 2) / 2))].sort((a, b) => b - a);
    const numLines = ys(cNum), meanLines = ys(cMean);
    for (let i = 0; i + 1 < numLines.length; i++) {
      const top = numLines[i], bot = numLines[i + 1];
      const nums = textIn(p.runs, cNum.x0, cNum.x1, bot, top).match(/\d{3}פ?|פ\d{3}/g);
      if (!nums) continue;
      const gTop = meanLines.filter(y => y >= top - 1).sort((a, b) => a - b)[0] ?? top;
      const gBot = meanLines.filter(y => y <= bot + 1).sort((a, b) => b - a)[0] ?? bot;
      const meaning = textIn(p.runs, cMean.x0, cMean.x1, gBot, gTop);
      const effect = cEff ? textIn(p.runs, cEff.x0, cEff.x1, gBot, gTop) : '';
      const ims = p.images.filter(b => { const cy = (b.y0 + b.y1) / 2, cx = (b.x0 + b.x1) / 2; return cy > bot && cy < top && cx > cNum.x0 && b.x1 - b.x0 > 8; });
      const crop = ims.length
        ? { x0: Math.min(...ims.map(b => b.x0)), x1: Math.max(...ims.map(b => b.x1)), y0: Math.min(...ims.map(b => b.y0)), y1: Math.max(...ims.map(b => b.y1)) }
        : { x0: cImg.x0, x1: cImg.x1, y0: bot, y1: top };
      for (const raw of nums) {
        const number = raw.replace(/^פ(\d{3})$/, '$1פ');
        const part = partOf(number);
        if (!part) continue;
        const s = { number, part: part.part, meaning, effect, page: p.page, crop, pageSize: [p.width, p.height] };
        if (OVERRIDES[number]) Object.assign(s, OVERRIDES[number], { manualFix: true });
        if (/[^֐-׿0-9A-Za-z\s.,:;"'()\-–%/״׳?!+=[\]׃·°]/.test(s.meaning + s.effect)) problems.push({ page: p.page, number, reason: 'תווים לא מפוענחים' });
        if (!signs.some(x => x.number === number)) signs.push(s);
      }
    }
  }
  return { signs, problems };
}
