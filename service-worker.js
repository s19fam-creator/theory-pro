// Theory Pro – Service Worker: עבודה ללא אינטרנט לאחר שמירת הנתונים
const VERSION = 'v1.1.0';
const SHELL = `theorypro-shell-${VERSION}`;
const IMAGES = 'theorypro-images-v1';   // נשמר בין גרסאות – אין צורך להוריד שוב תמונות
const FONTS = 'theorypro-fonts-v1';

const SHELL_FILES = [
  './', 'index.html', 'manifest.json',
  'css/styles.css', 'css/components.css', 'css/responsive.css',
  'js/app.js', 'js/ui.js', 'js/data.js', 'js/storage.js', 'js/exam.js', 'js/practice.js', 'js/adaptive-learning.js',
  'js/readiness.js', 'js/statistics.js', 'js/traffic-signs.js', 'js/gamification.js', 'js/plan.js',
  'data/questions.json', 'data/categories.json', 'data/traffic-signs.json', 'data/explanations.json',
  'assets/vendor/lucide.min.js', 'assets/vendor/chart.umd.min.js',
  'assets/icons/icon.svg', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(SHELL).then(c => c.addAll(SHELL_FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('theorypro-shell-') && k !== SHELL).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // תמונות שאלות – cache first
  if (url.origin === location.origin && (url.pathname.includes('/assets/questions/') || url.pathname.includes('/assets/signs/'))) {
    e.respondWith(caches.open(IMAGES).then(async c => {
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    }));
    return;
  }

  // גופנים חיצוניים – cache first
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(async c => {
      const hit = await c.match(req);
      if (hit) return hit;
      try { const res = await fetch(req); c.put(req, res.clone()); return res; } catch { return new Response('', { status: 504 }); }
    }));
    return;
  }

  if (url.origin !== location.origin) return;

  // מעטפת ונתונים – network first עם נפילה למטמון (עדכוני מאגר נקלטים כשיש רשת)
  e.respondWith((async () => {
    const c = await caches.open(SHELL);
    try {
      const res = await fetch(req);
      if (res.ok) c.put(req, res.clone());
      return res;
    } catch {
      const hit = await c.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (req.mode === 'navigate') return c.match('index.html');
      throw new Error('offline');
    }
  })());
});
