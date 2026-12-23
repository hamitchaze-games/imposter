// בדיקות הפנטומימה: node test/panto.js
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');
const URL = 'file://' + path.resolve(__dirname, '..', 'index.html');
const SHOTS = process.env.SHOTS;

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1 });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => m.type() === 'error' && errors.push(m.text()));
  await page.clock.install();
  // לחיצה על "התחלה" מיד אחרי הלחיצה הקודמת נבלעת בכוונה (הגנה מלחיצה כפולה), אז מחכים קצת
  // וכך גם אחרי כרטיס משחק או "להמשיך / להתחיל מחדש"
  const click = async (a, v) => {
    if (a === 'pstart') await page.clock.runFor(350);
    await page.click(v === undefined ? `[data-a="${a}"]` : `[data-a="${a}"][data-v="${v}"]`);
    if (['pgame', 'presume', 'pdiscard', 'discard', 'resume'].includes(a)) await page.clock.runFor(450);
  };
  const st = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__panto())));
  const screen = () => page.evaluate(() => window.__game.screen);
  const wait = ms => page.clock.runFor(ms);
  const fits = async name => {
    const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || [...document.querySelectorAll('#app *')].some(e => e.getBoundingClientRect().right > innerWidth + 1 || e.getBoundingClientRect().left < -1));
    assert.equal(over, false, 'no horizontal overflow: ' + name);
    if (SHOTS) await page.addStyleTag({ content: '*,*::before{animation:none!important;transition:none!important}' });
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'p-' + name + '.png'), fullPage: true });
  };
  async function fresh() {
    await page.goto(URL);
    await page.evaluate(() => localStorage.clear());
    await page.goto(URL);
  }
  async function addPlayers(names) {
    for (const n of names) { await page.fill('#pname', n); await click('padd'); }
  }

  // ---------- 1. לוגיקה טהורה ----------
  await fresh();
  const logic = await page.evaluate(() => {
    const L = window.PantoLogic, out = { teamFail: [], allFail: [] };
    for (let sim = 0; sim < 300; sim++) {
      // קבוצות בגדלים 2,3,3 לאורך 6 סבבים
      const teams = [['a', 'b'], ['c', 'd', 'e'], ['f', 'g', 'h']];
      const turns = [0, 0, 0], mt = {}, seq = [];
      let last = null;
      for (let r = 0; r < 6; r++) {
        L.roundOrder([0, 1, 2], last).forEach(u => {
          const p = L.pickPerformer(teams[u], mt);
          mt[p] = (mt[p] || 0) + 1; turns[u]++; seq.push(u); last = u;
        });
      }
      const spread = teams.map(t => { const c = t.map(m => mt[m] || 0); return Math.max(...c) - Math.min(...c); });
      const twice = seq.some((u, i) => i && seq[i - 1] === u);
      if (turns.some(t => t !== 6) || spread.some(s => s > 1) || twice) out.teamFail.push({ turns, spread, seq });
      // כולם נגד כולם: 5 שחקנים, 4 סבבים
      const t2 = [0, 0, 0, 0, 0], s2 = [];
      let l2 = null;
      for (let r = 0; r < 4; r++) L.roundOrder([0, 1, 2, 3, 4], l2).forEach(p => { t2[p]++; s2.push(p); l2 = p; });
      if (t2.some(t => t !== 4) || s2.some((p, i) => i && s2[i - 1] === p)) out.allFail.push({ t2, s2 });
    }
    // מאגר המילים
    const fam = window.PANTO_CATEGORIES.concat(window.CATEGORIES).filter(c => !c.adult).map(c => c.id);
    const pool = L.buildPool(fam, window.CATEGORIES, window.PANTO_CATEGORIES);
    let used = [];
    const shown = [];
    for (let i = 0; i < 300; i++) { const r = L.draw(pool, used); used = r.used; shown.push(r.item.w); }
    out.uniq = new Set(shown).size;
    out.withBar = shown.filter(w => w.includes('|')).length;
    const hints = new Set(window.CATEGORIES.flatMap(c => Object.values(c.hintsAll).flat()));
    out.hintOnly = shown.filter(w => hints.has(w) && !window.CATEGORIES.some(c => c.words.includes(w)) && !window.PANTO_CATEGORIES.some(c => c.words.includes(w))).length;
    out.poolDup = pool.length - new Set(pool.map(x => x.w)).size;
    out.adultOff = pool.filter(x => x.id === 'adult').length;
    out.adultOn = L.buildPool(fam.concat('adult'), window.CATEGORIES, window.PANTO_CATEGORIES).filter(x => x.id === 'adult').length;
    // שמות רשמיים של סרטים וסדרות יכולים להיות ארוכים יותר (צעצוע של סיפור)
    out.long = window.PANTO_CATEGORIES.flatMap(c => c.words.filter(w => w.trim().split(/\s+/).length > (c.id === 'shows' ? 4 : 2)));
    out.sizes = window.PANTO_CATEGORIES.map(c => c.words.length);
    // כשהמאגר נגמר: ממשיכים בלי לחזור על 20 המילים האחרונות
    const small = L.buildPool(['shows'], window.CATEGORIES, window.PANTO_CATEGORIES);
    let u2 = [];
    const seq = [];
    for (let i = 0; i < small.length + 30; i++) { const r = L.draw(small, u2); u2 = r.used; seq.push(r.item.w); }
    const first = seq.slice(0, small.length), after = seq.slice(small.length);
    out.smallUniq = new Set(first).size === small.length;
    out.repeatRecent = after.slice(0, 20).filter(w => first.slice(-20).includes(w)).length;
    out.rank = L.ranking([3, 5, 5, 1]).map(r => r.place + ':' + r.i).join(',');
    out.pts = [L.pts(0), L.pts(1), L.pts(2)];
    return out;
  });
  assert.deepEqual(logic.teamFail, [], 'teams: equal turns, fair performers, never twice in a row');
  assert.deepEqual(logic.allFail, [], 'everyone mode: equal turns, never twice in a row');
  assert.equal(logic.uniq, 300, 'no repeated word in 300 draws');
  assert.equal(logic.withBar, 0, 'no hint parts in shown words');
  assert.equal(logic.hintOnly, 0, 'hints are never shown as words');
  assert.equal(logic.poolDup, 0, 'pool has no duplicates');
  assert.equal(logic.adultOff, 0, '18+ not in the pool unless chosen');
  assert.ok(logic.adultOn > 0, '18+ in the pool when chosen');
  assert.deepEqual(logic.long, [], 'every pantomime word is at most two words (official titles up to four)');
  logic.sizes.forEach(n => assert.ok(n >= 50, 'pantomime category has >= 50 words'));
  assert.ok(logic.smallUniq, 'whole pool used before any repeat');
  assert.equal(logic.repeatRecent, 0, 'reshuffle skips the last words shown');
  assert.equal(logic.rank, '1:1,1:2,3:0,4:3', 'ties share a place');
  assert.deepEqual(logic.pts, ['0 נקודות', 'נקודה אחת', '2 נקודות']);

  // ---------- 2. בחירת משחק ----------
  assert.equal(await screen(), 'hub', 'app opens on the game picker');
  assert.ok((await page.textContent('#app')).includes('בחרו משחק'));
  await fits('hub');
  await click('go', 'setup');
  assert.equal(await screen(), 'setup', 'imposter card opens the imposter setup directly');
  await wait(450);
  await fits('imposter-setup');
  await click('go', 'hub');
  assert.equal(await screen(), 'hub', 'back to the picker');

  // ---------- 3. קבוצות ----------
  await page.evaluate(() => localStorage.setItem('hamitchaze.v1', JSON.stringify({ players: ['דנה', 'יוסי', 'נועה', 'איתי'] })));
  await page.goto(URL);
  await click('pgame');
  assert.equal(await screen(), 'p-setup');
  let s = await st();
  assert.deepEqual(s.P.players, ['דנה', 'יוסי', 'נועה', 'איתי'], 'players prefilled from the imposter game');
  assert.equal(s.P.mode, 'teams', 'teams by default');
  assert.deepEqual(s.P.teams.map(t => t.length).sort(), [2, 2], 'balanced random teams');
  assert.equal(s.P.turnSec, 60);
  await fits('setup-teams');
  await page.fill('#pname', ' דנה ');
  await click('padd');
  assert.ok((await page.textContent('#perr')).includes('כבר יש'), 'duplicate names refused');
  await click('pdel', 0);
  assert.ok(await page.isDisabled('[data-a="pcats"]'), 'teams need 2 players each');
  assert.ok((await page.textContent('#perr')).includes('לפחות'));
  await addPlayers(['דנה']);
  // העברת שחקן לקבוצה אחרת
  s = await st();
  const mover = s.P.teams[0][0];
  await click('pmove', mover);
  s = await st();
  assert.ok(s.P.teams[1].includes(mover), 'tap moves a player to the next team');
  assert.ok(await page.isDisabled('[data-a="pcats"]'), 'a team with one player cannot start');
  await click('pshuffle');
  s = await st();
  assert.deepEqual(s.P.teams.map(t => t.length), [2, 2], 'shuffle rebalances');
  // שמות אקראיים לקבוצות, הגרלה מחדש בקובייה, וגם שם שכותבים לבד
  s = await st();
  assert.ok(s.P.teamNames.slice(0, 2).every(n => n && !n.startsWith('קבוצה')), 'teams get random funny names');
  assert.notEqual(s.P.teamNames[0], s.P.teamNames[1], 'team names differ');
  const oldName = s.P.teamNames[1];
  await click('prename', 1);
  s = await st();
  assert.ok(s.P.teamNames[1] !== oldName && s.P.teamNames[1] !== s.P.teamNames[0], 'dice draws another name');
  assert.equal(await page.inputValue('[data-tn="1"]'), s.P.teamNames[1]);
  await page.fill('[data-tn="0"]', '');
  await page.click('[data-tn="1"]');
  assert.ok((await page.inputValue('[data-tn="0"]')).length > 0, 'an emptied name gets a random one');
  await page.fill('[data-tn="0"]', 'הנמרים');
  await click('pset', 30);
  await page.click('[data-k="rounds"][data-v="-1"]'); // 3 -> 2 סבבים
  await page.click('[data-k="rounds"][data-v="-1"]'); // -> 1
  s = await st();
  assert.equal(s.P.rounds, 1);
  assert.equal(s.P.turnSec, 30);
  await click('pcats');
  assert.equal(await screen(), 'p-cats');
  s = await st();
  assert.ok(!s.P.cats.includes('adult') && s.P.cats.includes('actions') && s.P.cats.includes('shows') && s.P.cats.includes('food'), 'all but 18+ by default');
  assert.deepEqual((await page.$$eval('[data-a="pcat"]', b => b.slice(0, 2).map(x => x.dataset.v))), ['actions', 'shows'], 'new categories first');
  await click('pallcats');
  assert.ok(await page.isDisabled('[data-a="pbegin"]'), 'no categories = cannot start');
  await click('pallcats');
  assert.ok(!(await st()).P.cats.includes('adult'), 'select all skips 18+');
  assert.ok(!(await page.evaluate(() => window.__game.cats)).includes('actions'), 'imposter categories kept apart');
  await fits('cats');
  await click('pbegin');
  assert.equal(await screen(), 'p-next');
  s = await st();
  const t1 = s.G.turn;
  assert.ok(s.G.units[t1.unit].members.includes(t1.perf), 'performer comes from the playing team');
  assert.equal(await page.textContent('#pround'), 'סבב 1 מתוך 1');
  assert.ok((await page.textContent('#app')).includes('רק ' + t1.perf + ' רואה את המילה'));
  assert.equal(s.G.units[0].name, 'הנמרים', 'team name kept');
  await fits('next');
  await click('pstart');
  assert.equal(await screen(), 'p-count');
  await fits('count');
  await wait(3450);
  assert.equal(await screen(), 'p-play', 'turn starts after 3-2-1');
  const w1 = await page.textContent('#pword');
  assert.ok(w1 && !w1.includes('|'));
  await fits('play');
  await wait(350);
  await click('pok');
  await click('pok'); // לחיצה שנייה מהירה לא נספרת
  s = await st();
  assert.equal(s.G.turn.words.length, 1, 'double tap ignored');
  await wait(350);
  await click('pok');
  await wait(350);
  await click('pskip');
  s = await st();
  assert.deepEqual(s.G.turn.words.map(w => w.r), ['ok', 'ok', 'skip']);
  assert.equal(await page.textContent('#pturnpts'), '2');
  await click('ppause');
  assert.equal(await page.locator('#pword').count(), 0, 'paused hides the word');
  const leftPaused = (await st()).G.turn.left;
  await wait(5000);
  assert.equal((await st()).G.turn.left, leftPaused, 'paused timer stands still');
  await fits('paused');
  await click('ppause');
  await wait(26500);
  assert.ok(await page.evaluate(() => document.getElementById('ptime').classList.contains('low')), 'last seconds in red');
  await wait(3000);
  assert.equal(await screen(), 'p-review', 'time up opens the review');
  s = await st();
  const rows = s.G.turn.words.map(w => w.r);
  assert.deepEqual(rows, ['ok', 'ok', 'skip', 'time'], 'review: 2 guessed, 1 skipped, 1 time-up');
  assert.equal(await page.textContent('#ptotal'), '2 נקודות');
  await fits('review');
  await click('prow', 2);
  assert.equal(await page.textContent('#ptotal'), '3 נקודות', 'toggling a row changes the total');
  await click('prow', 2);
  await click('prow', 0);
  assert.equal(await page.textContent('#ptotal'), 'נקודה אחת');
  await click('prow', 0);
  assert.equal(await page.textContent('#ptotal'), '2 נקודות');
  await click('pconfirm');
  s = await st();
  assert.equal(s.G.scores[t1.unit], 2, 'points added');
  const t2 = s.G.turn;
  assert.notEqual(t2.unit, t1.unit, 'the other team plays next');
  await click('pstart');
  await wait(3450);
  const w2 = await page.textContent('#pword');
  assert.notEqual(w2, w1);
  await click('pok');
  await wait(31000);
  await click('pconfirm');
  assert.equal(await screen(), 'p-end', 'game ends after the last round');
  s = await st();
  assert.equal(s.G.scores[t2.unit], 1);
  assert.equal(await page.textContent('#pwinner'), s.G.units[t1.unit].name, 'winner shown');
  await page.click('.log summary');
  const log = await page.textContent('.log');
  assert.ok(log.includes(w1) && log.includes(w2), 'word details listed');
  await fits('end');
  await click('pagain');
  s = await st();
  assert.equal(await screen(), 'p-next');
  assert.deepEqual(s.G.scores, [0, 0], 'replay resets the scores');
  assert.equal(s.G.round, 1);
  assert.ok(s.G.used.includes(w1), 'replay keeps fresh words');

  // רענון באמצע תור: חוזרים מושהים, עם אותה מילה ואותו זמן
  await click('pstart');
  await wait(3450);
  await click('pok');
  await wait(4200);
  await wait((await st()).G.turn.left % 1000 + 50); // תחילת שנייה, כדי שההשוואה למטה לא תיפול על מעבר בין שניות
  s = await st();
  const wordMid = s.G.turn.cur.w, leftMid = s.G.turn.left;
  const scoresMid = s.G.scores, wordsMid = s.G.turn.words;
  // המשחק השמור חזר בדיוק כמו שהיה
  const sameGame = async () => {
    s = await st();
    assert.equal(await screen(), 'p-play');
    assert.equal(s.G.turn.paused, true, 'comes back paused');
    assert.equal(s.G.turn.cur.w, wordMid, 'same word');
    assert.equal(Math.ceil(s.G.turn.left / 1000), Math.ceil(leftMid / 1000), 'same remaining time');
    assert.deepEqual(s.G.scores, scoresMid, 'same scores');
    assert.deepEqual(s.G.turn.words, wordsMid, 'same words already guessed in this turn');
    assert.equal(await page.locator('#pword').count(), 0, 'word hidden while paused');
  };
  const onPicker = async why => {
    assert.equal(await screen(), 'hub', 'opens on the picker: ' + why);
    assert.ok(await page.isHidden('#modal'), 'no question on the picker: ' + why);
    assert.equal((await st()).G.turn.cur.w, wordMid, 'pantomime game is still saved: ' + why);
  };
  // כפתור העדכון האמיתי: מפעילים את הסרגל כאילו ירדה גרסה חדשה
  const update = async () => {
    await page.evaluate(() => window.__showUpdate());
    await Promise.all([page.waitForNavigation(), page.click('#update button')]);
  };
  // פתיחה עם משחק פנטו שמור: בחירת משחק בלי שאלה, והמתחזה נפתח ישר
  await page.reload();
  await onPicker('launch');
  await page.locator('.game-card').nth(0).click();
  await wait(350);
  assert.equal(await screen(), 'setup', 'imposter card opens its setup with a saved pantomime game');
  assert.ok(await page.isHidden('#modal'), 'no pantomime question over the imposter setup');
  // עדכון מהגדרות המתחזה וממסך בחירת המשחק: אף פעם לא נכנסים לפנטו
  await update();
  await onPicker('update from the imposter setup');
  await update();
  await onPicker('update from the picker');
  // עדכון באמצע סיבוב מתחזה: ממשיכים אותו, בלי שאלה מעליו
  await click('go', 'setup');
  await wait(350);
  await click('go', 'cats');
  await update();
  await onPicker('update from the imposter categories');
  await click('go', 'setup');
  await wait(350);
  await click('go', 'cats');
  await click('start');
  await update();
  assert.equal(await screen(), 'reveal', 'update keeps the imposter round');
  assert.ok(await page.isHidden('#modal'), 'no pantomime question over an imposter round');
  // שני המשחקים פתוחים: שואלים רק על המתחזה, והתחלה מחדש מגיעה ישר להגדרות שלו
  await page.reload();
  assert.equal(await page.locator('#modal [data-a="presume"]').count(), 0, 'only the imposter question on launch');
  // ממשיכים את המתחזה: חלונות נסגרים כרגיל, ומשחק הפנטו לא מתערב
  await click('resume');
  assert.equal(await screen(), 'reveal', 'imposter round continues');
  assert.ok(await page.isHidden('#modal'), 'no pantomime question after continuing the imposter round');
  await page.reload();
  await click('discard');
  assert.equal(await screen(), 'setup', 'starting the imposter over opens its setup');
  assert.ok(await page.isHidden('#modal'), 'no pantomime question after starting over');
  await click('go', 'hub');
  await onPicker('back from the imposter');
  // הכרטיס של פנטו שואל, גם שוב אחרי שסגרו בלי לענות, וההמשך מחזיר את אותו מצב
  await click('pgame');
  assert.ok(await page.isVisible('#modal [data-a="presume"]'), 'resume prompt for pantomime');
  assert.ok(await page.isVisible('#modal [data-a="pdiscard"]'), 'start over offered too');
  await page.keyboard.press('Escape');
  await onPicker('question closed without an answer');
  await click('pgame');
  assert.ok(await page.isVisible('#modal [data-a="presume"]'), 'still asked until answered');
  await click('presume');
  await sameGame();
  // האפליקציה נסגרה בלי שהספיקה לעצור את השעון: המשחק עדיין חוזר מושהה
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('test.unpause')) return;
    sessionStorage.removeItem('test.unpause');
    const g = JSON.parse(localStorage.getItem('hamitchaze.panto.game'));
    g.turn.paused = false;
    localStorage.setItem('hamitchaze.panto.game', JSON.stringify(g));
  });
  await page.evaluate(() => sessionStorage.setItem('test.unpause', '1'));
  await page.reload();
  assert.equal(await page.evaluate(() => sessionStorage.getItem('test.unpause')), null, 'the save really was changed');
  await click('pgame');
  await click('presume');
  await sameGame();
  // לחיצה כפולה על הכרטיס במסך נמוך לא עונה על השאלה ולא מוחקת את המשחק
  await page.setViewportSize({ width: 375, height: 553 });
  await page.reload();
  const card = await page.locator('.game-card').nth(1).boundingBox();
  let hitDiscard = false;
  for (const part of [0.5, 0.8]) {
    const x = card.x + card.width / 2, y = card.y + card.height * part;
    await page.mouse.dblclick(x, y);
    hitDiscard = hitDiscard || await page.evaluate(([a, b]) => !!document.elementFromPoint(a, b).closest('[data-a="pdiscard"]'), [x, y]);
    assert.equal(await screen(), 'hub', 'double tap on the pantomime card does not answer the question');
    assert.ok(await page.isVisible('#modal [data-a="presume"]'), 'question still waits for an answer');
    assert.equal((await st()).G.turn.cur.w, wordMid, 'double tap does not delete the saved game');
    await wait(450);
    await page.keyboard.press('Escape');
  }
  assert.ok(hitDiscard, 'the check really taps where start-over appears');
  await page.setViewportSize({ width: 390, height: 844 });
  await click('pgame');
  await click('presume');
  await sameGame();
  // עדכון מתוך משחק פנטו חוזר אליו
  await update();
  await sameGame();
  assert.ok(await page.isHidden('#modal'), 'no question after an update inside the game');
  await page.reload();
  await onPicker('ordinary launch after an update');
  // הסימון שגרסה 1.16 כותבת לא מבדיל בין פנטו לבין מסך אחר, ולכן לא נכנסים לפנטו
  await page.evaluate(() => sessionStorage.setItem('hamitchaze.keep', '1'));
  await page.reload();
  await onPicker('update pressed in 1.16');
  await click('pgame');
  await click('presume');
  await click('ppause');
  assert.equal(await page.textContent('#pword'), wordMid);
  // יציאה לבחירת משחק וחזרה: שואלים אם להמשיך
  await wait(30000);
  await click('pconfirm');
  await click('phub');
  await click('pgame');
  assert.ok(await page.isVisible('#modal [data-a="pdiscard"]'), 'unfinished game offered again');
  await click('pdiscard');
  assert.equal(await screen(), 'p-setup', 'start over opens the setup');
  assert.equal((await st()).G, null);

  // ---------- 4. כולם נגד כולם + תיקו ----------
  await fresh();
  await click('pgame');
  await click('pset', 'all');
  await addPlayers(['אור', 'בר', 'גיל']);
  s = await st();
  assert.equal(s.P.perfPoint, true, 'performer point on by default');
  assert.equal(s.P.wordSec, 0, 'no word timer by default');
  assert.equal(s.P.targetA, 10);
  await page.click('[data-k="rounds"][data-v="-1"]');
  await page.click('[data-k="rounds"][data-v="-1"]');
  await fits('setup-all');
  await click('pcats');
  await click('pbegin');
  s = await st();
  const perf1 = s.G.turn.unit;
  await click('pstart');
  assert.equal(await screen(), 'p-word');
  assert.equal(await page.locator('#ptime').count(), 0, 'no timer when none chosen');
  await fits('word');
  await click('pwho');
  const opts = await page.$$eval('#modal [data-a="pguess"]', b => b.map(x => +x.dataset.v));
  assert.equal(opts.length, 2, 'the performer is not a guesser');
  assert.ok(!opts.includes(perf1));
  await fits('who');
  await page.click(`#modal [data-a="pguess"][data-v="${opts[0]}"]`);
  assert.equal(await screen(), 'p-result');
  assert.ok((await page.textContent('#pres-who')).includes(s.G.units[opts[0]].name));
  await fits('result');
  // תיקון: מישהו אחר ניחש
  await click('pfix');
  await page.click(`#modal [data-a="pguess"][data-v="${opts[1]}"]`);
  assert.ok((await page.textContent('#pres-who')).includes(s.G.units[opts[1]].name), 'fix changes the guesser');
  await click('pfix');
  await page.click('#modal [data-a="pguess"][data-v="-1"]');
  assert.ok((await page.textContent('#pres-who')).includes('אף אחד'), 'fix to nobody');
  await click('pfix');
  await page.click(`#modal [data-a="pguess"][data-v="${opts[0]}"]`);
  await click('pnext');
  s = await st();
  const g1 = opts[0], third = opts[1];
  assert.equal(s.G.scores[g1], 1, 'guesser +1');
  assert.equal(s.G.scores[perf1], 1, 'performer +1');
  assert.equal(s.G.scores[third], 0);
  assert.notEqual(s.G.turn.unit, perf1, 'nobody plays twice in a row');
  for (let k = 0; k < 2; k++) {
    await click('pstart');
    await wait(350);
    await click('pnone');
    await click('pnext');
  }
  assert.equal(await screen(), 'p-end');
  s = await st();
  assert.equal(s.G.scores[third], 0, 'nobody guessed = no points');
  assert.ok((await page.textContent('#pwinner')).includes('תיקו'), 'tie shown');
  await fits('tie');
  await click('ptb');
  s = await st();
  assert.deepEqual([...s.G.tb].sort(), [g1, perf1].sort(), 'tie-break only for the tied players');
  assert.deepEqual([...s.G.order].sort(), [g1, perf1].sort());
  assert.ok((await page.textContent('#app')).includes('סבב הכרעה'));
  // תור ראשון בהכרעה: אף אחד לא מנחש. תור שני: הראשון מנחש
  const tbFirst = s.G.turn.unit;
  await click('pstart');
  await wait(350);
  await click('pnone');
  await click('pnext');
  s = await st();
  assert.notEqual(s.G.turn.unit, third, 'the third player does not act in the tie-break');
  await click('pstart');
  await click('pwho');
  const tbOpts = await page.$$eval('#modal [data-a="pguess"]', b => b.map(x => +x.dataset.v));
  assert.deepEqual(tbOpts, [tbFirst], 'only tied players can be marked as guessers');
  await page.click(`#modal [data-a="pguess"][data-v="${tbFirst}"]`);
  await click('pnext');
  assert.equal(await screen(), 'p-end');
  s = await st();
  assert.equal(await page.textContent('#pwinner'), s.G.units[tbFirst].name, 'tie-break decides the winner');
  // משחק חוזר שבו אף אחד לא מנחש: תיקו של כולם, ואפשר לסיים בתיקו
  await click('pagain');
  for (let k = 0; k < 3; k++) {
    await click('pstart');
    await wait(350);
    await click('pnone');
    await click('pnext');
  }
  assert.ok((await page.textContent('#pwinner')).includes('תיקו'));
  await click('ptieok');
  assert.ok((await page.textContent('.result-banner')).includes('ניצחון משותף'), 'game can end in a tie');
  assert.equal(await page.locator('[data-a="ptb"]').count(), 0);
  await click('phub');
  assert.equal(await screen(), 'hub');

  // ---------- 5. מסך קטן ----------
  await page.setViewportSize({ width: 360, height: 640 });
  await page.goto(URL);
  await fits('hub-360');
  await click('pgame');
  await fits('setup-360');

  // ---------- 6. באגים שתוקנו ----------
  // שמירה פגומה לא מפילה את האפליקציה
  await page.goto(URL);
  await page.evaluate(() => localStorage.setItem('hamitchaze.panto.game', JSON.stringify({ units: [{ name: 'א' }], scores: [0], turn: {}, screen: 'p-play' })));
  await page.goto(URL);
  assert.equal(await screen(), 'hub', 'corrupt saved game: app still opens');
  assert.ok(await page.isVisible('[data-a="pgame"]'), 'corrupt saved game: picker is shown');
  assert.equal(await page.evaluate(() => localStorage.getItem('hamitchaze.panto.game')), null, 'corrupt saved game is dropped');
  // לחיצה כפולה על "המשך" לא חושפת את המילה של התור הבא
  await fresh();
  await click('pgame');
  await click('pset', 'all');
  await addPlayers(['רון', 'שי', 'תום']);
  await click('pcats');
  await click('pbegin');
  await click('pstart');
  await wait(350);
  await click('pnone');
  await wait(350);
  await page.evaluate(() => { // שתי לחיצות מהירות באותו מקום
    document.querySelector('[data-a="pnext"]').click();
    document.querySelector('[data-a="pstart"]').click();
  });
  assert.equal(await screen(), 'p-next', 'double tap does not start the next turn');
  assert.equal((await st()).G.turn.cur, null, 'double tap does not draw a word');
  // מילים לא חוזרות גם במשחק חדש אחרי מסך ההגדרות
  const usedBefore = (await st()).G.used.slice();
  await page.goto(URL);
  await click('pgame');
  await click('pdiscard'); // מתחילים משחק חדש במקום להמשיך
  await click('pcats');
  await click('pbegin');
  const usedAfter = (await st()).G.used;
  assert.ok(usedBefore.length > 0 && usedBefore.every(w => usedAfter.includes(w)), 'new game remembers words already shown');
  // יוצאים מהאפליקציה באמצע הספירה לאחור: התור לא מתחיל בלי אף אחד
  await fresh();
  await click('pgame');
  await click('pdiscard'); // המשחק הקודם עדיין שמור (נשמר ביציאה מהדף), מתחילים חדש
  await click('pset', 'teams');
  await addPlayers(['א1', 'ב1', 'ג1', 'ד1']);
  await click('pcats');
  await click('pbegin');
  await click('pstart');
  await wait(1000);
  const vis = v => page.evaluate(v => { Object.defineProperty(document, 'visibilityState', { value: v, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }, v);
  await vis('hidden');
  await wait(5000);
  await vis('visible');
  assert.equal(await screen(), 'p-next', 'leaving during the countdown goes back to the turn screen');
  assert.equal((await st()).G.turn.cur, null, 'no word drawn while away');
  await click('pstart');
  await wait(3100);
  assert.equal(await screen(), 'p-play', 'turn can start again after coming back');

  // משחק עד נקודות: נגמר רק בסוף סבב שלם, גם אם קבוצה הגיעה ליעד בתור הראשון
  await fresh();
  await click('pgame');
  await click('pdiscard');
  await click('pset', 'teams');
  await addPlayers(['ק1', 'ק2', 'ק3', 'ק4', 'ק5', 'ק6']);
  await page.click('[data-a="pstep"][data-k="teams"][data-v="1"]');
  await click('pset', '30');
  await click('pset', 'points');
  while ((await st()).P.targetT > 5) await page.click('[data-a="pstep"][data-k="target"][data-v="-1"]');
  await click('pcats');
  await click('pbegin');
  for (let k = 0; k < 3; k++) {
    assert.equal(await screen(), 'p-next', 'points game goes on until the round is over (turn ' + (k + 1) + ')');
    await click('pstart');
    await wait(3100);
    if (k === 0) for (let j = 0; j < 6; j++) { await wait(350); await click('pok'); }
    await wait(31000);
    await click('pconfirm');
  }
  assert.equal(await screen(), 'p-end', 'points game ends after the full round');
  assert.equal((await st()).G.round, 1);

  // חלון "מי ניחש?" עוצר את טיימר המילה
  await fresh();
  await wait(500);
  await click('pgame');
  await click('pset', 'all');
  await addPlayers(['ט1', 'ט2', 'ט3']);
  await click('pset', '30');
  await click('pcats');
  const allBtn = await page.textContent('[data-a="pallcats"]');
  assert.ok(allBtn === 'נקו הכול' || allBtn === 'בחרו הכול', 'select-all button is gender-neutral');
  await click('pbegin');
  await click('pstart');
  await wait(2000);
  for (const w of [360, 390]) {
    await page.setViewportSize({ width: w, height: 740 });
    const lines = await page.evaluate(() => [...document.querySelectorAll('.pbtns .btn')].map(b => { const r = document.createRange(); r.selectNodeContents(b); return new Set([...r.getClientRects()].map(x => Math.round(x.top))).size; }));
    assert.deepEqual(lines, [1, 1], 'word buttons fit on one line at ' + w + 'px');
  }
  await click('pwho');
  const leftOpen = (await st()).G.turn.left;
  await wait(40000);
  assert.equal(await screen(), 'p-word', 'word timer does not run out while "who guessed" is open');
  assert.ok(Math.abs((await st()).G.turn.left - leftOpen) < 200, 'word timer is frozen while choosing');
  await click('close');
  await wait(1000);
  assert.ok((await st()).G.turn.left < leftOpen - 800, 'word timer runs again after cancel');
  await wait(31000);
  assert.equal(await screen(), 'p-result', 'time still runs out after cancel');

  // רק מילים שאפשר להציג בלי לדבר
  await fresh();
  const flt = await page.evaluate(() => {
    const L = window.PantoLogic, F = window.PANTO_FILTER;
    const src = {};
    window.PANTO_CATEGORIES.concat(window.CATEGORIES).forEach(c => { src[c.id] = c.words.map(w => String(w).split('|')[0].trim()); });
    const gc = L.gameCats(window.PANTO_CATEGORIES, window.CATEGORIES, F);
    const missing = [];
    Object.keys(F.only).concat(Object.keys(F.skip)).forEach(k => (F.only[k] || []).concat(F.skip[k] || []).forEach(w => { if (!src[k] || !src[k].includes(w)) missing.push(k + ':' + w); }));
    const leaked = [];
    gc.forEach(c => c.words.forEach(w => {
      if (F.only[c.id] && !F.only[c.id].includes(w)) leaked.push(w);
      if (F.skip[c.id] && F.skip[c.id].includes(w)) leaked.push(w);
    }));
    return { missing, leaked, hidden: gc.filter(c => F.hide.includes(c.id)).map(c => c.id), small: gc.filter(c => c.words.length < 20).map(c => c.id + ':' + c.words.length) };
  });
  assert.deepEqual(flt.missing, [], 'every filtered word exists in its category');
  assert.deepEqual(flt.leaked, [], 'no un-actable word reaches the game');
  assert.deepEqual(flt.hidden, [], 'hidden categories are not offered');
  assert.deepEqual(flt.small, [], 'every category keeps at least 20 words');
  await wait(500);
  await click('pgame');
  if (await page.isVisible('#modal [data-a="pdiscard"]')) await click('pdiscard');
  await click('pset', 'all');
  await addPlayers(['מ1', 'מ2', 'מ3']);
  await click('pcats');
  assert.equal(await page.locator('[data-a="pcat"][data-v="israel"]').count(), 0, 'no Israel places category in pantomime');
  assert.ok(!(await page.textContent('#app')).includes('ישראל'));
  const tileCount = await page.textContent('[data-a="pcat"][data-v="tech"] small');
  assert.equal(tileCount, '23 מילים', 'tile shows the actable word count');
  await click('pbegin');
  const allSkip = await page.evaluate(() => { const F = window.PANTO_FILTER; return Object.values(F.skip).flat(); });
  for (let k = 0; k < 6; k++) {
    await click('pstart');
    const w = (await st()).G.turn.cur.w;
    assert.ok(!allSkip.includes(w), 'drawn word is actable: ' + w);
    await wait(350);
    await click('pnone');
    await click('pnext');
    if (await screen() === 'p-end') break;
  }
  // משחק שמור מגרסה קודמת עם קטגוריית ישראל בלבד: ממשיך בלי לקרוס
  await page.evaluate(() => {
    const g = JSON.parse(localStorage.getItem('hamitchaze.panto.game'));
    g.cfg.cats = ['israel']; g.screen = 'p-next'; g.turn.cur = null; g.used = [];
    localStorage.setItem('hamitchaze.panto.game', JSON.stringify(g));
  });
  await page.goto(URL);
  await click('pgame');
  await click('presume');
  await click('pstart');
  assert.ok((await st()).G.turn.cur.w, 'old game with a removed category still draws words');

  assert.deepEqual(errors, [], 'no console errors');
  await browser.close();
  console.log('✅ בדיקות הפנטומימה עברו');
})().catch(e => { console.error('❌', e); process.exit(1); });
