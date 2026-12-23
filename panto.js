// פנטומימה: המשחק השני באפליקציה. מציגים מילה בלי לדבר, והקבוצה (או כולם) מנחשים.
// הקובץ נטען לפני app.js. החלק הראשון הוא לוגיקה טהורה (window.PantoLogic, גם לבדיקות),
// והחלק השני מחובר למסכים של app.js דרך window.PantoSetup.
(function () {
  'use strict';

  // שם המשחק כפי שהוא מופיע במסכים
  var NAME = window.PANTO_NAME = 'פנטו';

  // ================= לוגיקה טהורה =================
  function rnd(rng, n) { return Math.floor((rng || Math.random)() * n); }
  function shuffled(a, rng) {
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = rnd(rng, i + 1); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }

  var L = {
    shuffle: shuffled,
    // סדר התורות בסבב: כל משתתף פעם אחת, בסדר חדש בכל סבב,
    // אבל הסבב לא נפתח במי ששיחק אחרון (כדי שאף אחד לא ישחק פעמיים ברצף)
    roundOrder: function (ids, last, rng) {
      var o = shuffled(ids, rng);
      if (o.length > 1 && o[0] === last) {
        var j = 1 + rnd(rng, o.length - 1);
        var t = o[0]; o[0] = o[j]; o[j] = t;
      }
      return o;
    },
    // בתוך קבוצה מציג מי שהציג הכי מעט עד עכשיו (הגרלה בין השווים)
    pickPerformer: function (members, counts, rng) {
      var min = Infinity;
      members.forEach(function (m) { min = Math.min(min, counts[m] || 0); });
      var c = members.filter(function (m) { return (counts[m] || 0) === min; });
      return c[rnd(rng, c.length)];
    },
    // חלוקה אקראית לקבוצות מאוזנות (הפרש של שחקן אחד לכל היותר)
    splitTeams: function (players, n, rng) {
      var t = [];
      for (var k = 0; k < n; k++) t.push([]);
      var off = rnd(rng, n);
      shuffled(players, rng).forEach(function (p, i) { t[(i + off) % n].push(p); });
      return t;
    },
    // הקטגוריות של הפנטומימה: רק מילים שאפשר להציג בלי לדבר (window.PANTO_FILTER)
    gameCats: function (pantoCats, cats, filter) {
      filter = filter || {};
      var hide = filter.hide || [], only = filter.only || {}, skip = filter.skip || {};
      return (pantoCats || []).concat((cats || []).filter(function (c) { return hide.indexOf(c.id) === -1; })).map(function (c) {
        var words = c.words.map(function (w) { return String(w).split('|')[0].trim(); }).filter(function (w) {
          if (only[c.id]) return only[c.id].indexOf(w) !== -1;
          return !skip[c.id] || skip[c.id].indexOf(w) === -1;
        });
        return { id: c.id, name: c.name, adult: c.adult, words: words };
      }).filter(function (c) { return c.words.length; });
    },
    // מאגר המילים: מהקטגוריות שנבחרו, בלי הרמזים, בלי כפילויות
    buildPool: function (catIds, cats, pantoCats) {
      var seen = {}, out = [];
      (pantoCats || []).concat(cats || []).forEach(function (c) {
        if (catIds.indexOf(c.id) === -1) return;
        c.words.forEach(function (w) {
          w = String(w).split('|')[0].trim();
          if (!w || seen[w]) return;
          seen[w] = 1;
          out.push({ w: w, c: c.name, id: c.id });
        });
      });
      return out;
    },
    // מילה חדשה שלא הוצגה במשחק. כשהמאגר נגמר מערבבים מחדש, בלי 20 המילים האחרונות
    draw: function (pool, used, rng) {
      used = (used || []).slice();
      var map = {};
      used.forEach(function (w) { map[w] = 1; });
      var cand = pool.filter(function (x) { return !map[x.w]; });
      if (!cand.length) {
        used = used.slice(-20);
        map = {};
        used.forEach(function (w) { map[w] = 1; });
        cand = pool.filter(function (x) { return !map[x.w]; });
        if (!cand.length) cand = pool;
      }
      var item = cand[rnd(rng, cand.length)];
      used.push(item.w);
      return { item: item, used: used };
    },
    // טבלה ממוינת לפי נקודות; שווים חולקים מקום
    ranking: function (scores, ids) {
      ids = ids || scores.map(function (_, i) { return i; });
      var rows = ids.map(function (i) { return { i: i, s: scores[i] }; });
      rows.sort(function (a, b) { return b.s - a.s || a.i - b.i; });
      rows.forEach(function (r, k) { r.place = k && rows[k - 1].s === r.s ? rows[k - 1].place : k + 1; });
      return rows;
    },
    leaders: function (scores, ids) {
      ids = ids || scores.map(function (_, i) { return i; });
      var max = -Infinity;
      ids.forEach(function (i) { max = Math.max(max, scores[i]); });
      return ids.filter(function (i) { return scores[i] === max; });
    },
    pts: function (n) { return n === 1 ? 'נקודה אחת' : n + ' נקודות'; }
  };
  window.PantoLogic = L;

  // ================= המשחק =================
  window.PantoSetup = function (api) {
    var S = api.S, V = api.V, A = api.A, Snd = api.Snd, esc = api.esc, modal = api.modal, app = api.app;
    var SET_KEY = 'hamitchaze.panto';
    var GAME_KEY = 'hamitchaze.panto.game';
    var PCATS = L.gameCats(window.PANTO_CATEGORIES, window.CATEGORIES, window.PANTO_FILTER);
    var COLORS = ['#e2664f', '#6fb3a8', '#9db7e8', '#e3a92b', '#b99ad8', '#9cc97a'];
    // שמות קלילים לקבוצות: מוגרלים לבד, אפשר להגריל אחר בלחיצה על הקובייה או לכתוב שם משלכם
    var TEAM_NAMES = [
      'הפלאפלים', 'הקרמבואים', 'החומוסים', 'הבמבות', 'הג׳חנונים', 'השניצלים', 'הסופגניות', 'האבטיחים',
      'הבורקסים', 'הפופקורנים', 'המלפפונים', 'הפיתות', 'הטוסטים', 'הקרטיבים', 'השוקו בשקית', 'הרוטב החריף',
      'הפינגווינים', 'הקיפודים', 'העצלנים', 'החתולים העייפים', 'הצבים המהירים', 'הגמלים', 'הלמות', 'התרנגולות',
      'הצפרדעים', 'הקופים', 'הברווזים', 'הדינוזאורים', 'הג׳ירפות', 'הנמלים', 'הדובונים', 'הקקטוסים',
      'הנינג׳ות', 'הכפכפים', 'הכריות', 'הגרביים', 'הפיג׳מות', 'הבלונים', 'המטאטאים', 'הסנדלים'
    ];
    function randomTeamName() {
      var free = TEAM_NAMES.filter(function (n) { return P.teamNames.indexOf(n) === -1; });
      return free[Math.floor(Math.random() * free.length)] || TEAM_NAMES[0];
    }
    var MAX_PLAYERS = 20, NAME_MAX = 14;
    var TURN_TIMES = [30, 45, 60, 90, 120], WORD_TIMES = [0, 30, 60, 90];
    var TURN_SCREENS = ['p-next', 'p-count', 'p-play', 'p-review', 'p-word', 'p-result'];

    function famCats() { return PCATS.filter(function (c) { return !c.adult; }).map(function (c) { return c.id; }); }

    // ---------- הגדרות (נשמרות בנפרד מהמתחזה) ----------
    var P = {
      mode: 'teams', players: [], teamCount: 2, teams: null, teamNames: [],
      turnSec: 60, wordSec: 0, len: 'rounds', rounds: 3, targetT: 20, targetA: 10, perfPoint: true,
      cats: famCats(), seenCats: PCATS.map(function (c) { return c.id; }), used: [], error: ''
    };
    var G = null; // המשחק עצמו
    var pending = null; // משחק שלא הסתיים ומחכה לתשובה "להמשיך?"

    function loadSetup() {
      var d = null;
      try { d = JSON.parse(localStorage.getItem(SET_KEY) || 'null'); } catch (e) {}
      if (!d) {
        // בפעם הראשונה לוקחים את השמות מהמתחזה
        var seen = {};
        P.players = (S.players || []).map(function (p) { return String(p).trim().slice(0, NAME_MAX); })
          .filter(function (p) { var k = p.toLowerCase(); if (!p || seen[k]) return false; seen[k] = 1; return true; })
          .slice(0, MAX_PLAYERS);
        return;
      }
      if (d.mode === 'teams' || d.mode === 'all') P.mode = d.mode;
      if (Array.isArray(d.players)) P.players = d.players.map(String).slice(0, MAX_PLAYERS);
      if (d.teamCount >= 2 && d.teamCount <= 6) P.teamCount = d.teamCount | 0;
      if (Array.isArray(d.teams)) P.teams = d.teams;
      if (Array.isArray(d.teamNames)) P.teamNames = d.teamNames.map(String);
      if (TURN_TIMES.indexOf(d.turnSec) !== -1) P.turnSec = d.turnSec;
      if (WORD_TIMES.indexOf(d.wordSec) !== -1) P.wordSec = d.wordSec;
      if (d.len === 'rounds' || d.len === 'points') P.len = d.len;
      if (d.rounds >= 1 && d.rounds <= 10) P.rounds = d.rounds | 0;
      if (d.targetT >= 5 && d.targetT <= 60) P.targetT = d.targetT | 0;
      if (d.targetA >= 5 && d.targetA <= 60) P.targetA = d.targetA | 0;
      if (typeof d.perfPoint === 'boolean') P.perfPoint = d.perfPoint;
      if (Array.isArray(d.used)) P.used = d.used.filter(function (w) { return typeof w === 'string'; });
      if (Array.isArray(d.cats)) {
        P.cats = d.cats.filter(function (id) { return PCATS.some(function (c) { return c.id === id; }); });
        var seenC = Array.isArray(d.seenCats) ? d.seenCats : [];
        PCATS.forEach(function (c) { if (!c.adult && seenC.indexOf(c.id) === -1 && P.cats.indexOf(c.id) === -1) P.cats.push(c.id); });
      }
    }
    function saveSetup() {
      try {
        localStorage.setItem(SET_KEY, JSON.stringify({
          mode: P.mode, players: P.players, teamCount: P.teamCount, teams: P.teams, teamNames: P.teamNames,
          turnSec: P.turnSec, wordSec: P.wordSec, len: P.len, rounds: P.rounds, targetT: P.targetT, targetA: P.targetA,
          perfPoint: P.perfPoint, cats: P.cats, seenCats: P.seenCats, used: P.used
        }));
      } catch (e) {}
    }
    function saveGame() {
      try {
        if (G) localStorage.setItem(GAME_KEY, JSON.stringify(G)); else localStorage.removeItem(GAME_KEY);
      } catch (e) {}
    }
    // שמירה פגומה (או מגרסה אחרת) לא מפילה את האפליקציה: פשוט מוותרים עליה
    function validGame(g) {
      try {
        var n = g && Array.isArray(g.units) ? g.units.length : 0, t = g && g.turn;
        var unitOk = function (i) { return i === (i | 0) && i >= 0 && i < n; };
        return !!(n && !g.over && g.cfg && typeof g.cfg === 'object' && Array.isArray(g.cfg.cats) && g.cfg.cats.length &&
          TURN_TIMES.indexOf(g.cfg.turnSec) !== -1 && WORD_TIMES.indexOf(g.cfg.wordSec) !== -1 &&
          Array.isArray(g.scores) && g.scores.length === n && Array.isArray(g.turns) && g.turns.length === n &&
          Array.isArray(g.order) && g.order.length && g.order.every(unitOk) && Array.isArray(g.used) && Array.isArray(g.log) &&
          g.units.every(function (u) { return u && typeof u.name === 'string' && (g.mode !== 'teams' || Array.isArray(u.members)); }) &&
          g.mt && typeof g.mt === 'object' && (!g.tb || (Array.isArray(g.tb) && g.tb.every(unitOk))) &&
          t && typeof t === 'object' && unitOk(t.unit) && typeof t.perf === 'string' && Array.isArray(t.words) && typeof t.left === 'number' &&
          TURN_SCREENS.indexOf(g.screen) !== -1 &&
          (g.screen === 'p-next' || g.screen === 'p-count' || g.screen === 'p-review' || (t.cur && typeof t.cur.w === 'string')) &&
          (g.screen !== 'p-result' || (t.res && typeof t.res === 'object')));
      } catch (e) { return false; }
    }
    function loadGame(keep) {
      var g = null;
      try { g = JSON.parse(localStorage.getItem(GAME_KEY) || 'null'); } catch (e) {}
      if (!validGame(g)) {
        try { localStorage.removeItem(GAME_KEY); } catch (e) {}
        return;
      }
      if (g.screen === 'p-count') { g.screen = 'p-next'; g.turn.cur = null; }
      if (g.screen === 'p-play' || (g.screen === 'p-word' && g.cfg.wordSec)) g.turn.paused = true;
      G = g;
      if (keep) { S.screen = g.screen; } else { pending = true; }
    }

    // ---------- קבוצות ----------
    function maxTeams() { return Math.max(2, Math.min(6, Math.floor(P.players.length / 2))); }
    function syncTeams(reshuffle) {
      P.teamCount = Math.min(Math.max(2, P.teamCount), maxTeams());
      var t = P.teams;
      if (reshuffle || !Array.isArray(t) || t.length !== P.teamCount) {
        P.teams = L.splitTeams(P.players, P.teamCount);
      } else {
        var placed = {};
        t = t.map(function (team) {
          return (Array.isArray(team) ? team : []).filter(function (n) {
            if (P.players.indexOf(n) === -1 || placed[n]) return false;
            placed[n] = 1; return true;
          });
        });
        P.players.forEach(function (n) {
          if (placed[n]) return;
          var min = Math.min.apply(null, t.map(function (x) { return x.length; }));
          var small = t.filter(function (x) { return x.length === min; });
          small[Math.floor(Math.random() * small.length)].push(n);
        });
        P.teams = t;
      }
      for (var k = 0; k < P.teamCount; k++) if (!P.teamNames[k] || !String(P.teamNames[k]).trim()) P.teamNames[k] = randomTeamName();
      P.teamNames = P.teamNames.slice(0, 6);
    }
    function setupProblem() {
      if (P.mode === 'all') return P.players.length < 3 ? 'צריך לפחות 3 שחקנים' : '';
      if (P.players.length < 4) return 'צריך לפחות 4 שחקנים: 2 בכל קבוצה';
      if (P.teams.some(function (t) { return t.length < 2; })) return 'בכל קבוצה צריכים להיות לפחות 2 שחקנים';
      return '';
    }

    // ---------- עזר ----------
    var poolCache = { key: '', pool: [] };
    function pool() {
      var key = G.cfg.cats.join(',');
      if (poolCache.key !== key) {
        var pl = L.buildPool(G.cfg.cats, PCATS);
        if (!pl.length) pl = L.buildPool(famCats(), PCATS); // משחק שמור עם קטגוריה שכבר לא בפנטומימה
        poolCache = { key: key, pool: pl };
      }
      return poolCache.pool;
    }
    function drawWord() {
      var r = L.draw(pool(), G.used);
      G.used = r.used;
      P.used = r.used; saveSetup(); // זוכרים גם למשחק הבא, כדי שמילים לא יחזרו
      return { w: r.item.w, c: r.item.c };
    }
    function allIds() { return G.units.map(function (_, i) { return i; }); }
    function unitName(i) { return G.units[i].name; }
    function teamTag(i) {
      var u = G.units[i];
      return u.color ? '<span class="team-tag" style="--team:' + u.color + '">' + esc(u.name) + '</span>' : '';
    }
    function dot(i) { var u = G.units[i]; return u.color ? '<i class="tdot" style="--team:' + u.color + '"></i>' : ''; }
    var tapAt = 0;
    function tooSoon() { var n = Date.now(); if (n - tapAt < 300) return true; tapAt = n; return false; }

    // ---------- מהלך המשחק ----------
    function newGame(cfg, units, used) {
      G = {
        mode: cfg.mode, cfg: cfg, units: units,
        scores: units.map(function () { return 0; }), turns: units.map(function () { return 0; }), mt: {},
        round: 1, order: [], pos: 0, last: null, tb: null, tieOk: false, over: false,
        used: used || [], log: [], turn: null, screen: 'p-next'
      };
      G.order = L.roundOrder(allIds(), null);
      prepTurn();
    }
    function prepTurn() {
      var u = G.order[G.pos], unit = G.units[u];
      var perf = G.mode === 'teams' ? L.pickPerformer(unit.members, G.mt) : unit.name;
      G.turn = { unit: u, perf: perf, words: [], cur: null, left: 0, paused: false, res: null };
    }
    function finishedRound() {
      if (G.tb) return true;
      if (G.cfg.len === 'rounds') return G.round >= G.cfg.rounds;
      return Math.max.apply(null, G.scores) >= G.cfg.target;
    }
    function advance() {
      G.last = G.turn.unit;
      G.pos++;
      G.turn = null;
      if (G.pos >= G.order.length) {
        if (finishedRound()) { G.over = true; G.screen = 'p-end'; saveGame(); pgo('p-end'); celebrate(); return; }
        G.round++;
        G.order = L.roundOrder(G.tb || allIds(), G.last);
        G.pos = 0;
      }
      prepTurn();
      pgo('p-next');
    }
    function endTurn(pts) {
      var t = G.turn;
      G.turns[t.unit]++;
      G.mt[t.perf] = (G.mt[t.perf] || 0) + 1;
      return pts;
    }

    // ---------- טיימר, נעילת מסך ----------
    var clk = null, lastT = 0, lastSec = null, cd = null, lock = null;
    function stopClock() { if (clk) { clearInterval(clk); clk = null; } }
    function startClock() {
      stopClock();
      lastT = Date.now(); lastSec = null;
      clk = setInterval(tickClock, 100);
    }
    function timed() { return G && G.turn && (S.screen === 'p-play' || (S.screen === 'p-word' && G.cfg.wordSec)); }
    function tickClock() {
      var t = G && G.turn;
      if (!timed()) return stopClock();
      var now = Date.now(), dt = Math.max(0, now - lastT);
      lastT = now;
      if (t.paused) return;
      if (S.screen === 'p-word' && !modal.hidden) return; // חלון "מי ניחש?" פתוח: הזמן עוצר עד שבוחרים או מבטלים
      t.left = Math.max(0, t.left - dt);
      var sec = Math.ceil(t.left / 1000);
      if (sec !== lastSec) {
        lastSec = sec; saveGame();
        if (sec > 0 && sec <= 5) Snd.tick();
      }
      drawClock();
      if (t.left <= 0) { stopClock(); timeUp(); }
    }
    function total() { return (S.screen === 'p-word' ? G.cfg.wordSec : G.cfg.turnSec) * 1000; }
    function drawClock() {
      var t = G.turn, el = document.getElementById('ptime'), bar = document.getElementById('pbar');
      var sec = Math.ceil(t.left / 1000);
      if (el) { el.textContent = sec; el.classList.toggle('low', sec <= 5); }
      if (bar) { bar.style.width = (100 * t.left / total()).toFixed(1) + '%'; bar.classList.toggle('low', sec <= 5); }
    }
    function wake(on) {
      try {
        if (on && !lock && navigator.wakeLock && navigator.wakeLock.request) {
          lock = 'pending';
          navigator.wakeLock.request('screen').then(function (l) {
            if (lock !== 'pending') { l.release().catch(function () {}); return; }
            lock = l;
            l.addEventListener('release', function () { if (lock === l) lock = null; });
          }, function () { lock = null; });
        } else if (!on && lock) {
          if (lock !== 'pending') lock.release().catch(function () {});
          lock = null;
        }
      } catch (e) { lock = null; }
    }
    function pgo(screen) {
      if (cd && screen !== 'p-count') { clearInterval(cd); cd = null; }
      if (G) { G.screen = screen; saveGame(); }
      if (screen === 'p-next') tapAt = Date.now(); // לחיצה כפולה על "המשך" לא תתחיל מיד את התור הבא
      api.go(screen);
      var live = screen === 'p-count' || screen === 'p-play' || screen === 'p-word';
      wake(live);
      if (!timed()) stopClock();
    }

    function countdown() {
      var n = 3;
      G.turn.cur = null;
      pgo('p-count');
      Snd.beep();
      cd = setInterval(function () {
        if (S.screen !== 'p-count') { clearInterval(cd); cd = null; return; }
        n--;
        var el = document.getElementById('pcount');
        if (n > 0) { if (el) el.textContent = n; Snd.beep(); return; }
        clearInterval(cd); cd = null;
        Snd.go();
        var t = G.turn;
        t.cur = drawWord(); t.left = G.cfg.turnSec * 1000; t.paused = false;
        tapAt = Date.now();
        pgo('p-play');
        startClock();
      }, 1000);
    }
    function timeUp() {
      var t = G.turn;
      api.vibrate([300, 120, 300]);
      Snd.buzzer();
      if (S.screen === 'p-play') {
        if (t.cur) t.words.push({ w: t.cur.w, c: t.cur.c, r: 'time' });
        t.cur = null;
        pgo('p-review');
      } else {
        t.res = { g: null, r: 'time' };
        pgo('p-result');
      }
    }
    function answer(r) {
      var t = G.turn;
      if (!t || !t.cur || t.paused || tooSoon()) return;
      t.words.push({ w: t.cur.w, c: t.cur.c, r: r });
      if (r === 'ok') { Snd.ding(); api.vibrate(40); } else Snd.skip();
      t.cur = drawWord();
      saveGame();
      api.render();
      drawClock();
    }
    function celebrate() { Snd.win(); api.confetti(); api.vibrate([80, 60, 80, 60, 200]); }

    window.addEventListener('pagehide', function () { if (G && !G.over) saveGame(); });
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden' && G && G.turn && S.screen === 'p-count') {
        G.turn.cur = null; pgo('p-next'); return; // יצאו באמצע הספירה לאחור: התור יתחיל כשיחזרו
      }
      if (document.visibilityState !== 'hidden' || !timed() || G.turn.paused) return;
      G.turn.paused = true; saveGame(); api.render(); // יצאו מהאפליקציה באמצע תור: עוצרים את השעון
    });

    // ---------- מסכים ----------
    function topbar(back, title, extra) {
      return '<div class="topbar"><button class="icon-btn" data-a="' + back + '" aria-label="חזרה">' + icon('back') + '</button><h2>' + title + '</h2>' + (extra || '') + '</div>';
    }
    function seg(key, opts, cur) {
      return '<div class="seg" role="group">' + opts.map(function (o) {
        var on = String(o[0]) === String(cur);
        return '<button data-a="pset" data-k="' + key + '" data-v="' + o[0] + '" aria-pressed="' + on + '"' + (on ? ' class="on"' : '') + '>' + o[1] + '</button>';
      }).join('') + '</div>';
    }
    function pstep(key, val, minOff, maxOff) {
      return '<div class="stepper"><button data-a="pstep" data-k="' + key + '" data-v="-1"' + (minOff ? ' disabled' : '') + ' aria-label="פחות">−</button>' +
        '<span id="pval-' + key + '">' + val + '</span>' +
        '<button data-a="pstep" data-k="' + key + '" data-v="1"' + (maxOff ? ' disabled' : '') + ' aria-label="יותר">+</button></div>';
    }
    function sw(a, on, label) { return '<button class="switch' + (on ? ' on' : '') + '" data-a="' + a + '" role="switch" aria-checked="' + on + '" aria-label="' + label + '"></button>'; }
    function roundsLabel(n) { return n === 1 ? 'סבב אחד' : n + ' סבבים'; }
    function target() { return P.mode === 'teams' ? P.targetT : P.targetA; }

    V['p-setup'] = function () {
      if (P.mode === 'teams') syncTeams();
      var n = P.players.length, prob = setupProblem();
      var chips = P.players.map(function (p, i) {
        return '<span class="chip">' + esc(p) + '<button data-a="pdel" data-v="' + i + '" aria-label="הסרת ' + esc(p) + '">×</button></span>';
      }).join('');
      var teams = '';
      if (P.mode === 'teams') {
        teams = '<div class="panel">' +
          api.setting('people', 'מספר קבוצות', 'עד ' + maxTeams() + ' לפי מספר השחקנים', pstep('teams', P.teamCount, P.teamCount <= 2, P.teamCount >= maxTeams())) +
          '<div class="teams-head"><p class="hint">לחצו על שחקן כדי להעביר אותו לקבוצה הבאה. את השם אפשר לכתוב לבד, או ללחוץ על הקובייה לשם אחר.</p><button class="btn secondary small" data-a="pshuffle">ערבבו</button></div>' +
          '<div class="teams">' + P.teams.map(function (t, k) {
            return '<div class="team" style="--team:' + COLORS[k] + '"><div class="thead"><input type="text" class="tname" data-tn="' + k + '" maxlength="16" value="' + esc(P.teamNames[k]) + '" aria-label="שם הקבוצה" autocomplete="off">' +
              '<button class="tdice" data-a="prename" data-v="' + k + '" aria-label="שם אקראי">' + icon('dice') + '</button></div>' +
              '<div class="members">' + (t.length ? t.map(function (m) { return '<button class="member" data-a="pmove" data-v="' + esc(m) + '">' + esc(m) + '</button>'; }).join('') : '<span class="hint">אין שחקנים</span>') + '</div></div>';
          }).join('') + '</div></div>';
      }
      var timeRow = P.mode === 'teams'
        ? '<div class="field"><div class="label">זמן לכל תור</div>' + seg('turnSec', TURN_TIMES.map(function (s) { return [s, s]; }), P.turnSec) + '<div class="hint">בשניות</div></div>'
        : '<div class="field"><div class="label">זמן לכל מילה</div>' + seg('wordSec', WORD_TIMES.map(function (s) { return [s, s ? s : 'ללא']; }), P.wordSec) + '<div class="hint">בשניות. בלי זמן: מציגים עד שמישהו מנחש</div></div>';
      var lenVal = P.len === 'rounds'
        ? pstep('rounds', roundsLabel(P.rounds), P.rounds <= 1, P.rounds >= 10)
        : pstep('target', target() + ' נק׳', target() <= 5, target() >= 60);
      return '<section class="screen panto-setup">' +
        topbar('phub', NAME, '<button class="icon-btn" data-a="prules" aria-label="איך משחקים">?</button>') +
        seg('mode', [['teams', 'קבוצות'], ['all', 'כולם נגד כולם']], P.mode) +
        '<div class="panel"><h3>שחקנים <span class="count">' + n + '</span></h3>' +
        '<div class="chips">' + (chips || '<span class="hint">עוד אין שחקנים</span>') + '</div>' +
        '<div class="add-row"><input type="text" id="pname" maxlength="' + NAME_MAX + '" placeholder="שם של שחקן" autocomplete="off" enterkeyhint="done"' + (n >= MAX_PLAYERS ? ' disabled' : '') + '>' +
        '<button class="btn small" data-a="padd"' + (n >= MAX_PLAYERS ? ' disabled' : '') + '>' + icon('plus') + 'הוספה</button></div></div>' +
        teams +
        '<div class="panel">' + timeRow +
        '<div class="field"><div class="label">אורך המשחק</div>' + seg('len', [['rounds', 'לפי סבבים'], ['points', 'עד נקודות']], P.len) +
        '<div class="len-row"><span class="hint">' + (P.len === 'rounds' ? 'בכל סבב כל ' + (P.mode === 'teams' ? 'קבוצה' : 'שחקן') + ' משחקים פעם אחת' : 'מסיימים את הסבב שבו מישהו הגיע ליעד') + '</span>' + lenVal + '</div></div>' +
        (P.mode === 'all' ? api.setting('cup', 'גם המציג מקבל נקודה', 'כשמישהו מנחש, גם מי שהציג מקבל נקודה', sw('pperf', P.perfPoint, 'גם המציג מקבל נקודה')) : '') +
        api.setting('sound', 'צלילים', 'אפקטים קוליים במשחק', sw('sound', S.sound, 'צלילים')) +
        '</div>' +
        '<p class="err" id="perr">' + esc(P.error || prob) + '</p>' +
        '<div class="grow"></div>' +
        '<button class="btn" data-a="pcats"' + (prob ? ' disabled' : '') + '>המשך לבחירת קטגוריות</button>' +
        '</section>';
    };

    V['p-cats'] = function () {
      var fam = famCats();
      var all = fam.every(function (id) { return P.cats.indexOf(id) !== -1; });
      var tiles = PCATS.map(function (c) {
        var on = P.cats.indexOf(c.id) !== -1;
        return '<button class="cat' + (on ? ' on' : '') + (c.adult ? ' adult' : '') + '" data-a="pcat" data-v="' + c.id + '" aria-pressed="' + on + '">' +
          icon(c.id) + (c.adult ? '<i class="plus18">18+</i>' : '') + '<span>' + esc(c.name) + '</span><small>' + c.words.length + ' מילים</small></button>';
      }).join('');
      return '<section class="screen">' +
        topbar('psetup', 'קטגוריות', '<button class="icon-btn" data-a="pallcats">' + (all ? 'נקו הכול' : 'בחרו הכול') + '</button>') +
        '<div class="cats">' + tiles + '</div>' +
        '<div class="grow"></div>' +
        '<button class="btn sticky" data-a="pbegin"' + (P.cats.length ? '' : ' disabled') + '>' + icon('play') + 'התחילו</button>' +
        '</section>';
    };

    function roundLine() {
      if (G.tb) return 'סבב הכרעה';
      return G.cfg.len === 'rounds' ? 'סבב ' + G.round + ' מתוך ' + G.cfg.rounds : 'סבב ' + G.round + ' · משחקים עד ' + G.cfg.target + ' נקודות';
    }
    function board(ids) {
      return '<div class="board">' + L.ranking(G.scores, ids).map(function (r) {
        return '<div class="brow"><span class="place">' + r.place + '</span>' + dot(r.i) + '<span class="bname">' + esc(unitName(r.i)) + '</span><b>' + L.pts(r.s) + '</b></div>';
      }).join('') + '</div>';
    }

    V['p-next'] = function () {
      var t = G.turn, teams = G.mode === 'teams';
      return '<section class="screen center">' +
        topbar('phub', NAME) +
        '<p class="fileno" id="pround">' + roundLine() + '</p>' +
        '<div class="panel">' + board() + '</div>' +
        '<div class="grow"></div>' +
        '<p class="sub">התור של</p>' +
        '<div class="pass-name" id="pperf">' + esc(t.perf) + '</div>' + (teams ? teamTag(t.unit) : '') +
        '<p class="sub">קחו את הטלפון. רק <b>' + esc(t.perf) + '</b> רואה את המילה.</p>' +
        '<div class="grow"></div>' +
        '<button class="btn big" data-a="pstart">' + icon('play') + (teams ? 'התחלה' : 'הצג מילה') + '</button></section>';
    };

    V['p-count'] = function () {
      return '<section class="screen center"><div class="grow"></div><p class="sub">' + esc(G.turn.perf) + ', מתכוננים</p>' +
        '<div class="timer count" id="pcount">3</div><div class="grow"></div></section>';
    };

    function clockHead(sec, totalMs, left) {
      var s = Math.ceil(left / 1000), low = s <= 5;
      return '<div class="tbar"><i id="pbar" class="' + (low ? 'low' : '') + '" style="width:' + (100 * left / totalMs).toFixed(1) + '%"></i></div>' +
        '<div class="ptime' + (low ? ' low' : '') + '" id="ptime">' + s + '</div>';
    }
    function wordCard(t) {
      if (t.paused) {
        return '<div class="secret closed wordcard" data-tab="מושהה">' + api.xl('pause') + '<p class="sub" style="color:var(--ink)">המילה מוסתרת. לחצו על המשך כשמוכנים.</p>' +
          '<button class="btn" data-a="ppause">' + icon('play') + 'המשך</button></div>';
      }
      return '<div class="secret wordcard" data-tab="המילה"><span class="tag">' + esc(t.cur.c) + '</span><div class="pword" id="pword">' + esc(t.cur.w) + '</div></div>';
    }

    V['p-play'] = function () {
      var t = G.turn, okN = t.words.filter(function (w) { return w.r === 'ok'; }).length;
      return '<section class="screen center play">' +
        '<div class="play-top"><span class="ppts">נקודות בתור: <b id="pturnpts">' + okN + '</b></span>' +
        (t.paused ? '' : '<button class="btn secondary small" data-a="ppause">' + icon('pause') + 'השהיה</button>') + '</div>' +
        clockHead(G.cfg.turnSec, G.cfg.turnSec * 1000, t.left) +
        wordCard(t) +
        '<div class="grow"></div>' +
        '<div class="pbtns"><button class="btn good big" data-a="pok"' + (t.paused ? ' disabled' : '') + '>✓ ניחשו</button>' +
        '<button class="btn secondary big" data-a="pskip"' + (t.paused ? ' disabled' : '') + '>דילוג</button></div></section>';
    };

    var MARK = { ok: '✓ ניחשו', skip: '✗ דילוג', time: '⏱ נגמר הזמן' };
    V['p-review'] = function () {
      var t = G.turn, okN = t.words.filter(function (w) { return w.r === 'ok'; }).length;
      var rows = t.words.map(function (w, i) {
        return '<button class="prow ' + w.r + '" data-a="prow" data-v="' + i + '"><span class="pw">' + esc(w.w) + '</span><span class="pm">' + MARK[w.r] + '</span></button>';
      }).join('') || '<p class="sub">לא הוצגה אף מילה בתור הזה.</p>';
      return '<section class="screen">' +
        '<div class="topbar"><h2>סיכום התור</h2></div>' +
        '<p class="sub"><b>' + esc(t.perf) + '</b> · ' + esc(unitName(t.unit)) + '. לחצו על מילה כדי לתקן.</p>' +
        '<div class="prows">' + rows + '</div>' +
        '<div class="panel total"><span>בתור הזה</span><b id="ptotal">' + L.pts(okN) + '</b></div>' +
        '<div class="grow"></div>' +
        '<button class="btn" data-a="pconfirm">אישור</button></section>';
    };

    V['p-word'] = function () {
      var t = G.turn, timedW = !!G.cfg.wordSec;
      return '<section class="screen center play">' +
        '<div class="play-top"><span class="ppts">בתור: <b>' + esc(t.perf) + '</b></span>' +
        (timedW && !t.paused ? '<button class="btn secondary small" data-a="ppause">' + icon('pause') + 'השהיה</button>' : '') + '</div>' +
        (timedW ? clockHead(G.cfg.wordSec, G.cfg.wordSec * 1000, t.left) : '') +
        wordCard(t) +
        '<div class="grow"></div>' +
        '<div class="pbtns even"><button class="btn good big" data-a="pwho"' + (t.paused ? ' disabled' : '') + '>מי ניחש?</button>' +
        '<button class="btn secondary big" data-a="pnone"' + (t.paused ? ' disabled' : '') + '>לא ניחשו</button></div></section>';
    };

    function gainText(res) {
      if (res.g === null || res.g === undefined) return 'אין נקודות הפעם';
      var s = '+1 ל' + esc(unitName(res.g));
      if (G.cfg.perfPoint && !G.tb) s += ', +1 ל' + esc(G.turn.perf); // בסבב הכרעה רק המנחש מקבל נקודה, אחרת התיקו לא נשבר
      return s;
    }
    V['p-result'] = function () {
      var t = G.turn, res = t.res, hit = res.g !== null && res.g !== undefined;
      return '<section class="screen center">' +
        '<div class="result-banner ' + (hit ? 'civ' : 'imp') + '">' + api.xl(hit ? 'cup' : 'clock') +
        '<p class="sub">המילה הייתה</p><h2 id="pres-word">' + esc(t.cur ? t.cur.w : '') + '</h2>' +
        '<p class="sub" id="pres-who">' + (hit ? 'ניחוש נכון: <b>' + esc(unitName(res.g)) + '</b>' : (res.r === 'time' ? 'נגמר הזמן. אף אחד לא ניחש' : 'אף אחד לא ניחש')) + '</p>' +
        '<p class="gain">' + gainText(res) + '</p></div>' +
        '<div class="panel">' + board(G.tb) + '</div>' +
        '<div class="grow"></div>' +
        '<button class="btn" data-a="pnext">המשך</button>' +
        '<button class="btn secondary" data-a="pfix">תיקון</button></section>';
    };

    function logHtml() {
      if (!G.log.length) return '';
      return '<details class="panel log"><summary>פירוט המילים</summary>' + G.log.map(function (e) {
        var who = esc(e.p) + (G.mode === 'teams' ? ' · ' + esc(unitName(e.u)) : '');
        var ws = e.words.map(function (w) {
          var m = w.r === 'ok' ? '✓' : w.r === 'skip' ? '✗' : w.r === 'time' ? '⏱' : '✗';
          return '<li class="' + w.r + '"><span>' + m + '</span> ' + esc(w.w) + (e.g !== undefined && e.g !== null && w.r === 'ok' ? ' · ' + esc(unitName(e.g)) : '') + '</li>';
        }).join('');
        return '<div class="log-turn"><div class="log-head">' + (e.tb ? 'סבב הכרעה' : 'סבב ' + e.round) + ' · ' + who + (G.mode === 'teams' ? ' · ' + L.pts(e.pts) : '') + '</div><ul>' + ws + '</ul></div>';
      }).join('') + '</details>';
    }

    V['p-end'] = function () {
      var lead = L.leaders(G.scores), tie = lead.length > 1;
      var ns = lead.map(function (i) { return esc(unitName(i)); });
      var names = ns.length > 1 ? ns.slice(0, -1).join(', ') + ' ו' + ns[ns.length - 1] : ns[0];
      var banner;
      if (!tie) {
        banner = '<div class="result-banner civ win">' + api.xl('cup') + '<p class="sub">' + (G.mode === 'teams' ? 'הקבוצה המנצחת' : 'ניצחון!') + '</p>' +
          '<h2 id="pwinner">' + names + '</h2><p class="sub">' + L.pts(G.scores[lead[0]]) + '</p></div>';
      } else {
        banner = '<div class="result-banner civ win">' + api.xl('cup') + '<h2 id="pwinner">תיקו!</h2><p class="sub">' + names + ', עם ' + L.pts(G.scores[lead[0]]) + '</p>' +
          (G.tieOk ? '<p class="sub">ניצחון משותף</p>' : '') + '</div>' +
          (G.tieOk ? '' : '<button class="btn danger" data-a="ptb">סבב הכרעה</button><button class="btn secondary" data-a="ptieok">לסיים בתיקו</button>');
      }
      return '<section class="screen">' + banner +
        '<div class="panel">' + board() + '</div>' +
        logHtml() +
        '<div class="grow"></div>' +
        '<button class="btn" data-a="pagain">' + icon('again') + 'משחק חוזר</button>' +
        '<div class="btn-row"><button class="btn secondary" data-a="psetup">הגדרות</button><button class="btn secondary" data-a="phub">חזרה למשחקים</button></div></section>';
    };

    function rulesSheet() {
      return '<div class="sheet" role="dialog" aria-modal="true" aria-label="איך משחקים"><h2>איך משחקים?</h2><ol>' +
        '<li>מתחלקים לקבוצות, או משחקים כולם נגד כולם.</li>' +
        '<li>המשחק בוחר מי מציג. רק מי שמציג רואה את המילה.</li>' +
        '<li>מציגים את המילה בלי לדבר, בלי קולות ובלי להצביע על חפצים.</li>' +
        '<li>ניחשו? לוחצים ✓ ומקבלים נקודה. קשה מדי? דילוג, בלי נקודה.</li>' +
        '<li>בסוף כל תור כולם רואים מה נוחש. מנצחים עם הכי הרבה נקודות.</li>' +
        '</ol><button class="btn" data-a="close">הבנתי</button></div>';
    }
    function sheet(html) { modal.innerHTML = html; modal.hidden = false; }
    function guessSheet(fix) {
      var ids = (G.tb || allIds()).filter(function (i) { return i !== G.turn.unit; });
      return '<div class="sheet" role="dialog" aria-modal="true" aria-label="מי ניחש"><h2>מי ניחש?</h2>' +
        '<div class="vote-list">' + ids.map(function (i) { return '<button class="vote" data-a="pguess" data-v="' + i + '">' + esc(unitName(i)) + '</button>'; }).join('') + '</div>' +
        (fix ? '<button class="btn secondary" data-a="pguess" data-v="-1">אף אחד לא ניחש</button>' : '') +
        '<button class="link" data-a="close">ביטול</button></div>';
    }
    function resumeSheet() {
      return '<div class="sheet" role="dialog" aria-modal="true" aria-label="משחק שלא הסתיים">' +
        '<h2>יש משחק ' + esc(NAME) + ' שלא הסתיים</h2><p class="sub">להמשיך מאיפה שעצרתם, או להתחיל משחק חדש?</p>' +
        '<button class="btn" data-a="presume">המשך את המשחק</button>' +
        '<button class="btn secondary" data-a="pdiscard">התחלה מחדש</button></div>';
    }

    // ---------- פעולות ----------
    function rerenderSetup() { saveSetup(); api.render(); }
    function addPlayer() {
      var el = document.getElementById('pname');
      if (!el) return;
      var name = el.value.trim().replace(/\s+/g, ' ').slice(0, NAME_MAX);
      if (!name) { el.focus(); return; }
      if (P.players.some(function (p) { return p.toLowerCase() === name.toLowerCase(); })) { P.error = 'כבר יש שחקן בשם הזה'; return rerenderSetup(); }
      if (P.players.length >= MAX_PLAYERS) return;
      P.players.push(name); P.error = '';
      if (P.mode === 'teams') syncTeams();
      rerenderSetup();
      var nx = document.getElementById('pname');
      if (nx) nx.focus();
    }

    var PA = {
      pgame: function () {
        if (G && !G.over) return sheet(resumeSheet());
        P.error = ''; pgo('p-setup');
      },
      phub: function () { stopClock(); wake(false); if (G && G.over) { G = null; saveGame(); } api.go('hub'); },
      psetup: function () { if (G && G.over) { G = null; saveGame(); } P.error = ''; pgo('p-setup'); },
      prules: function () { sheet(rulesSheet()); },
      pset: function (v, el) {
        var k = el.dataset.k;
        if (k === 'mode' && (v === 'teams' || v === 'all')) P.mode = v;
        else if (k === 'len' && (v === 'rounds' || v === 'points')) P.len = v;
        else if (k === 'turnSec' && TURN_TIMES.indexOf(+v) !== -1) P.turnSec = +v;
        else if (k === 'wordSec' && WORD_TIMES.indexOf(+v) !== -1) P.wordSec = +v;
        P.error = '';
        rerenderSetup();
      },
      pstep: function (v, el) {
        var k = el.dataset.k, d = +v;
        if (k === 'teams') { P.teamCount = Math.min(Math.max(2, P.teamCount + d), maxTeams()); syncTeams(true); }
        else if (k === 'rounds') P.rounds = Math.min(10, Math.max(1, P.rounds + d));
        else if (k === 'target') {
          if (P.mode === 'teams') P.targetT = Math.min(60, Math.max(5, P.targetT + 5 * d));
          else P.targetA = Math.min(60, Math.max(5, P.targetA + 5 * d));
        }
        rerenderSetup();
      },
      pperf: function () { P.perfPoint = !P.perfPoint; rerenderSetup(); },
      padd: addPlayer,
      pdel: function (v) {
        P.players.splice(+v, 1); P.error = '';
        if (P.mode === 'teams') syncTeams();
        rerenderSetup();
      },
      prename: function (v) {
        var k = +v;
        if (k < 0 || k >= P.teamCount) return;
        P.teamNames[k] = randomTeamName();
        rerenderSetup();
      },
      pshuffle: function () { syncTeams(true); rerenderSetup(); },
      pmove: function (v) {
        var from = -1;
        P.teams.forEach(function (t, k) { if (t.indexOf(v) !== -1) from = k; });
        if (from === -1) return;
        P.teams[from].splice(P.teams[from].indexOf(v), 1);
        P.teams[(from + 1) % P.teams.length].push(v);
        rerenderSetup();
      },
      pcats: function () { if (setupProblem()) return; pgo('p-cats'); },
      pcat: function (v) {
        var i = P.cats.indexOf(v);
        if (i === -1) P.cats.push(v); else P.cats.splice(i, 1);
        rerenderSetup();
      },
      pallcats: function () {
        var fam = famCats();
        var all = fam.every(function (id) { return P.cats.indexOf(id) !== -1; });
        var adultOn = P.cats.filter(function (id) { return fam.indexOf(id) === -1; });
        P.cats = all ? adultOn : fam.concat(adultOn);
        rerenderSetup();
      },
      pbegin: function () {
        if (!P.cats.length) return;
        if (P.mode === 'teams') syncTeams();
        var prob = setupProblem();
        if (prob) { P.error = ''; return pgo('p-setup'); }
        saveSetup();
        var teams = P.mode === 'teams';
        var cfg = {
          mode: P.mode, turnSec: P.turnSec, wordSec: P.wordSec, len: P.len, rounds: P.rounds,
          target: teams ? P.targetT : P.targetA, perfPoint: P.perfPoint, cats: P.cats.slice()
        };
        var units = teams
          ? P.teams.map(function (m, k) { return { name: String(P.teamNames[k] || '').trim() || randomTeamName(), color: COLORS[k], members: m.slice() }; })
          : P.players.map(function (p) { return { name: p }; });
        newGame(cfg, units, P.used.slice());
        pgo('p-next');
      },
      pstart: function () {
        if (tooSoon()) return;
        api.vibrate(30);
        if (G.mode === 'teams') return countdown();
        var t = G.turn;
        t.cur = drawWord(); t.left = G.cfg.wordSec * 1000; t.paused = false;
        Snd.flip();
        pgo('p-word');
        if (G.cfg.wordSec) startClock();
      },
      pok: function () { answer('ok'); },
      pskip: function () { answer('skip'); },
      ppause: function () {
        var t = G.turn;
        t.paused = !t.paused;
        lastT = Date.now();
        saveGame(); api.render();
        if (!t.paused && !clk) startClock();
      },
      prow: function (v) {
        var w = G.turn.words[+v];
        if (!w) return;
        w.r = w.r === 'ok' ? 'skip' : 'ok';
        saveGame(); api.render();
      },
      pconfirm: function () {
        var t = G.turn, pts = t.words.filter(function (w) { return w.r === 'ok'; }).length;
        G.scores[t.unit] += pts;
        endTurn();
        G.log.push({ round: G.round, tb: !!G.tb, u: t.unit, p: t.perf, words: t.words, pts: pts });
        advance();
      },
      pwho: function () { if (!G.turn.paused) sheet(guessSheet(false)); },
      pnone: function () {
        if (tooSoon()) return;
        G.turn.res = { g: null, r: 'none' };
        Snd.skip();
        pgo('p-result');
      },
      pfix: function () { sheet(guessSheet(true)); },
      pguess: function (v) {
        A.close();
        var g = +v;
        var t = G.turn;
        if (g === -1) t.res = { g: null, r: t.res && t.res.r === 'time' ? 'time' : 'none' };
        else {
          var ok = (G.tb || allIds()).indexOf(g) !== -1 && g !== t.unit;
          if (!ok) return;
          t.res = { g: g, r: 'ok' };
        }
        if (S.screen === 'p-word') { Snd.ding(); api.vibrate(40); pgo('p-result'); } else { saveGame(); api.render(); }
      },
      pnext: function () {
        var t = G.turn, res = t.res;
        if (res.g !== null && res.g !== undefined) {
          G.scores[res.g]++;
          if (G.cfg.perfPoint && !G.tb) G.scores[t.unit]++;
        }
        endTurn();
        G.log.push({ round: G.round, tb: !!G.tb, u: t.unit, p: t.perf, g: res.g, words: [{ w: t.cur ? t.cur.w : '', c: t.cur ? t.cur.c : '', r: res.g !== null && res.g !== undefined ? 'ok' : res.r }] });
        advance();
      },
      ptb: function () {
        var lead = L.leaders(G.scores);
        if (lead.length < 2) return;
        G.tb = lead; G.over = false; G.tieOk = false;
        G.round++;
        G.order = L.roundOrder(lead, G.last);
        G.pos = 0;
        prepTurn();
        pgo('p-next');
      },
      ptieok: function () { G.tieOk = true; saveGame(); api.render(); },
      pagain: function () {
        var cfg = G.cfg, units = G.units.map(function (u) { return { name: u.name, color: u.color, members: u.members }; });
        newGame(cfg, units, G.used);
        pgo('p-next');
      },
      presume: function () {
        pending = null; A.close();
        if (!G) return;
        pgo(G.screen);
        if (timed()) startClock();
      },
      pdiscard: function () { pending = null; G = null; saveGame(); A.close(); P.error = ''; pgo('p-setup'); }
    };
    Object.keys(PA).forEach(function (k) { A[k] = PA[k]; });

    app.addEventListener('input', function (e) {
      var k = e.target.dataset.tn;
      if (k !== undefined) { P.teamNames[+k] = e.target.value; saveSetup(); }
      if (e.target.id === 'pname' && P.error) { P.error = ''; var er = document.getElementById('perr'); if (er) er.textContent = setupProblem(); }
    });
    app.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && e.target.id === 'pname') { e.preventDefault(); addPlayer(); }
    });
    app.addEventListener('focusout', function (e) {
      var k = e.target.dataset.tn;
      if (k !== undefined && !String(P.teamNames[+k] || '').trim()) { P.teamNames[+k] = randomTeamName(); e.target.value = P.teamNames[+k]; saveSetup(); }
    });

    loadSetup();
    return {
      quiet: ['pok', 'pskip', 'pstart', 'pguess', 'pnone'],
      load: loadGame,
      pending: function () { return !!pending; },
      ask: function () { sheet(resumeSheet()); },
      later: function () { pending = null; }, // לא שואלים עכשיו; המשחק נשמר ומוצע שוב בכניסה לפנטו
      hasGame: function () { return !!(G && !G.over); },
      onShow: function () { if (timed()) startClock(); },
      state: function () { return { P: P, G: G }; }
    };
  };
})();
