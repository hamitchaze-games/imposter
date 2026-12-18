// בדיקת איכות למאגרי המילים של שני המשחקים (בלי דפדפן).
// מריצים לפני כל שחרור:  node test/words-quality.js
// הבדיקה נכשלת (קוד יציאה 1) אם יש מילה שמפרה את הכללים, ומדפיסה אותה עם הסיבה.
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const ctx = { window: {} };
vm.createContext(ctx);
['words.js', 'panto-words.js'].forEach(f => vm.runInContext(fs.readFileSync(path.join(ROOT, f), 'utf8'), ctx, { filename: f }));
const CATS = ctx.window.CATEGORIES;
const PCATS = ctx.window.PANTO_CATEGORIES;
const FILTER = ctx.window.PANTO_FILTER;

const errors = [];
const fail = (where, word, why) => errors.push(where + ' · "' + word + '" · ' + why);

// ---------- כללים משותפים ----------
const MIN_WORDS = 50;          // מינימום מילים לקטגוריה של המתחזה
const MIN_HINTS = 4;           // מינימום רמזים שונים לכל מילה
const BAD_CHARS = /[?!.,;:"()\[\]{}…–—]/; // סימני שאלה/קריאה/פיסוק של משפט
const HEB_ONLY = /^[\u05d0-\u05ea\u05be\u0591-\u05c7׳״' \-0-9]+$/; // עברית, ניקוד, גרש, מקף, ספרות (כביש 6)
// ניקוד וטעמים (סַפָּר, צַבָּע, בִּצָּה): מותרים במילה, ומוסרים רק לצורך השוואה
const NIQQUD = /[\u0591-\u05bd\u05bf-\u05c7]/g;
function bare(w) { return String(w).replace(NIQQUD, ''); }

// דפוסים שמסגירים משפט, פתגם, תיאור או "סיטואציה" במקום מושג
const PHRASE_WORDS = [' של ', ' עם ', ' בלי ', ' כמו ', ' כי ', ' אבל ', ' אם ', ' או ', ' גם ', ' לא ', ' אין ', ' יש ', ' זה ', ' את ', ' על ', ' אל '];
const SENTENCE_START = /^(לשכוח|להיתפס|להירדם|להשתין|להיכנס|לחפש|לצפור|לגרד|להקיא|לשבת|ללכת|לקום|לאבד|ליפול|לפספס|לשלוח|לטעות|לדבר|לצחוק|לבכות|לשיר|לראות|לשמוע|לחכות|כש|מה |מי |איך |למה |איפה |כמה |אני |אתה |את |הוא |היא |אנחנו |הם |זה |יש |אין |לא |תן |בוא )/;
// מילה שנייה שהיא פועל בעבר/בינוני עם ש־ (ארנק שנשכח, מילים שנשכחו): כמעט תמיד תיאור מצב
const RELATIVE_CLAUSE = /\sש(נ[\u05d0-\u05ea]{3,}|מת[\u05d0-\u05ea]{2,}|מא[\u05d0-\u05ea]{2,}|הת[\u05d0-\u05ea]{2,})$/;
const RELATIVE_OK = new Set([]); // מושגים מוכרים שנראים כמו תיאור (אם יהיו)
// מושגים מוכרים שהבדיקות האוטומטיות טועות בהם (עם = עם ישראל, על האש = מנגל)
const PHRASE_OK = new Set(['על האש', 'ריקודי עם']);
// זוגות שונים שהנרמול מאחד בטעות (גרש: גיף / ג׳יפ)
const NEAR_OK = new Set(['ג׳יפ/גיף', 'גיף/ג׳יפ', 'פיל/פייל', 'פייל/פיל']);

function normSpaces(w) { return w.replace(/\s+/g, ' ').trim(); }
// נרמול לזיהוי כמעט־כפילויות: גרש (׳ ' ’), אותיות סופיות, וו/יי כפולות, רווחים ומקפים
function norm(w) {
  return normSpaces(bare(w))
    .replace(/[׳'’`"״]/g, '')
    .replace(/[-־]/g, ' ')
    .replace(/ך/g, 'כ').replace(/ם/g, 'מ').replace(/ן/g, 'נ').replace(/ף/g, 'פ').replace(/ץ/g, 'צ')
    .replace(/([וי])\1/g, '$1')
    .replace(/\s/g, '');
}
// כתיב מלא/חסר: אותה מילה בלי ו/י באמצע. זה מזהה גם זוגות אמיתיים (פרה/פירה), לכן רק אזהרה לבדיקה ידנית
function plene(w) { return norm(w).replace(/(?<=.)[וי](?=.)/g, ''); }
const warnings = [];
const pleneSeen = new Map();
const PLENE_OK = new Set(['פרה/פירה', 'טייס/טווס', 'מודיעין/מדען', 'דלת/דיילת', 'חניה/חינה', 'תריס/תירס', 'חול/חייל',
  'של״ח/שליח', 'טיקטוק/טוקטוק', 'גיף/ג׳יפ', 'חנון/חניון', 'לחוץ/לחץ', 'בליין/בלון',
  'פיל/פייל', 'שיט/שוט', 'טנדר/טינדר', 'דימונה/דומינה', 'גן חיות/גניחות', 'ברית/בירית', 'כפית/כפיות', 'פוקימון/פקמן']);
function checkPlene(where, w) {
  const k = plene(w), prev = pleneSeen.get(k);
  if (prev && prev.w !== w && !PLENE_OK.has(prev.w + '/' + w) && !PLENE_OK.has(w + '/' + prev.w)) warnings.push(where + ' · "' + w + '" דומה בכתיב ל-"' + prev.w + '" (' + prev.c + ')');
  if (!prev) pleneSeen.set(k, { w, c: where });
}

function checkText(where, w, maxWords, title) {
  if (w !== w.trim()) fail(where, w, 'רווח בתחילה או בסוף');
  if (/\s{2,}/.test(w)) fail(where, w, 'רווח כפול');
  if (!w.trim()) fail(where, w, 'מילה ריקה');
  if (BAD_CHARS.test(w.replace(/ט״ו|ת״א|תנ״ך|ממ״ד|צה״ל|ש״ג|רמטכ״ל|בי״ס|מד״א|נ״צ/g, ''))) fail(where, w, 'סימן פיסוק/שאלה/קריאה או ספרה');
  if (!HEB_ONLY.test(w)) fail(where, w, 'תווים שאינם עבריים');
  if (maxWords && normSpaces(w).split(' ').length > maxWords) fail(where, w, 'יותר מ-' + maxWords + ' מילים');
  const padded = ' ' + w + ' ';
  // שם רשמי של סרט או סדרה יכול להכיל "של"/"את" (צעצוע של סיפור)
  if (!title && !PHRASE_OK.has(w)) PHRASE_WORDS.forEach(p => { if (padded.indexOf(p) !== -1) fail(where, w, 'נראה כמו צירוף/משפט ("' + p.trim() + '")'); });
}

// ---------- המתחזה ----------
const ids = new Set();
const allWords = new Map(); // מילה -> קטגוריה
const allNorm = new Map();
CATS.forEach(c => {
  const where = 'המתחזה/' + c.id;
  if (!c.id || !c.name || !Array.isArray(c.words)) fail(where, c.id, 'קטגוריה פגומה');
  if (ids.has(c.id)) fail(where, c.id, 'מזהה קטגוריה כפול');
  ids.add(c.id);
  if (c.words.length < MIN_WORDS) fail(where, c.words.length, 'פחות מ-' + MIN_WORDS + ' מילים');
  const inCat = new Set(c.words);
  c.words.forEach(w => {
    checkText(where, w, 2);
    if (SENTENCE_START.test(w)) fail(where, w, 'נפתח כמו משפט או פועל (מצב ולא מושג)');
    if (RELATIVE_CLAUSE.test(w) && !RELATIVE_OK.has(w)) fail(where, w, 'נראה כמו תיאור מצב ("...ש")');
    if (allWords.has(w)) fail(where, w, 'כפילות (גם ב-' + allWords.get(w) + ')');
    allWords.set(w, c.id);
    const n = norm(w);
    if (allNorm.has(n) && allNorm.get(n).w !== w && !NEAR_OK.has(allNorm.get(n).w + '/' + w)) fail(where, w, 'כמעט זהה ל-"' + allNorm.get(n).w + '" (' + allNorm.get(n).c + ')');
    allNorm.set(n, { w, c: c.id });
    checkPlene(where, w);

    const hints = c.hintsAll[w] || [];
    if (new Set(hints).size < MIN_HINTS) fail(where, w, 'פחות מ-' + MIN_HINTS + ' רמזים שונים');
    if (hints.length !== new Set(hints).size) fail(where, w, 'רמז כפול');
    if (c.hints[w] !== hints[0]) fail(where, w, 'הרמז הראשי לא תואם');
    hints.forEach(h => {
      if (h !== h.trim() || /\s{2,}/.test(h)) fail(where, w, 'רווח מיותר ברמז "' + h + '"');
      if (normSpaces(h).split(' ').length > 3) fail(where, w, 'רמז ארוך: "' + h + '"');
      if (/\d/.test(h)) fail(where, w, 'ספרות ברמז "' + h + '"');
      const bw = bare(w), bh = bare(h);
      if (bh === bw || bw.includes(bh) || bh.includes(bw)) fail(where, w, 'הרמז "' + h + '" מסגיר את המילה');
      if (inCat.has(h) || c.words.some(o => bare(o) === bh)) fail(where, w, 'הרמז "' + h + '" הוא מילה אחרת בקטגוריה');
      if (h === c.name) fail(where, w, 'הרמז הוא שם הקטגוריה');
      if (BAD_CHARS.test(h.replace(/ט״ו|ת״א|תנ״ך|צה״ל|ממ״ד|ש״ג|מד״א/g, ''))) fail(where, w, 'פיסוק ברמז "' + h + '"');
    });
  });
});

// 18+: קטגוריה אחת בלבד, מסומנת, וכבויה כברירת מחדל
const adult = CATS.filter(c => c.adult);
if (adult.length !== 1 || adult[0].id !== 'adult') fail('המתחזה', adult.map(c => c.id).join(','), 'צריכה להיות בדיוק קטגוריית מבוגרים אחת (adult)');
const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
if (!/return CATS\.filter\(function \(c\) \{ return !c\.adult; \}\)/.test(appSrc) || !/cats: familyCats\(\)/.test(appSrc)) fail('המתחזה', 'app.js', 'קטגוריית 18+ לא כבויה כברירת מחדל');
const pantoSrc = fs.readFileSync(path.join(ROOT, 'panto.js'), 'utf8');
if (!/function famCats\(\) \{ return PCATS\.filter\(function \(c\) \{ return !c\.adult; \}\)/.test(pantoSrc)) fail('פנטו', 'panto.js', 'קטגוריית 18+ לא כבויה כברירת מחדל');

// ---------- פנטו ----------
const shared = {};
CATS.forEach(c => { shared[c.id] = c.words; });
const pantoSeen = new Map();
PCATS.forEach(c => {
  const where = 'פנטו/' + c.id;
  if (ids.has(c.id)) fail(where, c.id, 'מזהה קטגוריה כפול');
  ids.add(c.id);
  if (c.words.length < 40) fail(where, c.words.length, 'פחות מ-40 מילים');
  c.words.forEach(w => {
    if (w.indexOf('|') !== -1) fail(where, w, 'בפנטו אין רמזים');
    // בסרטים וסדרות מותרים שמות רשמיים ארוכים יותר
    checkText(where, w, c.id === 'shows' ? 4 : 2, c.id === 'shows');
    if (c.id === 'actions' && !/^ל/.test(w)) fail(where, w, 'פעולה צריכה להיות בשם פועל (ל...)');
    if (pantoSeen.has(w)) fail(where, w, 'כפילות (גם ב-' + pantoSeen.get(w) + ')');
    pantoSeen.set(w, c.id);
    if (allWords.has(w)) fail(where, w, 'כפילות עם המתחזה/' + allWords.get(w));
    const n = norm(w);
    if (allNorm.has(n) && allNorm.get(n).w !== w) fail(where, w, 'כמעט זהה ל-"' + allNorm.get(n).w + '"');
    allNorm.set(n, { w, c: c.id });
    checkPlene(where, w);
  });
});

// המסנן של הפנטומימה מפנה רק למילים שקיימות
const src = {};
PCATS.concat(CATS).forEach(c => { src[c.id] = c.words.map(w => String(w).split('|')[0].trim()); });
(FILTER.hide || []).forEach(id => { if (!src[id]) fail('פנטו/מסנן', id, 'קטגוריה מוסתרת שלא קיימת'); });
['only', 'skip'].forEach(kind => Object.keys(FILTER[kind] || {}).forEach(id => {
  const list = FILTER[kind][id];
  if (new Set(list).size !== list.length) fail('פנטו/מסנן', id, 'מילה כפולה ברשימת ' + kind);
  list.forEach(w => { if (!src[id] || src[id].indexOf(w) === -1) fail('פנטו/מסנן/' + kind + '/' + id, w, 'לא קיימת בקטגוריה'); });
}));
Object.keys(FILTER.only || {}).forEach(id => { if (FILTER.skip && FILTER.skip[id]) fail('פנטו/מסנן', id, 'גם only וגם skip'); });

// ---------- סיכום ----------
const total = CATS.reduce((s, c) => s + c.words.length, 0);
const ptotal = PCATS.reduce((s, c) => s + c.words.length, 0);
if (errors.length) {
  console.error('❌ ' + errors.length + ' בעיות במאגרי המילים:');
  errors.forEach(e => console.error('  ' + e));
  process.exit(1);
}
warnings.forEach(w => console.log('⚠️  ' + w));
console.log('✅ מאגרי המילים תקינים: המתחזה ' + total + ' מילים ב-' + CATS.length + ' קטגוריות, פנטו ' + ptotal + ' מילים משלו ב-' + PCATS.length + ' קטגוריות');
CATS.concat(PCATS).forEach(c => console.log('   ' + c.name + ': ' + c.words.length));
