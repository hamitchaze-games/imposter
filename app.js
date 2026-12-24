(function () {
  'use strict';

  var STORE_KEY = 'hamitchaze.v1';
  var MIN_PLAYERS = 3, MAX_PLAYERS = 20;
  var app = document.getElementById('app');
  var modal = document.getElementById('modal');
  var CATS = window.CATEGORIES;

  var KEEP_KEY = 'hamitchaze.keep';
  var IN_ROUND = ['reveal', 'ready', 'discuss', 'result'];

  function familyCats() {
    return CATS.filter(function (c) { return !c.adult; }).map(function (c) { return c.id; });
  }

  var S = {
    screen: 'hub', // בוחרים משחק: המתחזה או פנטומימה
    players: ['', '', '', ''],
    imposters: 1,
    hint: true,
    sound: true,
    timerOn: false, // הגבלת זמן לדיון — כבויה כברירת מחדל
    timerMin: 3,
    cats: familyCats(), // קטגוריית המבוגרים כבויה עד שבוחרים בה
    seenCats: CATS.map(function (c) { return c.id; }),
    used: [],
    round: null,
    resume: null,
    error: ''
  };

  // אחרי עדכון גרסה (שביקשנו בעצמנו) ממשיכים מאותו מקום בלי לשאול
  var KEEP = null; // 'panto' אם העדכון נלחץ בתוך משחק פנטו, '1' מכל מקום אחר
  // הסימון נשמר ב-localStorage: ב-sessionStorage הוא הלך לפעמים לאיבוד בטעינה מחדש. גרסה 1.16 עוד כותבת לשם
  try {
    KEEP = localStorage.getItem(KEEP_KEY) || sessionStorage.getItem(KEEP_KEY);
    localStorage.removeItem(KEEP_KEY); sessionStorage.removeItem(KEEP_KEY);
  } catch (e) {}

  // ---------- ערב חדש ----------
  // אחרי 6 שעות בלי משחק מוותרים על משחקים שלא הסתיימו, ובכניסה לכל משחק שואלים: אותם שחקנים או חדשים?
  // שמות לא נמחקים בלי לשאול. ההגדרות, הקטגוריות והמילים שכבר היו נשארות.
  // בתוך אותו ערב הכול נשמר, כי הטלפון סוגר לפעמים את האפליקציה כשעוברים ממנה לרגע.
  var USED_KEY = 'hamitchaze.last', ASK_KEY = 'hamitchaze.ask', FRESH_AFTER = 6 * 60 * 60 * 1000, stampedAt = 0;
  function isStale() {
    try { var t = +localStorage.getItem(USED_KEY); return t > 0 && Date.now() - t > FRESH_AFTER; } catch (e) { return false; }
  }
  function stamp() {
    if (Math.abs(Date.now() - stampedAt) < 1000) return;
    stampedAt = Date.now();
    try { localStorage.setItem(USED_KEY, String(stampedAt)); } catch (e) {}
  }
  function editSaved(key, change) {
    try {
      var d = JSON.parse(localStorage.getItem(key) || 'null');
      if (d) { change(d); localStorage.setItem(key, JSON.stringify(d)); }
    } catch (e) {}
  }
  function startFresh() {
    KEEP = null;
    editSaved(STORE_KEY, function (d) { d.screen = null; d.round = null; });
    try { localStorage.removeItem('hamitchaze.panto.game'); } catch (e) {}
  }
  // באילו מסכי שחקנים עוד לא ענו על "אותם שחקנים?"
  var ask = [];
  function saveAsk() { try { localStorage.setItem(ASK_KEY, ask.join(',')); } catch (e) {} }
  try {
    ask = (localStorage.getItem(ASK_KEY) || '').split(',').filter(Boolean);
    // בלי סימון זמן (גרסה קודמת) אי אפשר לדעת ממתי השמות: שואלים, אבל לא מוותרים על משחק פתוח
    if (isStale() || !localStorage.getItem(USED_KEY)) { if (isStale()) startFresh(); ask = ['setup', 'p-setup']; saveAsk(); }
  } catch (e) {}
  stamp();
  ['click', 'input'].forEach(function (t) { document.addEventListener(t, stamp, true); });
  // האפליקציה חיכתה ברקע ולא נסגרה: טוענים מחדש, והניקוי קורה בטעינה
  function checkStale() { if (document.visibilityState === 'visible' && isStale()) location.reload(); }
  document.addEventListener('visibilitychange', checkStale);
  window.addEventListener('pageshow', checkStale);

  // ---------- אחסון ----------
  function load() {
    try {
      var d = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
      if (!d) return;
      if (Array.isArray(d.players) && d.players.length >= MIN_PLAYERS) S.players = d.players.slice(0, MAX_PLAYERS).map(String);
      if (typeof d.hint === 'boolean') S.hint = d.hint;
      if (typeof d.sound === 'boolean') S.sound = d.sound;
      if (d.timerMin >= 1 && d.timerMin <= 10) S.timerMin = d.timerMin | 0;
      if (typeof d.timerOn === 'boolean') S.timerOn = d.timerOn;
      if (Array.isArray(d.cats)) {
        var valid = d.cats.filter(function (id) { return CATS.some(function (c) { return c.id === id; }); });
        if (valid.length) S.cats = valid;
        // קטגוריות שנוספו למשחק מאז הביקור האחרון נדלקות לבד (חוץ מקטגוריית המבוגרים)
        var seen = Array.isArray(d.seenCats) ? d.seenCats : ['food', 'animals', 'places', 'jobs', 'objects', 'sports', 'israel', 'holidays', 'home', 'transport', 'nature', 'school', 'feelings', 'tech'];
        CATS.forEach(function (c) { if (!c.adult && seen.indexOf(c.id) === -1 && S.cats.indexOf(c.id) === -1) S.cats.push(c.id); });
      }
      if (Array.isArray(d.used)) S.used = d.used;
      // סיבוב שלא הסתיים: אחרי עדכון גרסה (שביקשנו בעצמנו) ממשיכים אותו ישר,
      // ובחזרה רגילה לאפליקציה שואלים אם להמשיך או להתחיל מחדש. סיבוב שכבר נחשף הסתיים, ולא שואלים עליו
      var keep = KEEP;
      var r = d.round;
      if (r && IN_ROUND.indexOf(d.screen) !== -1 && Array.isArray(r.imps) && r.cat && typeof r.word === 'string' &&
          Array.isArray(d.players) && r.turn < d.players.length && (d.screen !== 'result' || r.revealed)) {
        r.shown = false; r.peek = false; r.paused = true;
        if (keep) { S.round = r; S.screen = d.screen; } else if (d.screen !== 'result') { S.resume = { screen: d.screen, round: r }; }
      }
      S.imposters = clampImposters(d.imposters | 0 || 1);
    } catch (e) { /* נתונים פגומים — מתחילים מחדש */ }
  }
  function save() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        players: S.players, imposters: S.imposters, hint: S.hint, sound: S.sound, timerOn: S.timerOn, timerMin: S.timerMin,
        cats: S.cats, seenCats: S.seenCats, used: S.used,
        screen: S.resume ? S.resume.screen : (IN_ROUND.indexOf(S.screen) !== -1 ? S.screen : null),
        round: S.resume ? S.resume.round : (IN_ROUND.indexOf(S.screen) !== -1 ? S.round : null)
      }));
    } catch (e) { /* אחסון לא זמין */ }
  }

  // ---------- עזר ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rand(n) { return Math.floor(Math.random() * n); }
  function shuffle(a) {
    for (var i = a.length - 1; i > 0; i--) { var j = rand(i + 1); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function maxImposters() { return Math.max(1, Math.floor((S.players.length - 1) / 2)); }
  function clampImposters(n) { return Math.min(Math.max(1, n), maxImposters()); }
  function names() {
    return S.players.map(function (p, i) { return p.trim() || ('שחקן ' + (i + 1)); });
  }
  function fmt(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + (s < 10 ? '0' : '') + s;
  }
  function vibrate(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }

  // ---------- צלילים ----------
  // צלילים קצרים שמסונתזים ב-Web Audio. אם הדפדפן חוסם שמע — המשחק ממשיך בשקט.
  var Snd = (function () {
    var ctx = null;
    function ac() {
      if (!S.sound) return null;
      try {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        ctx = ctx || new AC();
        if (ctx.state === 'suspended') ctx.resume();
        return ctx;
      } catch (e) { return null; }
    }
    function tone(c, f, at, dur, type, vol, f2) {
      var o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at;
      o.type = type || 'sine';
      o.frequency.setValueAtTime(f, t);
      if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol || 0.15, t + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(c.destination);
      o.start(t); o.stop(t + dur + 0.03);
    }
    function hiss(c, at, dur, vol, from, to) {
      var n = Math.floor(c.sampleRate * dur), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
      var src = c.createBufferSource(), flt = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime + at;
      src.buffer = buf; flt.type = 'bandpass'; flt.Q.value = 1.2;
      flt.frequency.setValueAtTime(from, t); flt.frequency.exponentialRampToValueAtTime(to, t + dur);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(flt); flt.connect(g); g.connect(c.destination); src.start(t);
    }
    function play(fn) { var c = ac(); if (!c) return; try { fn(c); } catch (e) {} }
    return {
      tap: function () { play(function (c) { tone(c, 520, 0, 0.05, 'triangle', 0.07, 380); }); },
      flip: function () { play(function (c) { hiss(c, 0, 0.22, 0.22, 500, 4200); tone(c, 300, 0.16, 0.12, 'triangle', 0.1, 620); }); },
      hide: function () { play(function (c) { hiss(c, 0, 0.16, 0.16, 3600, 500); }); },
      tick: function () { play(function (c) { tone(c, 880, 0, 0.035, 'square', 0.05); }); },
      land: function () { play(function (c) { tone(c, 523, 0, 0.14, 'triangle', 0.16); tone(c, 784, 0.1, 0.3, 'triangle', 0.16); }); },
      reveal: function () {
        play(function (c) {
          for (var k = 0; k < 7; k++) tone(c, 150 + k * 14, k * 0.07, 0.07, 'sawtooth', 0.05);
          hiss(c, 0.5, 0.35, 0.2, 6000, 900);
          tone(c, 196, 0.52, 0.7, 'sawtooth', 0.09); tone(c, 294, 0.52, 0.7, 'triangle', 0.12); tone(c, 392, 0.52, 0.8, 'triangle', 0.1);
        });
      },
      low: function () { play(function (c) { tone(c, 660, 0, 0.06, 'sine', 0.08); }); },
      // פנטומימה
      beep: function () { play(function (c) { tone(c, 660, 0, 0.14, 'square', 0.08); }); },
      go: function () { play(function (c) { tone(c, 990, 0, 0.32, 'square', 0.09); tone(c, 1320, 0.04, 0.3, 'triangle', 0.08); }); },
      ding: function () { play(function (c) { tone(c, 880, 0, 0.12, 'triangle', 0.16); tone(c, 1320, 0.08, 0.32, 'triangle', 0.14); }); },
      skip: function () { play(function (c) { hiss(c, 0, 0.14, 0.12, 2400, 600); tone(c, 330, 0, 0.12, 'sine', 0.06, 240); }); },
      buzzer: function () { play(function (c) { tone(c, 150, 0, 0.8, 'sawtooth', 0.12); tone(c, 157, 0, 0.8, 'square', 0.06); }); },
      win: function () { play(function (c) { [523, 659, 784, 1047].forEach(function (f, k) { tone(c, f, k * 0.12, 0.3, 'triangle', 0.13); }); tone(c, 1047, 0.5, 0.7, 'triangle', 0.12); tone(c, 784, 0.5, 0.7, 'sine', 0.1); }); },
      timeup: function () { play(function (c) { [0, 0.22, 0.44].forEach(function (at) { tone(c, 740, at, 0.16, 'square', 0.1); }); tone(c, 370, 0.66, 0.5, 'square', 0.1); }); }
    };
  })();

  // ---------- לוגיקת סיבוב ----------
  function pickWord() {
    var pool = [];
    CATS.forEach(function (c) {
      if (S.cats.indexOf(c.id) === -1) return;
      c.words.forEach(function (w) { pool.push({ cat: c, word: w, key: c.id + ':' + w }); });
    });
    var fresh = pool.filter(function (x) { return S.used.indexOf(x.key) === -1; });
    if (!fresh.length) { // כל המילים שוחקו — מאפסים את ההיסטוריה של הקטגוריות שנבחרו
      S.used = S.used.filter(function (k) { return S.cats.indexOf(k.split(':')[0]) === -1; });
      fresh = pool;
    }
    var pick = fresh[rand(fresh.length)];
    S.used.push(pick.key);
    return pick;
  }

  // לכל מתחזה רמז אחר (מוגרל בכל סיבוב מתוך הרמזים של המילה), כדי שמתחזים לא יזהו זה את זה
  function imposterHints(cat, word, imps) {
    var all = (cat.hintsAll && cat.hintsAll[word]) || [cat.hints[word] || ''];
    var pool = shuffle(all.slice());
    var out = {};
    imps.forEach(function (p, k) { out[p] = pool[k % pool.length] || ''; });
    return out;
  }

  function startRound() {
    var ns = names();
    var lower = ns.map(function (n) { return n.toLowerCase(); });
    var dup = lower.some(function (n, i) { return lower.indexOf(n) !== i; });
    if (dup) { S.error = 'יש שני שחקנים עם אותו שם — שנו אחד מהם'; S.screen = 'setup'; return render(); }
    if (!S.cats.length) { S.error = 'בחרו לפחות קטגוריה אחת'; return render(); }
    S.error = '';
    S.players = ns;
    S.imposters = clampImposters(S.imposters);
    var pick = pickWord();
    var idx = shuffle(ns.map(function (_, i) { return i; }));
    var imps = idx.slice(0, S.imposters);
    S.round = {
      word: pick.word, hint: pick.cat.hints[pick.word] || '', hints: imposterHints(pick.cat, pick.word, imps),
      cat: { id: pick.cat.id, name: pick.cat.name },
      imps: imps,
      turn: 0, shown: false,
      starter: rand(ns.length),
      timed: S.timerOn, left: S.timerOn ? S.timerMin * 60 : 0, paused: false,
      revealed: false
    };
    tapAt = Date.now();
    go('reveal');
  }

  // לחיצה כפולה על אותו מקום במסך לא תחשוף ולא תסתיר כרטיס בטעות
  var tapAt = 0, TAP_GAP = 350;
  function tooSoon() {
    var now = Date.now();
    if (now - tapAt < TAP_GAP) return true;
    tapAt = now; return false;
  }

  function isImp(i) { return S.round.imps.indexOf(i) !== -1; }

  // ---------- טיימר ----------
  var tick = null;
  function stopTimer() { if (tick) { clearInterval(tick); tick = null; } }
  function runTimer() {
    stopTimer();
    if (!S.round || !S.round.timed) return;
    tick = setInterval(function () {
      var r = S.round;
      if (!r || S.screen !== 'discuss') return stopTimer();
      if (r.paused) return;
      r.left = Math.max(0, r.left - 1);
      if (r.left % 5 === 0) save();
      var el = document.getElementById('timer');
      if (el) { el.textContent = fmt(r.left); el.classList.toggle('low', r.left <= 10); }
      if (r.left > 0 && r.left <= 10) Snd.low();
      if (r.left === 0) { stopTimer(); vibrate([200, 100, 200, 100, 400]); Snd.timeup(); render(); }
    }, 1000);
  }

  // ---------- מסכים ----------
  function go(screen) {
    S.screen = screen;
    save();
    if (screen !== 'discuss') stopTimer();
    render();
    if (screen === 'discuss') runTimer();
    window.scrollTo(0, 0);
    askNames();
  }

  // ----- שמות מהפעם הקודמת -----
  function savedNames() {
    return S.screen === 'p-setup' ? Panto.names() : S.players.filter(function (p) { return p.trim(); });
  }
  function doneAsking() { ask = ask.filter(function (x) { return x !== S.screen; }); saveAsk(); }
  function askNames() {
    if (ask.indexOf(S.screen) === -1) return;
    var list = savedNames();
    if (!list.length) return doneAsking();
    modal.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-label="אותם שחקנים?"><h2>לשחק עם אותם שחקנים?</h2>' +
      '<div class="chips names">' + list.map(function (p) { return '<span class="chip">' + esc(p) + '</span>'; }).join('') + '</div>' +
      '<button class="btn" data-a="samenames">אותם שחקנים</button>' +
      '<button class="btn secondary" data-a="newnames">שחקנים חדשים</button></div>';
    modal.hidden = false;
  }
  function clearLink() { return savedNames().length ? '<button class="link clear-names" data-a="askclear">ניקוי כל השמות</button>' : ''; }
  // השמות נמחקים בשני המשחקים יחד
  function clearNames() {
    S.players = ['', '', '', '']; S.imposters = 1; S.error = '';
    if (Panto) Panto.clearNames();
    ask = []; saveAsk(); save(); A.close(); render();
  }

  var V = {};

  // ----- התקנה למסך הבית -----
  var installEvent = null;
  var UA = navigator.userAgent || '';
  var IOS = /iPhone|iPad|iPod/.test(UA) || (/Macintosh/.test(UA) && navigator.maxTouchPoints > 1);
  var IOS_OTHER = IOS && /CriOS|FxiOS|EdgiOS|FBAN|FBAV|Instagram|Line\//.test(UA); // דפדפן שאינו Safari

  function installed() {
    return navigator.standalone === true || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches);
  }
  // הדפדפן זוכר שהמשחק כבר הותקן (או שביקשו לא להציע שוב), כדי שההצעה לא תחזור
  var INSTALL_KEY = 'hamitchaze.installed';
  function installDone() { try { return localStorage.getItem(INSTALL_KEY) === '1'; } catch (e) { return false; } }
  function markInstalled() { try { localStorage.setItem(INSTALL_KEY, '1'); } catch (e) {} }
  function canInstall() { return /^https?:$/.test(location.protocol) && !installed() && !installDone(); }

  function installSheet() {
    var steps;
    if (IOS_OTHER) {
      steps = '<li>באייפון ההתקנה עובדת רק מ־<b>Safari</b>.</li>' +
        '<li>העתיקו את הקישור של הדף הזה.</li>' +
        '<li>פתחו את Safari, הדביקו את הקישור, ולחצו שם שוב על "התקנה למסך הבית".</li>';
    } else if (IOS) {
      steps = '<li>לחצו על כפתור <b>השיתוף</b> ' + SHARE + ' ב־Safari. אם לא רואים אותו, לחצו על <b>שלוש הנקודות ⋯</b> ואז על <b>"שיתוף"</b>.</li>' +
        '<li>גללו למטה ובחרו <b>"הוסף למסך הבית"</b>.</li>' +
        '<li>לחצו <b>"הוסף"</b> למעלה. המשחק יופיע כאייקון במסך הבית.</li>';
    } else {
      steps = '<li>לחצו על <b>שלוש הנקודות ⋮</b> בפינת הדפדפן.</li>' +
        '<li>בחרו <b>"הוסף למסך הבית"</b> או <b>"התקן אפליקציה"</b>.</li>' +
        '<li>אשרו. המשחק יופיע כאייקון במסך הבית.</li>';
    }
    return '<div class="sheet" role="dialog" aria-modal="true" aria-label="התקנה למסך הבית">' +
      '<h2>התקנה למסך הבית</h2>' +
      '<ol>' + steps + '</ol>' +
      '<p class="sub">אחרי ההתקנה המשחק עובד גם בלי אינטרנט ומתעדכן לבד.</p>' +
      '<button class="btn" data-a="close">הבנתי</button>' +
      '<button class="link" data-a="installed">כבר התקנתי, לא להציג שוב</button></div>';
  }
  var SHARE = '<svg class="share-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); installEvent = e;
    if (S.screen === 'hub') render();
  });
  window.addEventListener('appinstalled', function () { installEvent = null; markInstalled(); if (S.screen === 'hub') render(); });

  // ----- שיתוף לחברים -----
  var SHARE_URL = 'https://hamitchaze-games.github.io/imposter/';
  var SHARE_MSG = 'המתחזה - משחק חברה לטלפון אחד 🎭\n' +
    'כולם רואים מילה סודית, חוץ מאחד. צריך לגלות מי המתחזה.\n' +
    'חינם ובלי הרשמה. פותחים את הקישור, ואפשר גם ללחוץ שם על "התקנה למסך הבית" כדי לשמור כאפליקציה:';

  function shareSheet() {
    return '<div class="sheet" role="dialog" aria-modal="true" aria-label="שיתוף לחברים">' +
      '<h2>שיתוף לחברים</h2>' +
      '<p class="sub">שולחים את הקישור, והחברים יכולים לשחק ולהתקין אצלם.</p>' +
      '<a class="btn good" target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(SHARE_MSG + '\n' + SHARE_URL) + '">שליחה בוואטסאפ</a>' +
      '<input class="linkbox" readonly dir="ltr" value="' + SHARE_URL + '" aria-label="הקישור למשחק">' +
      '<button class="btn secondary" data-a="copylink">העתקת הקישור</button>' +
      '<button class="link" data-a="close">סגירה</button></div>';
  }
  function openShare() { modal.innerHTML = shareSheet(); modal.hidden = false; }

  var VERSION = '1.18';
  // מה חדש בגרסה הזאת: מוצג פעם אחת אחרי עדכון. מחליפים את הרשימה בכל גרסה.
  var NEWS = [
    'חוזרים לשחק ביום אחר? המשחק ישאל אם לשחק עם אותם שחקנים או עם שחקנים חדשים.',
    'אפשר גם למחוק את כל השמות בלחיצה אחת, במסך השחקנים.'
  ];
  var VER_KEY = 'hamitchaze.ver';

  function resumeSheet() {
    return '<div class="sheet" role="dialog" aria-modal="true" aria-label="סיבוב שלא הסתיים">' +
      '<h2>יש סיבוב של המתחזה שלא הסתיים</h2><p class="sub">להמשיך מאיפה שעצרתם, או להתחיל משחק חדש?</p>' +
      '<button class="btn" data-a="resume">המשך את הסיבוב</button>' +
      '<button class="btn secondary" data-a="discard">התחלה מחדש</button></div>';
  }
  function askResume() { modal.innerHTML = resumeSheet(); modal.hidden = false; }

  function newsSheet() {
    return '<div class="sheet" role="dialog" aria-modal="true" aria-label="מה חדש">' +
      '<h2>מה חדש?</h2><p class="sub">גרסה ' + VERSION + '</p>' +
      '<ul class="news">' + NEWS.map(function (n) { return '<li>' + esc(n) + '</li>'; }).join('') + '</ul>' +
      '<button class="btn" data-a="close">יאללה, לשחק</button></div>';
  }
  // מציגים רק למי שכבר שיחק בגרסה קודמת, ורק במסך הבית כדי לא להפריע לסיבוב
  function whatsNew(returning) {
    var last = null;
    try { last = localStorage.getItem(VER_KEY); } catch (e) { return; }
    if (last === VERSION) return;
    if (last || returning) {
      if (S.screen !== 'hub' || S.resume) return; // נציג בפעם הבאה שפותחים במסך הבית
      modal.innerHTML = newsSheet(); modal.hidden = false;
    }
    try { localStorage.setItem(VER_KEY, VERSION); } catch (e) {}
  }
 // מוצג במסך הבית. מעלים יחד עם הגרסה ב-sw.js בכל עדכון

  // בחירת משחק
  V.hub = function () {
    return '<section class="screen center hub">' +
      '<div class="hero">' + logoSvg() + '</div>' +
      '<h1>ה<span class="accent">מתחזה</span></h1>' +
      '<p class="sub">משחקי חברה לטלפון אחד</p>' +
      '<div class="grow"></div>' +
      '<h2 class="pick">בחרו משחק</h2>' +
      '<div class="stack">' +
      '<button class="game-card" data-a="go" data-v="setup">' + icon('mask', 'mustard') + '<span><b>המתחזה</b><small>כולם מכירים את המילה הסודית, חוץ מאחד</small></span></button>' +
      '<button class="game-card" data-a="pgame">' + icon('mime', 'teal') + '<span><b>' + window.PANTO_NAME + '</b><small>מציגים בלי מילים, ומנחשים. בקבוצות או כולם נגד כולם</small></span></button>' +
      '<button class="btn secondary" data-a="share">' + icon('share') + 'שיתוף לחברים</button>' +
      '</div><p class="ver">' + (canInstall() ? '<button class="link" data-a="install">התקנה למסך הבית</button> · ' : '') + 'גרסה ' + VERSION + '</p></section>';
  };

  V.setup = function () {
    var n = S.players.length;
    var rows = S.players.map(function (p, i) {
      return '<div class="player-row"><span class="num">' + (i + 1) + '</span>' +
        '<input type="text" maxlength="16" data-i="' + i + '" value="' + esc(p) + '" placeholder="שחקן ' + (i + 1) + '" autocomplete="off" enterkeyhint="next">' +
        '<button class="x-btn" data-a="rm" data-v="' + i + '" aria-label="הסרת שחקן"' + (n <= MIN_PLAYERS ? ' disabled' : '') + '>×</button></div>';
    }).join('');
    return '<section class="screen">' +
      '<div class="topbar"><button class="icon-btn" data-a="go" data-v="hub" aria-label="חזרה">' + icon('back') + '</button><h2>שחקנים <span class="count">' + n + '</span></h2>' +
      '<button class="icon-btn" data-a="rules" aria-label="איך משחקים">?</button></div>' +
      '<div class="panel">' + rows +
      '<button class="btn secondary add-btn" data-a="add"' + (n >= MAX_PLAYERS ? ' disabled' : '') + '>' + icon('plus') + 'הוספת שחקן</button>' + clearLink() + '</div>' +
      '<div class="panel">' +
      setting('mask', 'מתחזים', 'עד ' + maxImposters() + ' לפי מספר השחקנים', stepper('imp', S.imposters, S.imposters <= 1, S.imposters >= maxImposters())) +
      setting('clock', 'הגבלת זמן', 'שעון עצר לדיון — לא חובה', '<button class="switch' + (S.timerOn ? ' on' : '') + '" data-a="timer" role="switch" aria-checked="' + S.timerOn + '" aria-label="הגבלת זמן"></button>') +
      (S.timerOn ? setting('', 'זמן דיון', 'דקות לסיבוב', stepper('time', S.timerMin + ' דק׳', S.timerMin <= 1, S.timerMin >= 10)) : '') +
      setting('bulb', 'רמז למתחזה', 'כל מתחזה מקבל מילה אחת שקשורה למילה הסודית', '<button class="switch' + (S.hint ? ' on' : '') + '" data-a="hint" role="switch" aria-checked="' + S.hint + '" aria-label="רמז למתחזה"></button>') +
      setting('sound', 'צלילים', 'אפקטים קוליים במשחק', '<button class="switch' + (S.sound ? ' on' : '') + '" data-a="sound" role="switch" aria-checked="' + S.sound + '" aria-label="צלילים"></button>') +
      '</div>' +
      '<p class="err">' + esc(S.error) + '</p>' +
      '<div class="grow"></div>' +
      '<button class="btn" data-a="go" data-v="cats">המשך לבחירת קטגוריות</button>' +
      '</section>';
  };
  function setting(ic, label, hint, control) {
    return '<div class="setting">' + (ic ? icon(ic) : '<span class="ic"></span>') + '<div class="grow"><div class="label">' + label + '</div><div class="hint">' + hint + '</div></div>' + control + '</div>';
  }
  function stepper(key, val, minOff, maxOff) {
    return '<div class="stepper"><button data-a="step" data-k="' + key + '" data-v="-1"' + (minOff ? ' disabled' : '') + ' aria-label="פחות">−</button>' +
      '<span id="val-' + key + '">' + val + '</span>' +
      '<button data-a="step" data-k="' + key + '" data-v="1"' + (maxOff ? ' disabled' : '') + ' aria-label="יותר">+</button></div>';
  }

  V.cats = function () {
    var fam = familyCats();
    var all = fam.every(function (id) { return S.cats.indexOf(id) !== -1; });
    var tiles = CATS.map(function (c) {
      var on = S.cats.indexOf(c.id) !== -1;
      return '<button class="cat' + (on ? ' on' : '') + (c.adult ? ' adult' : '') + '" data-a="cat" data-v="' + c.id + '" aria-pressed="' + on + '">' +
        icon(c.id) + (c.adult ? '<i class="plus18">18+</i>' : '') + '<span>' + esc(c.name) + '</span><small>' + c.words.length + ' מילים</small></button>';
    }).join('');
    return '<section class="screen">' +
      '<div class="topbar"><button class="icon-btn" data-a="go" data-v="setup" aria-label="חזרה">' + icon('back') + '</button><h2>קטגוריות</h2>' +
      '<button class="icon-btn" data-a="allcats">' + (all ? 'נקו הכול' : 'בחרו הכול') + '</button></div>' +
      '<div class="cats">' + tiles + '</div>' +
      '<p class="err">' + esc(S.error) + '</p>' +
      '<div class="grow"></div>' +
      '<button class="btn sticky" data-a="start"' + (S.cats.length ? '' : ' disabled') + '>מתחילים!</button>' +
      '</section>';
  };

  V.reveal = function () {
    var r = S.round, ns = S.players, i = r.turn, name = ns[i];
    var head = '<p class="fileno">שחקן ' + (i + 1) + ' מתוך ' + ns.length + '</p>';
    if (!r.shown) {
      return '<section class="screen center">' + head +
        '<p class="sub">העבירו את המכשיר אל</p><div class="pass-name">' + esc(name) + '</div>' +
        '<div class="secret closed" data-tab="חסוי">' + xl('nopeek') + '<p class="sub" style="color:var(--ink)">ודאו שאף אחד אחר לא מציץ</p></div>' +
        '<div class="grow"></div>' +
        '<button class="btn" data-a="show">אני ' + esc(name) + ' — הצג לי</button></section>';
    }
    var last = i === ns.length - 1;
    var card;
    if (isImp(i)) {
      var mates = r.imps.length > 1 ? '<p class="sub">יש עוד ' + (r.imps.length - 1 === 1 ? 'מתחזה אחד' : (r.imps.length - 1) + ' מתחזים') + ' במשחק</p>' : '';
      card = '<div class="secret imp" data-role="imp" data-tab="תיק אישי">' + xl('mask') + '<p class="sub">התפקיד שלך בסיבוב הזה</p><div class="stamp">מתחזה!</div>' +
        (S.hint && (r.hints ? r.hints[i] : r.hint) ? '<div class="hintbox">' + icon('bulb') + '<span>הרמז שלך</span><b id="hint-word">' + esc(r.hints ? r.hints[i] : r.hint) + '</b></div>' : '<p class="sub">אין רמז. הקשיבו טוב לאחרים.</p>') +
        mates + '</div>';
    } else {
      card = '<div class="secret word" data-role="civ" data-tab="תיק אישי"><span class="tag">' + icon(r.cat.id) + esc(r.cat.name) + '</span>' +
        '<p class="sub">המילה הסודית</p><div class="big" id="secret-word">' + esc(r.word) + '</div></div>';
    }
    return '<section class="screen center">' + head + '<div class="pass-name">' + esc(name) + '</div>' + card +
      '<div class="grow"></div>' +
      '<button class="btn secondary" data-a="next">' + (last ? 'הסתר — כולם ראו' : 'הסתר והעבר הלאה') + '</button></section>';
  };

  V.ready = function () {
    return '<section class="screen center">' +
      '<div class="grow"></div>' + xl('mask') +
      '<h2>כולם ראו את הכרטיס</h2>' +
      '<p class="sub">הניחו את המכשיר במרכז.<br>בלחיצה נגריל מי פותח את הסבב.</p>' +
      '<div class="grow"></div>' +
      '<button class="btn" data-a="begin">' + icon('play') + 'התחל משחק</button></section>';
  };

  V.discuss = function () {
    var r = S.round, over = r.timed && r.left === 0, many = r.imps.length > 1;
    var timer = r.timed
      ? '<div class="timer' + (r.left <= 10 ? ' low' : '') + '" id="timer">' + fmt(r.left) + '</div>' +
        (over ? '<p class="err">נגמר הזמן!</p>' : '<button class="btn secondary small" data-a="pause">' + (r.paused ? icon('play') + 'המשך' : icon('pause') + 'השהה') + '</button>')
      : xl('talk');
    return '<section class="screen center">' +
      '<div class="panel opener"><p class="fileno">ראשון בסבב</p>' +
      '<div class="pass-name" id="starter">' + esc(S.players[r.starter]) + '</div></div>' +
      '<p class="sub">כל אחד בתורו אומר מילה אחת שקשורה למילה הסודית.<br>אל תהיו ברורים מדי — ' + (many ? 'המתחזים מקשיבים!' : 'המתחזה מקשיב!') + '</p>' +
      '<div class="grow"></div>' + timer + '<div class="grow"></div>' +
      '<p class="sub">סיימתם לדון והחלטתם במי אתם חושדים?</p>' +
      '<button class="btn danger" data-a="askreveal">' + icon('print') + (many ? 'חשיפת המתחזים' : 'חשיפת המתחזה') + '</button></section>';
  };

  V.result = function () {
    var r = S.round, many = r.imps.length > 1;
    var imps = r.imps.map(function (i) { return esc(S.players[i]); }).join(many && r.imps.length === 2 ? ' ו' : ', ');
    return '<section class="screen">' +
      '<div class="result-banner imp">' + xl('mask') +
      '<p class="sub">' + (many ? 'המתחזים היו' : 'המתחזה היה') + '</p><h2 id="imp-names">' + imps + '</h2></div>' +
      '<div class="panel">' +
      '<div class="kv"><span>המילה הסודית</span><b id="result-word">' + esc(r.word) + '</b></div>' +
      '<div class="kv"><span>קטגוריה</span><b>' + icon(r.cat.id) + esc(r.cat.name) + '</b></div></div>' +
      '<div class="grow"></div>' +
      '<button class="btn" data-a="start">' + icon('again') + 'סיבוב נוסף</button>' +
      '<button class="btn secondary" data-a="go" data-v="setup">שינוי שחקנים והגדרות</button></section>';
  };

  function xl(name) { return icon(name).replace('class="ic ', 'class="ic ic-xl '); }

  function rulesSheet() {
    return '<div class="sheet" role="dialog" aria-modal="true" aria-label="איך משחקים"><h2>איך משחקים?</h2><ol>' +
      '<li>מעבירים את המכשיר בין השחקנים. כל אחד רואה בסתר את <b>המילה הסודית</b> — חוץ מהמתחזה, שרואה רק שהוא המתחזה (ואם בחרתם — גם מילת רמז שקשורה למילה).</li>' +
      '<li>אחרי שהאחרון ראה, לוחצים <b>התחל משחק</b> והמשחק מגריל מי פותח את הסבב.</li>' +
      '<li>כל שחקן בתורו אומר <b>מילה אחת</b> שקשורה למילה הסודית. מספיק ברור כדי להוכיח שאתם יודעים, מספיק עמום כדי שהמתחזה לא יבין.</li>' +
      '<li>המתחזה מנסה להשתלב ולנחש מה המילה.</li>' +
      '<li>מתווכחים, חושדים ומחליטים יחד מי המתחזה — ואז לוחצים על <b>חשיפה</b>.</li>' +
      '</ol>' +
      '<button class="btn" data-a="close">הבנתי</button></div>';
  }

  var calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // הגרלת הפותח: השמות מתחלפים במהירות ונעצרים על מי שהוגרל
  function roulette() {
    var el = document.getElementById('starter'), r = S.round;
    if (!el) return;
    if (calm) { el.dataset.done = '1'; Snd.land(); return; }
    var n = 0, names = S.players;
    el.classList.add('rolling');
    var t = setInterval(function () {
      if (!el.isConnected) return clearInterval(t);
      n++;
      if (n < 16) { el.textContent = names[(r.starter + n) % names.length]; Snd.tick(); return; }
      clearInterval(t);
      el.textContent = names[r.starter];
      Snd.land();
      el.classList.remove('rolling'); el.classList.add('landed');
      el.dataset.done = '1';
      vibrate(60);
    }, 75);
  }

  function confetti() {
    if (calm) return;
    var box = document.createElement('div'), cols = ['#f6b42c', '#fff3d6', '#1b2748', '#57c4ad'], h = '';
    box.className = 'confetti'; box.setAttribute('aria-hidden', 'true');
    for (var k = 0; k < 26; k++) {
      h += '<i style="left:' + rand(100) + '%;background:' + cols[k % 4] + ';animation-delay:' + rand(500) + 'ms;animation-duration:' + (1100 + rand(900)) + 'ms;width:' + (7 + rand(8)) + 'px;height:' + (10 + rand(10)) + 'px;--r:' + (rand(720) - 360) + 'deg"></i>';
    }
    box.innerHTML = h;
    document.body.appendChild(box);
    setTimeout(function () { box.remove(); }, 2700);
  }

  var lastScreen = null;
  function render() {
    app.innerHTML = V[S.screen]();
    document.body.dataset.screen = S.screen; // כל שלב במשחק מקבל צבע רקע משלו
    // אנימציית כניסה רק במעבר בין מסכים, לא בכל לחיצה
    if (S.screen !== lastScreen) app.firstElementChild.classList.add('enter');
    lastScreen = S.screen;
  }

  // ---------- אירועים ----------
  var A = {
    go: function (v) {
      if (v === 'cats' || v === 'setup') S.error = '';
      save(); go(v);
    },
    rules: function () { modal.innerHTML = rulesSheet(); modal.hidden = false; },
    share: function () {
      // בטלפון נפתח חלון השיתוף של המכשיר (וואטסאפ, הודעות וכו'). בלי זה - חלון משלנו.
      if (navigator.share) {
        try {
          navigator.share({ title: 'המתחזה', text: SHARE_MSG + '\n' + SHARE_URL })
            .catch(function (e) { if (!e || e.name !== 'AbortError') openShare(); });
          return;
        } catch (e) {}
      }
      openShare();
    },
    copylink: function (v, el) {
      var done = function () { el.textContent = 'הקישור הועתק'; };
      var manual = function () {
        var box = modal.querySelector('.linkbox');
        if (!box) return;
        box.focus(); box.select();
        try { if (document.execCommand('copy')) return done(); } catch (e) {}
        el.textContent = 'סמנו את הקישור והעתיקו';
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(SHARE_URL).then(done, manual);
      else manual();
    },
    installed: function () { markInstalled(); A.close(); render(); },
    install: function () {
      // באנדרואיד הדפדפן נותן חלון התקנה מוכן. באייפון אין דבר כזה, אז מסבירים בשלבים.
      if (installEvent) {
        var ev = installEvent; installEvent = null;
        ev.prompt();
        if (ev.userChoice) ev.userChoice.then(function (c) { if (c && c.outcome === 'accepted') markInstalled(); render(); }, function () {});
        return;
      }
      modal.innerHTML = installSheet(); modal.hidden = false;
    },
    close: function () { modal.hidden = true; modal.innerHTML = ''; },
    resume: function () {
      var rs = S.resume; S.resume = null;
      modal.hidden = true; modal.innerHTML = '';
      if (!rs) return;
      S.round = rs.round; S.screen = rs.screen;
      render();
      if (S.screen === 'discuss') runTimer();
    },
    discard: function () {
      S.resume = null; A.close();
      go('setup');
    },
    samenames: function () { doneAsking(); A.close(); },
    newnames: clearNames,
    askclear: function () {
      modal.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" aria-label="ניקוי שמות"><h2>למחוק את כל השמות?</h2>' +
        '<p class="sub">השמות יימחקו בשני המשחקים. ההגדרות והקטגוריות נשארות.</p>' +
        '<button class="btn danger" data-a="clearnames">כן, למחוק</button>' +
        '<button class="btn secondary" data-a="close">ביטול</button></div>';
      modal.hidden = false;
    },
    clearnames: clearNames,
    add: function () {
      if (S.players.length < MAX_PLAYERS) S.players.push('');
      render();
      var inputs = app.querySelectorAll('input[type=text]');
      inputs[inputs.length - 1].focus();
    },
    rm: function (v) {
      if (S.players.length > MIN_PLAYERS) S.players.splice(+v, 1);
      S.imposters = clampImposters(S.imposters); save(); render();
    },
    step: function (v, el) {
      if (el.dataset.k === 'imp') S.imposters = clampImposters(S.imposters + +v);
      else S.timerMin = Math.min(10, Math.max(1, S.timerMin + +v));
      save(); render();
    },
    hint: function () { S.hint = !S.hint; save(); render(); },
    sound: function () { S.sound = !S.sound; save(); render(); },
    timer: function () { S.timerOn = !S.timerOn; save(); render(); },
    cat: function (v) {
      var i = S.cats.indexOf(v);
      if (i === -1) S.cats.push(v); else S.cats.splice(i, 1);
      S.error = ''; save(); render();
    },
    allcats: function () {
      var fam = familyCats();
      var all = fam.every(function (id) { return S.cats.indexOf(id) !== -1; });
      var adultOn = S.cats.filter(function (id) { return fam.indexOf(id) === -1; }); // "בחרו הכול" לא נוגע בקטגוריית המבוגרים
      S.cats = all ? adultOn : fam.concat(adultOn);
      save(); render();
    },
    start: startRound,
    show: function () { if (tooSoon()) return; S.round.shown = true; vibrate(30); Snd.flip(); render(); },
    next: function () {
      if (tooSoon()) return;
      Snd.hide();
      var r = S.round;
      r.shown = false;
      if (r.turn < S.players.length - 1) { r.turn++; save(); render(); } else go('ready');
    },
    pause: function () { S.round.paused = !S.round.paused; save(); render(); },
    begin: function () {
      var r = S.round;
      r.starter = rand(S.players.length); // מוגרל ברגע הלחיצה, סיכוי שווה לכל שחקן
      r.paused = false;
      vibrate(40);
      go('discuss');
      roulette();
    },
    askreveal: function () {
      var many = S.round.imps.length > 1;
      modal.innerHTML = '<div class="sheet" role="dialog" aria-modal="true"><h2>' + (many ? 'לחשוף את המתחזים?' : 'לחשוף את המתחזה?') + '</h2>' +
        '<p class="sub">אחרי החשיפה הסיבוב נגמר.</p>' +
        '<button class="btn danger" data-a="revealyes">כן, לחשוף</button>' +
        '<button class="btn secondary" data-a="close">עוד לא</button></div>';
      modal.hidden = false;
    },
    revealyes: function () {
      A.close();
      S.round.revealed = true;
      vibrate([80, 60, 80]);
      go('result');
      Snd.reveal();
      confetti();
    },
  };

  var QUIET = ['show', 'next', 'begin', 'revealyes']; // לפעולות האלה יש צליל משלהן
  function mustAnswer() { return !!S.resume || !!modal.querySelector('[data-a="samenames"]'); }
  // לחיצה כפולה על כרטיס משחק או על "להמשיך / להתחיל מחדש" לא תלחץ גם על מה שהופיע מתחת לאצבע
  var OPENERS = ['resume', 'discard', 'presume', 'pdiscard', 'samenames', 'newnames', 'askclear', 'clearnames'], openedAt = 0;
  document.addEventListener('click', function (e) {
    if (Math.abs(Date.now() - openedAt) < TAP_GAP) return;
    if (e.target === modal) return mustAnswer() ? null : A.close();
    var el = e.target.closest('[data-a]');
    if (!el || el.disabled) return;
    if (el.classList.contains('game-card') || OPENERS.indexOf(el.dataset.a) !== -1) openedAt = Date.now();
    var fn = A[el.dataset.a];
    if (QUIET.indexOf(el.dataset.a) === -1) Snd.tap();
    if (fn) fn(el.dataset.v, el);
  });
  app.addEventListener('input', function (e) {
    var i = e.target.dataset.i;
    if (i !== undefined) { S.players[+i] = e.target.value; S.error = ''; save(); }
  });
  app.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' || e.target.dataset.i === undefined) return;
    var inputs = app.querySelectorAll('input[type=text]');
    var nxt = inputs[+e.target.dataset.i + 1];
    if (nxt) nxt.focus(); else e.target.blur();
  });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !modal.hidden && !mustAnswer()) A.close(); });

  if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
    try {
      var sw = navigator.serviceWorker;
      var hadVersion = !!sw.controller; // בהתקנה ראשונה אין מה לעדכן
      sw.register('sw.js').then(function (reg) {
        // אפליקציה שנשארת פתוחה ברקע בודקת אם יש גרסה חדשה בכל חזרה אליה
        document.addEventListener('visibilitychange', function () {
          if (document.visibilityState === 'visible') reg.update().catch(function () {});
        });
      }).catch(function () {});
      sw.addEventListener('controllerchange', function () { if (hadVersion) showUpdate(); });
    } catch (e) {}
  }

  // גרסה חדשה ירדה למכשיר: מציעים לטעון אותה. המשחק נשמר, כך שגם באמצע סיבוב לא הולך כלום לאיבוד.
  function showUpdate() {
    if (document.getElementById('update')) return;
    var bar = document.createElement('div');
    bar.id = 'update';
    bar.setAttribute('role', 'status');
    bar.innerHTML = '<span>יש גרסה חדשה של המשחק</span><button type="button">עדכון</button>';
    bar.querySelector('button').addEventListener('click', function () { save(); try { localStorage.setItem(KEEP_KEY, Panto && Panto.playing() ? 'panto' : '1'); } catch (e) {} location.reload(); });
    document.body.appendChild(bar);
  }

  load();
  // המשחק השני (פנטומימה) מתחבר למסכים ולפעולות של האפליקציה
  var Panto = window.PantoSetup ? window.PantoSetup({
    S: S, V: V, A: A, Snd: Snd, app: app, modal: modal, go: go, render: render, esc: esc,
    vibrate: vibrate, xl: xl, setting: setting, confetti: confetti, clearLink: clearLink
  }) : null;
  if (Panto) QUIET = QUIET.concat(Panto.quiet);
  // שואלים רק על שמות שכבר היו שמורים כשהאפליקציה נפתחה, לא על מה שיקלידו עכשיו
  if (ask.length) {
    ask = ask.filter(function (x) { return x === 'p-setup' ? Panto && Panto.names().length : S.players.some(function (p) { return p.trim(); }); });
    saveAsk();
  }

  var returning = false;
  try { returning = !!localStorage.getItem('hamitchaze.v1') || !!localStorage.getItem('hamitchaze.panto'); } catch (e) {}
  if (Panto) Panto.load(KEEP === 'panto' && !S.round);
  render();
  if (S.resume) askResume(); else whatsNew(returning);
  if (S.screen === 'discuss') runTimer();
  if (Panto) Panto.onShow();
  window.__game = S; // לבדיקות
  window.__showUpdate = showUpdate;
  window.__panto = Panto ? Panto.state : function () { return {}; };
})();
